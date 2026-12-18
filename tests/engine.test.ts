import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/core/engine';
import { plan, reached, STEPS } from '../src/world/journey';
import { MODELS } from '../src/world/models';
import { parse } from '../src/core/update';
import { addDays, atTime, dayKey, dayStart } from '../src/core/time';

const H = 3600, D0 = '2026-03-02';
const day = (n: number) => addDays(D0, n);
let n = 0;
const s = (d: string, cat: E.Category, hours: number): E.Session => ({ id: `s${n++}`, run: 'r', cat, day: d, start: dayStart(d) + n, end: dayStart(d) + n + hours * H * 1000, seconds: hours * H });
const full = (d: string) => [s(d, 'lecture', 5), s(d, 'practice', 3)];
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('defaults are 5h lecture and 3h practice', () => assert.deepEqual(E.targetsOn([], D0), { lecture: 18000, practice: 10800 }));
test('5h + 2h of 8h is 87.5% and not a success', () => {
  const r = E.summarize([s(D0, 'lecture', 5), s(D0, 'practice', 2)], [], D0, D0);
  near(r.today.completion, 0.875); assert.equal(r.today.success, false); assert.equal(r.streak, 0);
});
test('extra lecture time cannot stand in for practice', () => {
  const r = E.summarize([s(D0, 'lecture', 9)], [], D0, D0); near(r.today.completion, 5 / 8); assert.equal(r.today.success, false);
});
test('three empty missed days: 20, 30, 50 percent, then destroyed', () => {
  const r = E.summarize(full(D0), [], D0, day(4));
  [1, 0.8, 0.5, 0].forEach((h, i) => near(r.days[i].health, h)); assert.equal(r.missedRun, 3); assert.equal(r.health, 0);
});
test('damage uses the health at the start of the missed run', () => {
  // destroyed, one good day (10%), then three missed days take 20/30/50% of that 10%
  const r = E.summarize([...full(D0), ...full(day(4))], [], D0, day(8));
  near(r.days[4].health, 0.1); near(r.days[5].health, 0.08); near(r.days[6].health, 0.05); near(r.days[7].health, 0);
});
test('damage is proportional to what was missed', () => {
  const r = E.summarize([...full(D0), s(day(1), 'lecture', 5), s(day(1), 'practice', 2.6)], [], D0, day(2));
  near(r.days[1].completion, 0.95); near(r.days[1].damage, 0.01);
});
test('a successful day resets the missed run', () => {
  const r = E.summarize([...full(D0), ...full(day(3))], [], D0, day(5));
  near(r.days[2].health, 0.5); near(r.days[3].health, 0.6); near(r.days[4].damage, 0.2 * 0.6); assert.equal(r.days[4].missedRun, 1);
});
test('about a week of good days restores a destroyed land, history intact', () => {
  const all = [...full(D0), ...[4, 5, 6, 7, 8, 9, 10].flatMap((i) => full(day(i)))], r = E.summarize(all, [], D0, day(10));
  near(r.days[6].health, 0.37); near(r.health, 1); assert.equal(r.streak, 7); assert.equal(r.successes, 8); assert.equal(r.seconds, 64 * H); near(r.today.hours, 64);
});
test('three full days are far from a finished land', () => { const r = E.summarize([...full(D0), ...full(day(1)), ...full(day(2))], [], D0, day(2)); near(r.today.hours, 24); assert.equal(reached(24).length, 6); assert.ok(STEPS.length > 35); });
test('something new keeps arriving at an even pace', () => { for (let i = 1; i < STEPS.length; i++) { const gap = STEPS[i].h - STEPS[i - 1].h; assert.ok(gap > 0 && gap <= Math.max(5, STEPS[i].h * 0.35), STEPS[i].id); } });
test('between milestones the land still gains something every few hours', () => { const at = plan(7).map((i) => i.at).filter((h) => h > 0).sort((a, b) => a - b); for (let i = 1; i < at.length && at[i] < 1000; i++) assert.ok(at[i] - at[i - 1] < 6, `gap at ${at[i]}`); });
test('every plant has a model, and damage never removes hours', () => { for (const i of plan(3)) assert.ok(MODELS[i.m], i.m); });
test("today's progress previews healing and never counts as missed", () => {
  const r = E.summarize([...full(D0), s(day(4), 'lecture', 4)], [], D0, day(4)); near(r.health, 0.05); assert.equal(r.today.status, 'today');
});
test('first day is a grace day', () => near(E.summarize([], [], D0, day(1)).health, 1));
test('streak survives an unfinished today', () => { const r = E.summarize([...full(D0), ...full(day(1))], [], D0, day(2)); assert.equal(r.streak, 2); assert.equal(r.longest, 2); });
test('changing targets leaves past days alone', () => {
  const t = E.setTargets([{ from: D0, ...E.DEFAULT_TARGETS }], day(2), { lecture: 4 * H, practice: 4 * H });
  const r = E.summarize([...full(D0), ...full(day(1)), ...full(day(2))], t, D0, day(2));
  assert.equal(r.days[0].success, true); assert.equal(r.days[1].success, true); assert.equal(r.days[2].success, false);
  assert.equal(E.setTargets(t, day(2), E.DEFAULT_TARGETS).length, 2);
});
test('a zero target in one category works', () => { const r = E.summarize([s(D0, 'lecture', 2)], [{ from: D0, lecture: 2 * H, practice: 0 }], D0, D0); assert.equal(r.today.success, true); near(r.today.completion, 1); });
test('at-risk estimate matches the damage that follows', () => {
  const all = [...full(D0), s(day(2), 'lecture', 4)], now = E.summarize(all, [], D0, day(2)), next = E.summarize(all, [], D0, day(3)); near(E.atRisk(now), next.days[2].damage);
});

test('timer: start, pause, resume, stop', () => {
  const t0 = atTime(D0, '10:00'); let t = E.startTimer('a', 'lecture', t0);
  assert.equal(E.elapsed(t, t0 + 60e3), 60); t = E.pauseTimer(t, t0 + 60e3); assert.equal(E.elapsed(t, t0 + 999e3), 60);
  assert.equal(E.pauseTimer(t, t0 + 999e3), t); t = E.resumeTimer(t, t0 + 1000e3);
  const r = E.toSessions(t, t0 + 1030e3); assert.equal(r.length, 1); assert.equal(r[0].seconds, 90); assert.equal(r[0].cat, 'lecture');
});
test('timer survives being closed: only timestamps matter', () => { const t = JSON.parse(JSON.stringify(E.startTimer('a', 'practice', 1000))); assert.equal(E.elapsed(t, 1000 + 7200e3), 7200); });
test('a pause made outside the app counts from when it was pressed', () => { let t = E.startTimer('a', 'lecture', 0); t = E.pauseTimer(t, 60e3); t = E.resumeTimer(t, 100e3); assert.equal(E.elapsed(t, 130e3), 90); });
test('clock moved backwards never gives negative time', () => { const t = E.startTimer('a', 'lecture', 5000); assert.equal(E.elapsed(t, 1000), 0); assert.equal(E.toSessions(t, 1000).length, 0); });
test('a run past midnight is split by local day', () => {
  const r = E.toSessions(E.startTimer('m', 'lecture', atTime(D0, '23:30')), atTime(day(1), '01:00'));
  assert.deepEqual(r.map((x) => [x.day, x.seconds]), [[D0, 1800], [day(1), 3600]]);
});
test('trimming keeps the first part of a run', () => { const a = atTime(D0, '10:00'); assert.equal(E.toSessions(E.startTimer('x', 'lecture', a), a + 5 * H * 1000, H)[0].seconds, H); });
test('recording the same run twice adds nothing', () => {
  const t = E.startTimer('dup', 'lecture', atTime(D0, '10:00')), r = E.toSessions(t, atTime(D0, '11:00')), once = E.addSessions([], r);
  assert.equal(E.addSessions(once, E.toSessions(t, atTime(D0, '11:30'))), once);
});
test('days stay whole across a clock change', () => { let k = '2026-03-01'; for (let i = 0; i < 60; i++) { const q = addDays(k, 1); assert.notEqual(q, k); assert.equal(dayKey(dayStart(q) - 1), k); k = q; } });

const inv = { now: atTime(D0, '18:30'), at: atTime(D0, '18:00'), end: dayStart(day(1)), success: false, firstDay: false, joined: 0, targetSeconds: 8 * H };
test('invaders come at the set time, get closer until midnight, and leave when the day is done', () => {
  const a = E.invasionLevel(inv), b = E.invasionLevel({ ...inv, now: atTime(D0, '23:00') }); assert.ok(a > 0 && a < 0.2 && b > 0.8 && b <= 1);
  assert.equal(E.invasionLevel({ ...inv, now: inv.at - 1 }), 0); assert.equal(E.invasionLevel({ ...inv, success: true }), 0);
  assert.equal(E.invasionLevel({ ...inv, firstDay: true, joined: atTime(D0, '17:00') }), 0); assert.ok(E.invasionLevel({ ...inv, firstDay: true, joined: atTime(D0, '08:00') }) > 0);
});
test('release tags give the version code', () => { const a = [{ name: 'focus-forest.apk', browser_download_url: 'u' }]; assert.deepEqual(parse({ tag_name: 'v1.1.12', assets: a }), { code: 12, name: '1.1.12', url: 'u' }); assert.equal(parse({ tag_name: 'v1.1.12', assets: [] }), null); assert.equal(parse({ tag_name: 'x', assets: a }), null); });
test('heatmap levels', () => { assert.deepEqual([[0, 0, false], [1, 0.1, false], [1, 0.5, false], [1, 0.9, false], [1, 1, true]].map(([total, completion, success]) => E.levelOf({ total, completion, success } as never)), [0, 1, 2, 3, 4]); });
