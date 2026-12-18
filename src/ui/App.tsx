import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { atRisk, Category, DayState, invasionLevel, Summary, toSessions, elapsed } from '../core/engine';
import { addDays, atTime, dayKey, dayStart, fmtDay, fmtDur } from '../core/time';
import { State, storageFailed, summaryOf, todoDone, update, useStore } from '../core/store';
import { check, useUpdate } from '../core/update';
import * as N from '../core/native';
import { cloudConfig, Friend, sync } from '../core/cloud';
import { World, WorldState } from '../world/scene';
import { landName, nextStep, reached, Step, stepAt, STEPS } from '../world/journey';
import { Focus, NAME, runTime } from './Focus';
import { condition, Insights } from './Insights';
import { Todos } from './Todo';
import { Friends } from './Friends';
import { Settings, TargetEditor } from './Settings';
import { Dialog, dialogs, Icon, Stem, toast, Toasts } from './bits';

type Route = 'home' | 'focus' | 'forest' | 'insights' | 'friends' | 'todo' | 'settings';
const NAV: [Route, string][] = [['home', 'Home'], ['focus', 'Focus'], ['forest', 'Forest'], ['insights', 'Insights'], ['friends', 'Friends'], ['todo', 'To-do'], ['settings', 'Settings']];
const SCENIC: Route[] = ['home', 'focus', 'forest'];
interface Visit { title: string; sub: string; scene: WorldState; back: Route }
interface Preview { hours: number; health: number; menace: number; hour: number }

function useNow(running: boolean) {
  const [now, set] = useState(Date.now());
  useEffect(() => { const f = () => set(Date.now()); f(); const h = setInterval(f, running ? 1000 : 15000); document.addEventListener('visibilitychange', f); addEventListener('focus', f); return () => { clearInterval(h); document.removeEventListener('visibilitychange', f); removeEventListener('focus', f); }; }, [running]);
  return now;
}

export function App() {
  const state = useStore(), running = !!state.timer && state.timer.since !== null, now = Math.max(useNow(running), state.timer?.since ?? 0);
  const today = dayKey(now), t = state.timer;
  const sum = useMemo(() => summaryOf(state, today, t ? toSessions(t, now) : undefined), [state, today, t ? now : 0]); // eslint-disable-line
  const [route, setRoute] = useState<Route>('home'), [visit, setVisit] = useState<Visit | null>(null), [preview, setPreview] = useState<Preview | null>(null);
  const [cat, setCat] = useState<Category>('lecture'), [goal, setGoal] = useState(0), [ready, setReady] = useState(false), [shown, setShown] = useState(false);
  const d = sum.today, target = d.targets.lecture + d.targets.practice, at = atTime(today, state.prefs.invasionTime);
  const invasion = invasionLevel({ now, at, end: dayStart(addDays(today, 1)), success: d.success, firstDay: today === state.firstDay, joined: state.joined, targetSeconds: target });
const hours = d.hours;

  const media = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)'), []), [osStill, setOs] = useState(media.matches);
  useEffect(() => { const f = () => setOs(media.matches); media.addEventListener?.('change', f); return () => media.removeEventListener?.('change', f); }, [media]);
  const still = osStill || state.prefs.motion === 'less';

  const go = useCallback((r: Route) => { setVisit(null); setPreview(null); setRoute(r); document.querySelector('.sheet')?.scrollTo(0, 0); }, []);
  useEffect(() => { // Android back button
    window.__back = () => { const top = dialogs[dialogs.length - 1]; if (top) { top(); return true; } if (visit) { setRoute(visit.back); setVisit(null); return true; } if (preview) { setPreview(null); return true; } if (route !== 'home') { go('home'); return true; } return false; };
  }, [route, visit, preview, go]);

  useEffect(() => { const f = () => { if (!document.hidden) check(true); }; const h = setTimeout(f, 4000), i = setInterval(f, 6 * 3600e3); return () => { clearTimeout(h); clearInterval(i); }; }, []);
  /* ---- the land ---- */
  const cv = useRef<HTMLCanvasElement>(null), scene = useRef<World | null>(null), [flat, setFlat] = useState(false), [touched, setTouched] = useState<{ s: Step; k: number; isNew?: boolean } | null>(null);
  const own: WorldState = { seed: state.seed, hours, health: sum.health, menace: invasion, tier: Math.min(2, sum.missedRun) };
  const view: WorldState = visit ? visit.scene : preview ? { ...own, hours: preview.hours, health: preview.health, menace: preview.menace, tier: preview.menace ? 1 : 0, hour: preview.hour } : own;
  const scenic = !!visit || SCENIC.includes(route);
  useEffect(() => {
    let s: World; try { s = new World(cv.current!, own); } catch { setFlat(true); setReady(true); return; }
    scene.current = s; s.onReady = () => setReady(true);
    const fit = () => s.resize(innerWidth, innerHeight); fit(); addEventListener('resize', fit); s.start();
    const vis = () => (document.hidden ? s.stop() : s.start()); document.addEventListener('visibilitychange', vis);
    return () => { removeEventListener('resize', fit); document.removeEventListener('visibilitychange', vis); s.stop(); };
  }, []); // eslint-disable-line
  useEffect(() => { scene.current?.set(view); });
  useEffect(() => { const s = scene.current; if (!s) return; s.reduced = still; s.calm = route === 'focus' && !visit; if (scenic && !document.hidden) s.start(); else { const h = setTimeout(() => s.stop(), 380); return () => clearTimeout(h); } }, [scenic, still, route, visit]);
  const first = useRef(true), frame = useCallback((instant = false) => {
    const wide = innerWidth > 820, r = visit ? 'forest' : route;
    scene.current?.camera(r === 'home' ? { dist: wide ? 17 : 20, lift: wide ? 0 : 0.3, x: wide ? -2.4 : 0, z: wide ? 0.4 : 0 } : r === 'focus' ? { dist: 13, lift: 0, x: 0.2, z: 1 } : { dist: wide ? 18 : 22, lift: wide ? 0 : 0.1, x: 0, z: 0 }, instant);
  }, [route, visit]);
  useEffect(() => { if (!scenic) return; frame(first.current); first.current = false; }, [frame, scenic]);
  // one finger moves, two fingers zoom and turn, a tap touches, a double tap zooms in
  const vel = useRef({ x: 0, y: 0, t: 0 }), fingers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(false), lastTap = useRef({ t: 0, x: 0, y: 0 });
  const pointer = {
    onPointerDown: (e: React.PointerEvent) => { (e.target as Element).setPointerCapture?.(e.pointerId); if (!fingers.current.size) { moved.current = false; vel.current = { x: 0, y: 0, t: e.timeStamp }; scene.current?.fling(0, 0); } fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); },
    onPointerMove: (e: React.PointerEvent) => {
      const f = fingers.current, p = f.get(e.pointerId), s = scene.current; if (!p || !s) return; const x = e.clientX, y = e.clientY;
      if (f.size === 1) { if (!moved.current && Math.hypot(x - p.x, y - p.y) < 7) return; moved.current = true; if (e.shiftKey || e.buttons === 2) s.turn((p.x - x) * 0.006); else { s.pan(x - p.x, y - p.y); const v = vel.current, dt = Math.max(1, e.timeStamp - v.t), k = Math.min(1, dt / 40); v.x += ((x - p.x) / dt - v.x) * k; v.y += ((y - p.y) / dt - v.y) * k; v.t = e.timeStamp; } }
      else if (f.size === 2) { moved.current = true; let o = { x: 0, y: 0 }; f.forEach((v, k) => { if (k !== e.pointerId) o = v; }); const a = Math.hypot(p.x - o.x, p.y - o.y), b = Math.hypot(x - o.x, y - o.y); if (a > 10 && b > 10) s.zoom(a / b); const g = Math.atan2(y - o.y, x - o.x) - Math.atan2(p.y - o.y, p.x - o.x); s.turn(Math.atan2(Math.sin(g), Math.cos(g))); s.pan((x - p.x) / 2, (y - p.y) / 2); }
      f.set(e.pointerId, { x, y });
    },
    onPointerUp: (e: React.PointerEvent) => {
      const had = fingers.current.delete(e.pointerId), s = scene.current, v = vel.current; if (had && moved.current && !fingers.current.size && s && e.timeStamp - v.t < 60) s.fling(v.x, v.y); if (!had || moved.current || fingers.current.size || !s) return; const l = lastTap.current, again = e.timeStamp - l.t < 320 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 40; lastTap.current = { t: again ? 0 : e.timeStamp, x: e.clientX, y: e.clientY };
      if (again) return s.zoom(0.62); const r = s.tap(e.clientX, e.clientY); if (r.scared) N.buzz(22); else if (r.step) { N.buzz(8); setTouched({ s: r.step, k: Date.now() }); }
    },
    onPointerCancel: (e: React.PointerEvent) => { fingers.current.delete(e.pointerId); }, onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onWheel: (e: React.WheelEvent) => scene.current?.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004)),
  };
  useEffect(() => { if (!touched) return; const h = setTimeout(() => setTouched(null), touched.isNew ? 5200 : 2600); return () => clearTimeout(h); }, [touched]);

  /* ---- moments ---- */
  const prevInv = useRef(0);
  useEffect(() => {
    if (d.success && state.seenSuccess !== today && ready) { update((s) => ({ ...s, seenSuccess: today })); scene.current?.victory(); N.buzz(60); toast(prevInv.current > 0 ? 'The Hollow has fled. Your land is safe tonight.' : 'Both targets done. Your land is safe today.'); }
    prevInv.current = invasion;
  }, [d.success, today, ready, invasion]); // eslint-disable-line
  const fresh = reached(hours).length; // a milestone was crossed: show where it happened
  useEffect(() => {
    if (!ready || !state.welcomed || hours <= state.seenHours) return; const news = STEPS.filter((s) => s.h > state.seenHours && s.h <= hours); if (!news.length) return; const s = news[news.length - 1];
    update((q) => ({ ...q, seenHours: hours })); setTouched({ s, k: Date.now(), isNew: true }); N.buzz(40); if (!scenic || visit || preview || route === 'focus') return;
    scene.current?.camera({ x: s.at[0], z: s.at[1], dist: 11 }); scene.current?.burst(50); const h = setTimeout(() => frame(), 4600); return () => clearTimeout(h);
  }, [fresh, ready, state.welcomed]); // eslint-disable-line
  useEffect(() => { if (storageFailed()) toast('This browser is not saving data. Your progress will be lost when you close it.'); }, []);
  useEffect(() => { const h = setTimeout(() => setShown(true), 6000); return () => clearTimeout(h); }, []);

  /* ---- notifications: set from the current state, so they are right even if the app is closed ---- */
  const P = state.prefs;
  useEffect(() => {
    for (let i = 0; i < 3; i++) { const day = addDays(today, i), when = atTime(day, P.invasionTime), left = target - Math.min(d.lecture, d.targets.lecture) - Math.min(d.practice, d.targets.practice); if (P.notifyEvening && when > Date.now() && !(i === 0 && d.success)) N.alarm(`eve${i}`, when, 'The Hollow is here', i === 0 ? `${fmtDur(left)} of focus still saves your land tonight.` : 'Finish today or they will tear it up at midnight.'); else N.cancel(`eve${i}`); }
  }, [today, P.invasionTime, P.notifyEvening, d.success, state.sessions, state.targets, running]); // eslint-disable-line
  useEffect(() => {
    if (!t) { N.cancel('goal'); N.cancel('target'); N.idle(); return; }
    const now2 = Date.now(), run = elapsed(t, now2), x = summaryOf(state, dayKey(now2), toSessions(t, now2)).today, left = x.targets[t.cat] - x[t.cat];
    N.showTimer({ id: t.id, title: NAME[t.cat], cat: t.cat, running: t.since !== null, elapsed: Math.round(run * 1000), at: now2, base: Math.round((x[t.cat] - run) * 1000), target: x.targets[t.cat] * 1000, floating: P.floating !== false });
    if (t.since === null) { N.cancel('goal'); N.cancel('target'); return; }
    if (P.notifyTarget && t.goal > run) N.alarm('goal', Date.now() + (t.goal - run) * 1000, `${fmtDur(t.goal)} of focus done`, 'Finish the session or keep going.'); else N.cancel('goal');
    if (P.notifyTarget && left > 0) N.alarm('target', Date.now() + left * 1000, `${NAME[t.cat]} target reached`, 'Open the app to see what grew.'); else N.cancel('target');
  }, [t, P.notifyTarget, P.floating, today, state.targets]); // eslint-disable-line

  /* ---- sync quietly when there is something to do and a connection ---- */
  const signed = state.auth?.uid;
  useEffect(() => { if (!signed || !cloudConfig()) return; const f = () => { if (!document.hidden) sync().catch(() => {}); }; const h = setTimeout(f, 1500); addEventListener('online', f); document.addEventListener('visibilitychange', f); const iv = setInterval(f, 300000); return () => { clearTimeout(h); clearInterval(iv); removeEventListener('online', f); document.removeEventListener('visibilitychange', f); }; }, [signed, state.sessions.length, state.todos, state.targets]);

  const visitDay = (x: DayState) => setVisit({ title: fmtDay(x.day, { day: 'numeric', month: 'long', year: 'numeric' }), sub: `${landName(x.hours)} at ${fmtDur(x.hours * 3600)}, ${Math.round(x.health * 100)}% health`, back: 'insights', scene: { seed: state.seed, hours: x.hours, health: x.health, menace: 0, tier: 0 } });
  const visitFriend = (f: Friend) => { const current = f.day === today; setVisit({ title: `${f.username}'s land`, sub: [`${landName(f.hours ?? 0)}, ${Math.round(f.hours ?? 0)}h`, condition(f.health!).toLowerCase(), f.completion !== null ? `${Math.round((current ? f.completion : 0) * 100)}% of today's target` : '', f.streak ? `${f.streak} day streak` : ''].filter(Boolean).join(', '), back: 'friends', scene: { seed: f.seed!, hours: f.hours ?? 0, health: f.health!, menace: 0, tier: 0 } }); };

  const hr = new Date(now).getHours() + new Date(now).getMinutes() / 60, dark = hr >= 18.5 || hr < 5.5;
  useEffect(() => { window.Shell?.bars?.(!scenic && !dark); }, [scenic, dark]);
  return <div className={`app ${scenic ? 'scenic' : 'plain'} r-${visit ? 'visit' : preview ? 'preview' : route}${dark ? ' dark' : ''}${still ? ' still' : ''}${state.welcomed ? '' : ' new'}${flat ? ' flat' : ''}`}>
    <canvas ref={cv} {...pointer} role="img" aria-label={`Your land: ${landName(hours)}, ${condition(sum.health)}${invasion ? ', under invasion' : ''}`} />
    <div className="scrim" aria-hidden="true" />
    {visit ? <VisitView v={visit} close={() => { setRoute(visit.back); setVisit(null); }} /> :
      route === 'home' ? <Home {...{ state, sum, invasion, now, go }} /> :
      route === 'focus' ? <Focus {...{ state, sum, now, cat, setCat, goal, setGoal }} /> :
      route === 'forest' ? <Forest {...{ state, sum, invasion, preview, setPreview, now }} scene={scene} recentre={() => frame()} /> :
      <main className="sheet" key={route}>{route === 'insights' && <Insights sum={sum} sessions={state.sessions} visit={visitDay} />}{route === 'friends' && <Friends state={state} visit={visitFriend} openSettings={() => go('settings')} />}{route === 'todo' && <Todos state={state} today={today} />}{route === 'settings' && <Settings key={state.auth?.uid ?? 'none'} state={state} />}</main>}
    {scenic && touched && <div className={`found${touched.isNew ? ' fresh' : ''}`} key={touched.k} role="status"><b>{touched.isNew ? `New: ${touched.s.name}` : touched.s.name}</b><span>{touched.isNew ? touched.s.line : `Arrived after ${fmtDur(touched.s.h * 3600)}`}</span></div>}
    {!visit && <nav aria-label="Main">{NAV.map(([r, l]) => <button key={r} className={`n-${r}`} aria-current={route === r ? 'page' : undefined} onClick={() => go(r)}><Icon n={r} /><span>{l}</span></button>)}</nav>}
    {(ready || shown) && state.welcomed && t && N.hasFloat() && !state.askedFloat && !N.canFloat() && P.floating !== false && <Dialog title="Keep the timer in view" onClose={() => update((s) => ({ ...s, askedFloat: true }))}><p>When you leave the app, a small timer can stay at the edge of the screen. Pause it there, or tap the time to come back.</p><p className="soft">Android will open a settings page. Turn on "Display over other apps" for Focus Forest.</p><button className="cta wide" onClick={() => { update((s) => ({ ...s, askedFloat: true })); N.askFloat(); }}>Allow floating timer</button><button className="ghost wide" onClick={() => update((s) => ({ ...s, askedFloat: true }))}>Not now</button></Dialog>}
    <Toasts />
    <div className={`loading${ready || shown ? ' gone' : ''}`} aria-hidden={ready || shown}><svg viewBox="0 0 80 80" aria-hidden="true">{[10, 19, 28].map((r, i) => <circle key={r} cx="40" cy="40" r={r} style={{ animationDelay: `${i * 0.18}s` }} pathLength={1} />)}</svg><p>Waking the land</p></div>
    {!state.welcomed && (ready || shown) && <Welcome state={state} />}
  </div>;
}

const toMidnight = (now: number) => fmtDur(Math.ceil((dayStart(addDays(dayKey(now), 1)) - now) / 60000) * 60);
function Next({ hours }: { hours: number }) {
  const { next, t } = stepAt(hours); return <div className="next"><p>{next ? <>Next: {next.name}<span>in {fmtDur(Math.max(60, (next.h - hours) * 3600))}</span></> : <>Everything has awakened<span>{Math.floor(hours)}h</span></>}</p><div className="bar"><i style={{ transform: `scaleX(${t})` }} /></div></div>;
}
function Home({ state, sum, invasion, now, go }: { state: State; sum: Summary; invasion: number; now: number; go: (r: Route) => void }) {
  const neu = useUpdate().state === 'available', d = sum.today, t = state.timer, target = d.targets.lecture + d.targets.practice, left = target * (1 - d.completion), open = state.todos.filter((x) => !x.deleted && !todoDone(x, d.day)), risk = atRisk(sum);
  return <><header className="top"><div><h1>{landName(d.hours)}</h1><p>{fmtDur(d.hours * 3600)} grown{sum.health < 0.995 && `, ${Math.round(sum.health * 100)}% health`}</p></div><div className="acts"><button className="glass" aria-label={`To-do, ${open.length} open`} onClick={() => go('todo')}><Icon n="todo" />{open.length > 0 && <b>{open.length}</b>}</button><button className={`glass${neu ? ' dot' : ''}`} aria-label={neu ? 'Settings, update available' : 'Settings'} onClick={() => go('settings')}><Icon n="settings" /></button></div></header>
    <section className="home">
      {invasion > 0 ? <p className="alert"><b>{invasion < 0.4 ? 'The Hollow is here.' : invasion < 0.75 ? 'They are closing in.' : 'They are tearing it up.'}</b> Focus {fmtDur(left)} more to drive them out. {toMidnight(now)} until midnight{risk > 0.005 ? `, then up to ${Math.max(1, Math.round(risk * 100))}% is destroyed.` : '.'}</p>
        : d.success ? <p className="alert good"><b>Protected.</b> Both targets are done for today.</p>
        : sum.missedRun > 0 ? <p className="alert"><b>{sum.missedRun === 1 ? 'Yesterday was missed.' : `${sum.missedRun} days missed in a row.`}</b> Finish today and the land starts to heal.</p> : <Next hours={d.hours} />}
      <div className="sumline"><p className="hero">{fmtDur(target * d.completion)}<small> of {fmtDur(target)}</small></p><p className="streak"><Icon n="flame" s={20} />{sum.streak ? `${sum.streak} day streak` : sum.longest ? 'Streak ended' : 'No streak yet'}</p></div>
      <Stem lecture={d.lecture} practice={d.practice} tl={d.targets.lecture} tp={d.targets.practice} />
      <div className="two">{(['lecture', 'practice'] as const).map((c) => <p key={c}><b className={`k ${c}`}>{NAME[c]}</b><span>{fmtDur(d[c])} <small>of {fmtDur(d.targets[c])}</small></span></p>)}</div>
      <button className="cta wide" onClick={() => go('focus')}>{t ? <><Icon n={t.since === null ? 'pause' : 'focus'} />{NAME[t.cat]} {t.since === null ? 'paused at' : 'running,'} <span className="tn">{runTime(t, now)}</span></> : <><Icon n="play" />Start focusing</>}</button>
    </section></>;
}

const HOURS: [number, string][] = [[6.3, 'Dawn'], [10, 'Day'], [17.6, 'Sunset'], [19.2, 'Dusk'], [22, 'Night']];
const toH = (v: number) => (v >= 100 ? 1000 : Math.round(1000 * (v / 100) ** 2 * 10) / 10), toV = (h: number) => Math.sqrt(Math.min(1000, h) / 1000) * 100; // finer steps at the start
function Forest({ sum, invasion, preview, setPreview, scene, recentre, now }: { state: State; sum: Summary; invasion: number; preview: Preview | null; setPreview: (p: Preview | null) => void; scene: React.RefObject<World | null>; recentre: () => void; now: number }) {
  const d = sum.today, q = preview, [list, setList] = useState(false), [hint, setHint] = useState(true); useEffect(() => { const h = setTimeout(() => setHint(false), 4500); return () => clearTimeout(h); }, []);
  const begin = () => { const n = new Date(); setPreview({ hours: Math.max(d.hours, 0), health: sum.health, menace: 0, hour: n.getHours() + n.getMinutes() / 60 }); }, h = q ? q.hours : d.hours;
  return <><header className="top"><div><h1>{q ? 'Preview' : landName(d.hours)}</h1><p>{q ? 'A look ahead. Your real land is unchanged.' : `${fmtDur(d.hours * 3600)} grown, ${Math.round(sum.health * 100)}% health`}</p></div>{q && <button className="glass" aria-label="Close preview" onClick={() => setPreview(null)}><Icon n="close" /></button>}</header>
    <div className="zoom"><button className="glass" aria-label="Zoom in" onClick={() => scene.current?.zoom(0.75)}><Icon n="plus" /></button><button className="glass" aria-label="Zoom out" onClick={() => scene.current?.zoom(1.33)}><Icon n="minus" /></button><button className="glass" aria-label="Back to the middle" onClick={recentre}><Icon n="centre" /></button></div>
    {!q && hint && <p className="hint">{invasion ? 'Tap the invaders to scare them off' : 'Drag to move, pinch to zoom, tap to look'}</p>}
    {q ? <section className="panel">
      <label className="field">{landName(h)}<output>{Math.round(h)} hours</output><input type="range" min={0} max={100} step={0.5} value={toV(h)} onChange={(e) => setPreview({ ...q, hours: toH(+e.target.value) })} /></label>
      <label className="field">Health<output>{condition(q.health)}</output><input type="range" min={0} max={100} value={Math.round(q.health * 100)} onChange={(e) => setPreview({ ...q, health: +e.target.value / 100 })} /></label>
      <div className="lengths" role="radiogroup" aria-label="Time of day">{HOURS.map(([x, l]) => <button key={x} role="radio" aria-checked={q.hour === x} onClick={() => setPreview({ ...q, hour: x })}>{l}</button>)}</div>
      <div className="pair"><button className="ghost" onClick={() => { if (q.menace >= 0.9) { scene.current?.victory(); setPreview({ ...q, menace: 0 }); } else setPreview({ ...q, menace: q.menace ? 1 : 0.15 }); }}>{!q.menace ? 'Invasion' : q.menace < 0.9 ? 'Near midnight' : 'Drive them out'}</button><button className="ghost" onClick={() => setPreview({ ...q, health: q.health < 0.5 ? 1 : 0, menace: 0 })}>{q.health < 0.5 ? 'Recover' : 'Destroy it'}</button></div>
    </section> : <section className="panel slim">
      {invasion > 0 && <p className="alert"><b>{toMidnight(now)} until midnight.</b> Finish today to save your land.</p>}
      <Next hours={d.hours} /><div className="pair"><button className="ghost" onClick={() => setList(true)}><Icon n="path" />Journey</button><button className="ghost" onClick={begin}><Icon n="eye" />Preview</button></div>
    </section>}
    {list && <Dialog title="Journey" onClose={() => setList(false)}><p className="soft">{reached(d.hours).length} of {STEPS.length} awakened after {fmtDur(d.hours * 3600)} of focus. Small things also grow in between.</p><ol className="steps" ref={(el) => { const n = el?.querySelector('.near'); if (el && n && !el.dataset.set) { el.dataset.set = '1'; el.scrollTop = (n as HTMLElement).offsetTop - el.offsetTop - 130; } }}>{STEPS.map((s, i) => { const got = d.hours >= s.h, near = !got && i < reached(d.hours).length + 3; return <li key={s.id} className={got ? 'got' : near ? 'near' : 'far'}><em>{fmtDur(s.h * 3600)}</em>{got ? <button onClick={() => { setList(false); scene.current?.camera({ x: s.at[0], z: s.at[1], dist: 11 }); }}><b>{s.name}</b><span>{s.line}</span></button> : <div><b>{near ? s.name : 'Something new'}</b>{near && nextStep(d.hours) === s && <span>in {fmtDur((s.h - d.hours) * 3600)}</span>}</div>}<Icon n={got ? 'check' : 'lock'} s={18} /></li>; })}</ol><button className="cta wide" onClick={() => setList(false)}>Close</button></Dialog>}</>;
}
function VisitView({ v, close }: { v: Visit; close: () => void }) { return <header className="top"><div><h1>{v.title}</h1><p>{v.sub}</p></div><button className="glass" aria-label="Back" onClick={close}><Icon n="close" /></button></header>; }

function Welcome({ state }: { state: State }) {
  const [step, setStep] = useState(0), done = () => update((s) => ({ ...s, welcomed: true }));
  return <div className="welcome" role="dialog" aria-modal="true" aria-label="Welcome"><div key={step}>
    {step === 0 && <><h1>Focus Forest</h1><p>This land is yours, and it is bare. Every hour you focus brings something back: grass first, then herbs, stones, flowers, water and trees.</p><p>Leave a day unfinished and something comes to tear it up.</p><button className="cta wide" onClick={() => setStep(1)}>Set my daily targets</button></>}
    {step === 1 && <><h1>Your day</h1><p>Start with these, or make them your own. You can change them any time.</p><TargetEditor state={state} /><button className="cta wide" onClick={() => { if (N.canAsk() && !N.notifyAllowed()) setStep(2); else done(); }}>Use these targets</button></>}
    {step === 2 && <><h1>An evening warning</h1><p>If your day is unfinished at 6 PM, the app can send you a notification. You can change the time in Settings.</p><button className="cta wide" onClick={async () => { await N.askNotify(); done(); }}>Allow notifications</button><button className="ghost wide" onClick={done}>Not now</button></>}
  </div></div>;
}

