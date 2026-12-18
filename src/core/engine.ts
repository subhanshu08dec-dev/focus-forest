import { addDays, dayKey, dayStart } from './time';

export type Category = 'lecture' | 'practice';
export interface Targets { lecture: number; practice: number } // seconds per day
export interface TargetEntry extends Targets { from: string }  // applies from this day on
/** One recorded stretch of focus on one local day. A run past midnight becomes one record per day. */
export interface Session { id: string; run: string; cat: Category; day: string; start: number; end: number; seconds: number }
export interface Timer { id: string; cat: Category; segs: [number, number][]; since: number | null; goal: number }

export const DEFAULT_TARGETS: Targets = { lecture: 5 * 3600, practice: 3 * 3600 };
export const DAMAGE = [0.2, 0.3, 0.5];      // share of the health the forest had when the missed run began
export const RECOVERY = [0.1, 0.12, 0.15, 0.18, 0.2]; // about a week of good days brings back a destroyed land
export const MIN_SESSION = 10;              // seconds; shorter runs are treated as a mis-tap

/* ---------------- timer ---------------- */
export const startTimer = (id: string, cat: Category, now: number, goal = 0): Timer => ({ id, cat, segs: [], since: now, goal });
export const pauseTimer = (t: Timer, now: number): Timer => t.since === null ? t : { ...t, segs: now > t.since ? [...t.segs, [t.since, now]] : t.segs, since: null };
export const resumeTimer = (t: Timer, now: number): Timer => (t.since === null ? { ...t, since: now } : t);
export const elapsed = (t: Timer, now: number) => (t.segs.reduce((a, [s, e]) => a + (e - s), 0) + (t.since === null ? 0 : Math.max(0, now - t.since))) / 1000;

/** Turn a timer into records, split at local midnight. Ids derive from the run, so recording twice is harmless. */
export function toSessions(t: Timer, now: number, keepSeconds?: number): Session[] {
  const done = pauseTimer(t, now);
  let left = keepSeconds === undefined ? Infinity : Math.max(0, keepSeconds) * 1000;
  const by = new Map<string, { start: number; end: number; ms: number }>();
  for (const [s, e] of done.segs) {
    let a = s;
    while (a < e && left > 0) {
      const day = dayKey(a), b = Math.min(e, dayStart(addDays(day, 1)), a + left);
      const r = by.get(day);
      if (r) { r.end = b; r.ms += b - a; } else by.set(day, { start: a, end: b, ms: b - a });
      left -= b - a; a = b;
    }
  }
  return [...by].map(([day, r]) => ({ id: `${t.id}:${day}`, run: t.id, cat: t.cat, day, start: r.start, end: r.end, seconds: Math.round(r.ms / 1000) })).filter((r) => r.seconds > 0);
}
export function addSessions(all: Session[], add: Session[]): Session[] {
  const ids = new Set(all.map((s) => s.id)), fresh = add.filter((s) => !ids.has(s.id));
  return fresh.length ? [...all, ...fresh].sort((a, b) => a.start - b.start) : all;
}

/* ---------------- days ---------------- */
export function targetsOn(list: TargetEntry[], day: string): Targets {
  let t: Targets = DEFAULT_TARGETS, from = '';
  for (const e of list) if (e.from <= day && e.from >= from) { t = e; from = e.from; }
  return { lecture: t.lecture, practice: t.practice };
}
export function setTargets(list: TargetEntry[], today: string, t: Targets): TargetEntry[] {
  return [...list.filter((e) => e.from !== today), { from: today, ...t }].sort((a, b) => (a.from < b.from ? -1 : 1));
}
export interface DayTotals { lecture: number; practice: number }
export interface DayState {
  day: string; lecture: number; practice: number; total: number; targets: Targets;
  lectureP: number; practiceP: number; completion: number; success: boolean;
  status: 'success' | 'missed' | 'today' | 'grace';
  missedRun: number;  // consecutive missed days up to and including this one
  hours: number /* focus recorded up to the end of this day */; streak: number; health: number; damage: number; recovered: number;
}
export function completionOf(d: DayTotals, t: Targets) {
  const sum = t.lecture + t.practice;
  const lectureP = t.lecture ? Math.min(1, d.lecture / t.lecture) : 1, practiceP = t.practice ? Math.min(1, d.practice / t.practice) : 1;
  const success = sum > 0 && d.lecture >= t.lecture && d.practice >= t.practice;
  return { lectureP, practiceP, success, completion: sum ? (Math.min(d.lecture, t.lecture) + Math.min(d.practice, t.practice)) / sum : 0 };
}
export function totals(sessions: Session[]): Map<string, DayTotals> {
  const m = new Map<string, DayTotals>();
  for (const s of sessions) { const d = m.get(s.day) ?? { lecture: 0, practice: 0 }; d[s.cat] += s.seconds; m.set(s.day, d); }
  return m;
}
export interface Summary {
  days: DayState[]; byDay: Map<string, DayState>; today: DayState;
  streak: number; longest: number; successes: number; seconds: number; missedRun: number;
  health: number;       // what the forest shows now, including today's healing in progress
  rate: number;         // average completion across finished days
}
/**
 * Replays history from the first day. Nothing is stored about damage, so it can never delete or rewrite a record.
 * - A missed day n (1, 2, 3) removes DAMAGE[n] x base x (1 - completion), base being the health when the missed run began.
 * - Beyond the third missed day the last rate keeps applying.
 * - A successful day ends the run and heals by RECOVERY[n]; today's progress previews that healing.
 * - The first day is a grace day: it can succeed, but missing it costs nothing.
 */
export function summarize(sessions: Session[], targets: TargetEntry[], firstDay: string, today: string): Summary {
  const t = totals(sessions), days: DayState[] = [];
  for (const k of t.keys()) if (k < firstDay) firstDay = k;
  if (firstDay > today) firstDay = today;
  let health = 1, base = 1, miss = 0, good = 0, streak = 0, longest = 0, successes = 0, rate = 0, n = 0, seconds = 0, run = 0;
  for (const d of t.values()) seconds += d.lecture + d.practice;
  for (let day = firstDay; day <= today; day = addDays(day, 1)) {
    const d = t.get(day) ?? { lecture: 0, practice: 0 }, tg = targetsOn(targets, day), c = completionOf(d, tg);
    run += (d.lecture + d.practice) / 3600;
    let status: DayState['status'], damage = 0, recovered = 0;
    if (c.success) {
      recovered = Math.min(1 - health, RECOVERY[Math.min(good, RECOVERY.length - 1)]);
      health += recovered; good++; miss = 0; streak++; successes++; longest = Math.max(longest, streak); status = 'success';
    } else if (day === today) {
      recovered = Math.min(1 - health, RECOVERY[Math.min(good, RECOVERY.length - 1)] * c.completion); status = 'today';
    } else if (day === firstDay) { status = 'grace'; } else {
      if (!miss) base = health;
      damage = Math.min(health, DAMAGE[Math.min(miss, 2)] * base * (1 - c.completion));
      health -= damage; if (health < 1e-9) health = 0; miss++; good = 0; streak = 0; status = 'missed';
    }
    if (day !== today || c.success) { rate += c.completion; n++; }
    days.push({ day, lecture: d.lecture, practice: d.practice, total: d.lecture + d.practice, targets: tg, ...c, status, missedRun: status === 'missed' ? miss : 0, hours: run, streak, health: status === 'today' ? health + recovered : health, damage, recovered });
  }
  const last = days[days.length - 1];
  return { days, byDay: new Map(days.map((d) => [d.day, d])), today: last, streak, longest, successes, seconds, missedRun: miss, health: last.health, rate: n ? rate / n : last.completion };
}
/** What tonight would cost if nothing more were recorded. */
export function atRisk(s: Summary): number {
  const t = s.today; if (t.success || s.days.length < 2) return 0;
  const before = s.days[s.days.length - 2].health, base = s.missedRun ? baseOfRun(s) : before;
  return Math.min(before, DAMAGE[Math.min(s.missedRun, 2)] * base * (1 - t.completion));
}
function baseOfRun(s: Summary) { let i = s.days.length - 2; while (i > 0 && s.days[i].status === 'missed') i--; return s.days[i].health; }

export type Level = 0 | 1 | 2 | 3 | 4;
export const levelOf = (d?: Pick<DayState, 'total' | 'completion' | 'success'>): Level => !d || !d.total ? 0 : d.success ? 4 : d.completion >= 0.67 ? 3 : d.completion >= 0.34 ? 2 : 1;
export const LEVELS = ['No activity', 'Low', 'Moderate', 'High', 'Target completed'];

/** How close the invaders are: 0 = none, then rising from the chosen time until midnight, when the damage is counted. Only while today is unfinished. */
export function invasionLevel(o: { now: number; at: number; end: number; success: boolean; firstDay: boolean; joined: number; targetSeconds: number }): number {
  if (o.now < o.at || o.success) return 0;
  if (o.firstDay && o.at - o.joined < o.targetSeconds * 1000) return 0; // joined too late today to have had a chance
  return 0.06 + 0.94 * Math.min(1, (o.now - o.at) / Math.max(60000, o.end - o.at));
}
