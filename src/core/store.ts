import { useSyncExternalStore } from 'react';
import { addSessions, Category, DEFAULT_TARGETS, MIN_SESSION, pauseTimer, resumeTimer, Session, setTargets, startTimer, summarize, Summary, TargetEntry, Targets, Timer, toSessions, elapsed } from './engine';
import { dayKey } from './time';
import { takeActions } from './native';

export interface Todo { id: string; text: string; daily: boolean; done: string | null; created: number; updated: number; deleted?: boolean }
export interface Prefs { invasionTime: string; notifyEvening: boolean; notifyTarget: boolean; motion: 'auto' | 'less'; floating?: boolean /* on unless set to false */ }
export interface Auth { uid: string; email: string; access: string; refresh: string; expires: number; username: string; code: string; visibility: 'private' | 'friends'; shareProgress: boolean }
export interface State {
  v: 1; seed: number; firstDay: string; joined: number; welcomed: boolean;
  sessions: Session[]; targets: TargetEntry[]; timer: Timer | null; todos: Todo[]; prefs: Prefs; settingsUpdated: number;
  seenSuccess: string; seenHours: number; askedFloat?: boolean; owner: string | null; auth: Auth | null; cloud: { url: string; key: string } | null;
  cursor: number; todosPushed: number; unsent: string[]; // sync bookkeeping
}
const KEY = 'focus-forest.v1';
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')).replace(/-/g, '').slice(0, 20);

const fresh = (): State => {
  const now = Date.now(), today = dayKey(now);
  return { v: 1, seed: (Math.random() * 2 ** 30) | 0, firstDay: today, joined: now, welcomed: false, sessions: [], targets: [{ from: today, ...DEFAULT_TARGETS }], timer: null, todos: [], prefs: { invasionTime: '18:00', notifyEvening: true, notifyTarget: true, motion: 'auto' }, settingsUpdated: 0, seenSuccess: '', seenHours: 0, owner: null, auth: null, cloud: null, cursor: 0, todosPushed: 0, unsent: [] };
};
let memoryOnly = false;
function read(): State | null {
  try { const raw = localStorage.getItem(KEY); if (!raw) return null; const s = JSON.parse(raw); return s && s.v === 1 ? { ...fresh(), ...s } : null; }
  catch { return null; }
}
function write(s: State) { try { localStorage.setItem(KEY, JSON.stringify(s)); memoryOnly = false; } catch { memoryOnly = true; } }
let state: State = read() ?? fresh(); write(state);
export const storageFailed = () => memoryOnly;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const getState = () => state;
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** Every change starts from what is on disk, so two open windows cannot overwrite each other. */
export function update(f: (s: State) => State) {
  const base = memoryOnly ? state : read() ?? state, next = f(base);
  if (next === base && base === state) return;
  state = next; write(state); emit();
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { state = read() ?? state; emit(); } });
export const useStore = () => useSyncExternalStore(subscribe, getState);

/* ---- timer actions: each one is a no-op when it no longer applies ---- */
export const timerStart = (cat: Category, goal = 0) => update((s) => (s.timer ? s : { ...s, timer: startTimer(uid(), cat, Date.now(), goal) }));
export const timerPause = () => update((s) => (s.timer ? { ...s, timer: pauseTimer(s.timer, Date.now()) } : s));
export const timerResume = () => update((s) => (s.timer ? { ...s, timer: resumeTimer(s.timer, Date.now()) } : s));
/** Applies pauses and resumes made outside the app, at the moment they were pressed. */
export function applyOutside() { const l = takeActions(); if (l.length) update((s) => { let t = s.timer; for (const a of l) if (t && a.id === t.id) t = a.act === 'pause' ? pauseTimer(t, a.at) : resumeTimer(t, Math.max(a.at, t.segs.length ? t.segs[t.segs.length - 1][1] : 0)); return t === s.timer ? s : { ...s, timer: t }; }); }
export const timerDiscard = (id: string) => update((s) => (s.timer?.id === id ? { ...s, timer: null } : s));
export function timerFinish(id: string, keep?: number): 'saved' | 'short' | 'gone' {
  let out: 'saved' | 'short' | 'gone' = 'gone';
  update((s) => {
    if (s.timer?.id !== id) return s;
    const now = Date.now(); if ((keep ?? elapsed(s.timer, now)) < MIN_SESSION) { out = 'short'; return { ...s, timer: null }; }
    const add = toSessions(s.timer, now, keep); out = 'saved';
    return { ...s, timer: null, sessions: addSessions(s.sessions, add), unsent: [...s.unsent, ...add.map((x) => x.id)] };
  });
  return out;
}
export const saveTargets = (t: Targets) => update((s) => ({ ...s, targets: setTargets(s.targets, dayKey(Date.now()), t), settingsUpdated: Date.now() }));
export const savePrefs = (p: Partial<Prefs>) => update((s) => ({ ...s, prefs: { ...s.prefs, ...p }, settingsUpdated: Date.now() }));

export const todoDone = (t: Todo, today: string) => (t.daily ? t.done === today : !!t.done);
export const todoAdd = (text: string, daily: boolean) => { const x = text.trim().slice(0, 300); if (x) update((s) => ({ ...s, todos: [...s.todos, { id: uid(), text: x, daily, done: null, created: Date.now(), updated: Date.now() }] })); };
export const todoEdit = (id: string, p: Partial<Todo>) => update((s) => ({ ...s, todos: s.todos.map((t) => (t.id === id ? { ...t, ...p, updated: Date.now() } : t)) }));

/* ---- derived ---- */
let memo: { a: unknown[]; r: Summary } | null = null;
export function summaryOf(s: State, today: string, live?: Session[]): Summary {
  const a = [s.sessions, s.targets, s.firstDay, today];
  if (live?.length) return summarize([...s.sessions, ...live], s.targets, s.firstDay, today);
  if (!memo || memo.a.some((x, i) => x !== a[i])) memo = { a, r: summarize(s.sessions, s.targets, s.firstDay, today) };
  return memo.r;
}

/* ---- backup ---- */
export function exportData(): string { const { auth: _a, cloud: _c, ...rest } = state; return JSON.stringify({ app: 'focus-forest', exported: new Date().toISOString(), data: rest }, null, 1); }
const isSession = (x: Session) => x && typeof x.id === 'string' && typeof x.run === 'string' && (x.cat === 'lecture' || x.cat === 'practice') && /^\d{4}-\d\d-\d\d$/.test(x.day) && [x.start, x.end, x.seconds].every(Number.isFinite) && x.seconds > 0 && x.seconds <= 90000;
/** Merges a backup into this device. Existing records are never removed or doubled. */
export function importData(text: string): number {
  const f = JSON.parse(text); if (f?.app !== 'focus-forest' || !Array.isArray(f.data?.sessions)) throw new Error('not a backup');
  let n = 0;
  update((s) => {
    const inc: Session[] = f.data.sessions.filter(isSession), sessions = addSessions(s.sessions, inc), had = new Set(s.sessions.map((x) => x.id)), neu = sessions.filter((x) => !had.has(x.id)); n = neu.length;
    const todos = mergeTodos(s.todos, (Array.isArray(f.data.todos) ? f.data.todos : []).filter((t: Todo) => t && typeof t.id === 'string' && typeof t.text === 'string' && Number.isFinite(t.updated)));
    const empty = !s.sessions.length, first = typeof f.data.firstDay === 'string' && /^\d{4}-\d\d-\d\d$/.test(f.data.firstDay) ? f.data.firstDay : s.firstDay;
    const okT = Array.isArray(f.data.targets) && f.data.targets.every((t: TargetEntry) => t && typeof t.from === 'string' && Number.isFinite(t.lecture) && Number.isFinite(t.practice));
    return { ...s, sessions, todos, unsent: [...s.unsent, ...neu.map((x) => x.id)], firstDay: first < s.firstDay ? first : s.firstDay, seed: empty && Number.isInteger(f.data.seed) ? f.data.seed : s.seed, targets: empty && okT && f.data.targets.length ? f.data.targets : s.targets };
  });
  return n;
}
export function mergeTodos(a: Todo[], b: Todo[]): Todo[] { const m = new Map(a.map((t) => [t.id, t])); for (const t of b) { const o = m.get(t.id); if (!o || t.updated > o.updated) m.set(t.id, t); } return [...m.values()].sort((x, y) => x.created - y.created); }
export const freshAccountState = (s: State): State => ({ ...fresh(), welcomed: true, auth: s.auth, cloud: s.cloud, prefs: s.prefs });
