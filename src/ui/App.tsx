import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { atRisk, Category, DayState, invasionLevel, Summary, toSessions, elapsed } from '../core/engine';
import { addDays, atTime, dayKey, fmtDay, fmtDur } from '../core/time';
import { State, storageFailed, summaryOf, todoDone, update, useStore } from '../core/store';
import * as N from '../core/native';
import { cloudConfig, Friend, sync } from '../core/cloud';
import { ForestScene, SceneState } from '../forest/scene';
import { biomeFor, stageOf, STAGES } from '../forest/layout';
import { Focus, NAME, runTime } from './Focus';
import { condition, Insights } from './Insights';
import { Todos } from './Todo';
import { Friends } from './Friends';
import { Settings, TargetEditor } from './Settings';
import { dialogs, Icon, Stem, toast, Toasts } from './bits';

type Route = 'home' | 'focus' | 'forest' | 'insights' | 'friends' | 'todo' | 'settings';
const NAV: [Route, string][] = [['home', 'Home'], ['focus', 'Focus'], ['forest', 'Forest'], ['insights', 'Insights'], ['friends', 'Friends'], ['todo', 'To-do'], ['settings', 'Settings']];
const SCENIC: Route[] = ['home', 'focus', 'forest'];
interface Visit { title: string; sub: string; scene: SceneState; back: Route }
interface Preview { grow: number; health: number; invasion: number; hour: number }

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
  const invasion = invasionLevel({ now, at, success: d.success, completion: d.completion, firstDay: today === state.firstDay, joined: state.joined, targetSeconds: target });
  const elders = Math.min(14, sum.successes - (d.success ? 1 : 0)); // today's tree joins tomorrow, so the scene never re-plants mid-day

  const media = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)'), []), [osStill, setOs] = useState(media.matches);
  useEffect(() => { const f = () => setOs(media.matches); media.addEventListener?.('change', f); return () => media.removeEventListener?.('change', f); }, [media]);
  const still = osStill || state.prefs.motion === 'less';

  const go = useCallback((r: Route) => { setVisit(null); setPreview(null); setRoute(r); document.querySelector('.sheet')?.scrollTo(0, 0); }, []);
  useEffect(() => { // Android back button
    window.__back = () => { const top = dialogs[dialogs.length - 1]; if (top) { top(); return true; } if (visit) { setRoute(visit.back); setVisit(null); return true; } if (preview) { setPreview(null); return true; } if (route !== 'home') { go('home'); return true; } return false; };
  }, [route, visit, preview, go]);

  /* ---- the forest ---- */
  const cv = useRef<HTMLCanvasElement>(null), scene = useRef<ForestScene | null>(null);
  const own: SceneState = { seed: state.seed, day: today, elders, lecture: d.lectureP, practice: d.practiceP, health: sum.health, invasion };
  const view: SceneState = visit ? visit.scene : preview ? { ...own, lecture: preview.grow, practice: preview.grow, health: preview.health, invasion: preview.invasion, hour: preview.hour } : own;
  const scenic = !!visit || SCENIC.includes(route);
  useEffect(() => {
    const s = new ForestScene(cv.current!, own); scene.current = s; s.onReady = () => setReady(true);
    const fit = () => s.resize(innerWidth, innerHeight); fit(); addEventListener('resize', fit); s.start();
    const vis = () => (document.hidden ? s.stop() : s.start()); document.addEventListener('visibilitychange', vis);
    return () => { removeEventListener('resize', fit); document.removeEventListener('visibilitychange', vis); s.stop(); };
  }, []); // eslint-disable-line
  useEffect(() => { scene.current?.set(view); });
  useEffect(() => { const s = scene.current; if (!s) return; s.reduced = still; if (scenic && !document.hidden) s.start(); else { const h = setTimeout(() => s.stop(), 450); return () => clearTimeout(h); } }, [scenic, still]);
  const first = useRef(true);
  useEffect(() => {
    const wide = innerWidth > 820, r = visit ? 'forest' : route; if (!scenic) return;
    scene.current?.camera(r === 'home' ? { horizon: wide ? 0.5 : 0.36, unit: 1, pan: wide ? -0.1 : 0 } : r === 'focus' ? { horizon: 0.52, unit: 1.12, pan: 0.03 } : { horizon: wide ? 0.5 : 0.46, unit: wide ? 1 : 1.06, pan: 0 }, first.current); first.current = false;
  }, [route, visit, scenic]);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const pointer = {
    onPointerDown: (e: React.PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; },
    onPointerMove: (e: React.PointerEvent) => { const q = drag.current; if (!q) return; const dx = e.clientX - q.x; if (!q.moved && Math.abs(dx) < 6) return; q.moved = true; q.x = e.clientX; scene.current?.pan(dx); },
    onPointerUp: (e: React.PointerEvent) => { const q = drag.current; drag.current = null; if (q && !q.moved) { const n = scene.current?.tap(e.clientX, e.clientY) ?? 0; if (n) N.buzz(18); } }, onPointerCancel: () => { drag.current = null; },
  };

  /* ---- moments ---- */
  const prevInv = useRef(0);
  useEffect(() => {
    if (d.success && state.seenSuccess !== today && ready) { update((s) => ({ ...s, seenSuccess: today })); scene.current?.victory(); N.buzz(60); toast(prevInv.current > 0 ? 'The Hollow has fled. Your forest is safe tonight.' : 'Both targets done. Your forest is fully grown.'); }
    prevInv.current = invasion;
  }, [d.success, today, ready, invasion]); // eslint-disable-line
  useEffect(() => { if (storageFailed()) toast('This browser is not saving data. Your progress will be lost when you close it.'); }, []);
  useEffect(() => { const h = setTimeout(() => setShown(true), 6000); return () => clearTimeout(h); }, []);

  /* ---- notifications: set from the current state, so they are right even if the app is closed ---- */
  const P = state.prefs;
  useEffect(() => {
    for (let i = 0; i < 3; i++) { const day = addDays(today, i), when = atTime(day, P.invasionTime), left = target - Math.min(d.lecture, d.targets.lecture) - Math.min(d.practice, d.targets.practice); if (P.notifyEvening && when > Date.now() && !(i === 0 && d.success)) N.alarm(`eve${i}`, when, 'The Hollow is at the treeline', i === 0 ? `${fmtDur(left)} of focus still protects your forest tonight.` : 'Your forest needs you. Finish today to keep it safe.'); else N.cancel(`eve${i}`); }
  }, [today, P.invasionTime, P.notifyEvening, d.success, state.sessions, state.targets, running]); // eslint-disable-line
  useEffect(() => {
    if (!t || t.since === null) { N.cancel('goal'); N.cancel('target'); if (!t) N.idle(); else N.idle(); return; }
    const run = elapsed(t, Date.now()), x = summaryOf(state, dayKey(Date.now()), toSessions(t, Date.now())).today, left = x.targets[t.cat] - x[t.cat];
    N.running(Date.now() - run * 1000, `${NAME[t.cat]} session`);
    if (P.notifyTarget && t.goal > run) N.alarm('goal', Date.now() + (t.goal - run) * 1000, `${fmtDur(t.goal)} of focus done`, 'Finish the session or keep going.'); else N.cancel('goal');
    if (P.notifyTarget && left > 0) N.alarm('target', Date.now() + left * 1000, `${NAME[t.cat]} target reached`, 'Open the app to see what grew.'); else N.cancel('target');
  }, [t, P.notifyTarget, today, state.targets]); // eslint-disable-line

  /* ---- sync quietly when there is something to do and a connection ---- */
  const signed = state.auth?.uid;
  useEffect(() => { if (!signed || !cloudConfig()) return; const f = () => { if (!document.hidden) sync().catch(() => {}); }; const h = setTimeout(f, 1500); addEventListener('online', f); document.addEventListener('visibilitychange', f); const iv = setInterval(f, 300000); return () => { clearTimeout(h); clearInterval(iv); removeEventListener('online', f); document.removeEventListener('visibilitychange', f); }; }, [signed, state.sessions.length, state.todos, state.targets]);

  const visitDay = (x: DayState) => { let n = 0; for (const q of sum.days) { if (q.day >= x.day) break; if (q.success) n++; } setVisit({ title: fmtDay(x.day, { day: 'numeric', month: 'long', year: 'numeric' }), sub: `${biomeFor(state.seed, x.day).name}, ${Math.round(x.completion * 100)}% of target, forest health ${Math.round(x.health * 100)}%`, back: 'insights', scene: { seed: state.seed, day: x.day, elders: Math.min(14, n), lecture: x.lectureP, practice: x.practiceP, health: x.health, invasion: 0, month: +x.day.slice(5, 7) - 1 } }); };
  const visitFriend = (f: Friend) => { const current = f.day === today; setVisit({ title: `${f.username}'s forest`, sub: [condition(f.health!), f.completion !== null ? `${Math.round((current ? f.completion : 0) * 100)}% of today's target` : '', f.streak ? `${f.streak} day streak` : ''].filter(Boolean).join(', '), back: 'friends', scene: { seed: f.seed!, day: today, elders: f.elders ?? 0, lecture: current ? f.lecture ?? 0 : 0, practice: current ? f.practice ?? 0 : 0, health: f.health!, invasion: 0 } }); };

  const dark = ['dusk', 'night'].includes(scene.current?.phaseName ?? '') || (new Date(now).getHours() + 5) % 24 < 10.5;
  return <div className={`app ${scenic ? 'scenic' : 'plain'} r-${visit ? 'visit' : preview ? 'preview' : route}${dark ? ' dark' : ''}${still ? ' still' : ''}${state.welcomed ? '' : ' new'}`}>
    <canvas ref={cv} {...pointer} role="img" aria-label={`Your forest: ${STAGES[stageOf(d.completion)]}, ${condition(sum.health)}${invasion ? ', under invasion' : ''}`} />
    <div className="scrim" aria-hidden="true" />
    {visit ? <VisitView v={visit} close={() => { setRoute(visit.back); setVisit(null); }} /> :
      route === 'home' ? <Home {...{ state, sum, invasion, now, go }} /> :
      route === 'focus' ? <Focus {...{ state, sum, now, cat, setCat, goal, setGoal }} /> :
      route === 'forest' ? <Forest {...{ state, sum, invasion, preview, setPreview }} scene={scene} /> :
      <main className="sheet" key={route}>{route === 'insights' && <Insights sum={sum} sessions={state.sessions} visit={visitDay} />}{route === 'friends' && <Friends state={state} visit={visitFriend} openSettings={() => go('settings')} />}{route === 'todo' && <Todos state={state} today={today} />}{route === 'settings' && <Settings key={state.auth?.uid ?? 'none'} state={state} />}</main>}
    {!visit && <nav aria-label="Main">{NAV.map(([r, l]) => <button key={r} className={`n-${r}`} aria-current={route === r ? 'page' : undefined} onClick={() => go(r)}><Icon n={r} /><span>{l}</span></button>)}</nav>}
    <Toasts />
    <div className={`loading${ready || shown ? ' gone' : ''}`} aria-hidden={ready || shown}><svg viewBox="0 0 80 80" aria-hidden="true">{[10, 19, 28].map((r, i) => <circle key={r} cx="40" cy="40" r={r} style={{ animationDelay: `${i * 0.18}s` }} pathLength={1} />)}</svg><p>Waking the forest</p></div>
    {!state.welcomed && (ready || shown) && <Welcome state={state} />}
  </div>;
}

function Home({ state, sum, invasion, now, go }: { state: State; sum: Summary; invasion: number; now: number; go: (r: Route) => void }) {
  const d = sum.today, t = state.timer, target = d.targets.lecture + d.targets.practice, left = target * (1 - d.completion), open = state.todos.filter((x) => !x.deleted && !todoDone(x, d.day)), risk = atRisk(sum);
  return <><header className="top"><div><h1>{biomeFor(state.seed, d.day).name}</h1><p>{STAGES[stageOf(d.completion)]}{sum.health < 0.995 && `, ${Math.round(sum.health * 100)}% health`}</p></div><div className="acts"><button className="glass" aria-label={`To-do, ${open.length} open`} onClick={() => go('todo')}><Icon n="todo" />{open.length > 0 && <b>{open.length}</b>}</button><button className="glass" aria-label="Settings" onClick={() => go('settings')}><Icon n="settings" /></button></div></header>
    <section className="home">
      {invasion > 0 ? <p className="alert"><b>The Hollow is in your forest.</b> {fmtDur(left)} of focus drives it out.{risk > 0.005 && ` Leaving it costs up to ${Math.max(1, Math.round(risk * 100))}% health at midnight.`}</p>
        : d.success ? <p className="alert good"><b>Protected.</b> Both targets are done for today.</p>
        : sum.missedRun > 0 ? <p className="alert"><b>{sum.missedRun === 1 ? 'Yesterday was missed.' : `${sum.missedRun} days missed in a row.`}</b> Finish today and the forest starts to heal.</p> : null}
      <div className="sumline"><p className="hero">{fmtDur(target * d.completion)}<small> of {fmtDur(target)}</small></p><p className="streak"><Icon n="flame" s={20} />{sum.streak ? `${sum.streak} day streak` : sum.longest ? 'Streak ended' : 'No streak yet'}</p></div>
      <Stem lecture={d.lecture} practice={d.practice} tl={d.targets.lecture} tp={d.targets.practice} />
      <div className="two">{(['lecture', 'practice'] as const).map((c) => <p key={c}><b className={`k ${c}`}>{NAME[c]}</b><span>{fmtDur(d[c])} <small>of {fmtDur(d.targets[c])}</small></span></p>)}</div>
      <button className="cta wide" onClick={() => go('focus')}>{t ? <><Icon n={t.since === null ? 'pause' : 'focus'} />{NAME[t.cat]} {t.since === null ? 'paused at' : 'running,'} <span className="tn">{runTime(t, now)}</span></> : <><Icon n="play" />Start focusing</>}</button>
    </section></>;
}

const HOURS: [number, string][] = [[6, 'Dawn'], [11, 'Day'], [17, 'Sunset'], [19, 'Dusk'], [22, 'Night']];
function Forest({ state, sum, invasion, preview, setPreview, scene }: { state: State; sum: Summary; invasion: number; preview: Preview | null; setPreview: (p: Preview | null) => void; scene: React.RefObject<ForestScene | null> }) {
  const d = sum.today, st = stageOf(d.completion), dots = [1, 2, 3, 4, 5] as const, q = preview;
  const [hint, setHint] = useState(true); useEffect(() => { const h = setTimeout(() => setHint(false), 4500); return () => clearTimeout(h); }, []);
  const begin = () => { const n = new Date(); setPreview({ grow: d.completion, health: sum.health, invasion: 0, hour: n.getHours() + n.getMinutes() / 60 }); };
  return <><header className="top"><div><h1>{q ? 'Preview' : biomeFor(state.seed, d.day).name}</h1><p>{q ? 'A look ahead. Your real forest is unchanged.' : `${condition(sum.health)}, ${Math.round(sum.health * 100)}% health`}</p></div>{q && <button className="glass" aria-label="Close preview" onClick={() => setPreview(null)}><Icon n="close" /></button>}</header>
    {!q && hint && <p className="hint">{invasion ? 'Tap the invaders to scare them off for a moment' : 'Drag to look around'}</p>}
    {q ? <section className="panel">
      <label className="field">Growth<output>{STAGES[stageOf(q.grow)]}</output><input type="range" min={0} max={100} value={Math.round(q.grow * 100)} onChange={(e) => setPreview({ ...q, grow: +e.target.value / 100 })} /></label>
      <label className="field">Health<output>{condition(q.health)}</output><input type="range" min={0} max={100} value={Math.round(q.health * 100)} onChange={(e) => setPreview({ ...q, health: +e.target.value / 100 })} /></label>
      <div className="lengths" role="radiogroup" aria-label="Time of day">{HOURS.map(([h, l]) => <button key={h} role="radio" aria-checked={q.hour === h} onClick={() => setPreview({ ...q, hour: h })}>{l}</button>)}</div>
      <div className="pair"><button className="ghost" onClick={() => { if (q.invasion) { scene.current?.victory(); setPreview({ ...q, invasion: 0, grow: 1 }); } else setPreview({ ...q, invasion: 1 }); }}>{q.invasion ? 'Drive them out' : 'Evening invasion'}</button><button className="ghost" onClick={() => { if (q.health < 0.5) { setPreview({ ...q, health: 1, invasion: 0 }); scene.current?.burst(80, 1); } else setPreview({ ...q, health: 0, invasion: 0 }); }}>{q.health < 0.5 ? 'Recover' : 'Three missed days'}</button></div>
    </section> : <section className="panel slim">
      <ol className="stages" aria-label={`Growth stage ${st} of 5`}>{dots.map((i) => <li key={i} className={i <= st ? 'on' : ''} aria-hidden="true" />)}</ol>
      <div className="sumline"><p className="stage">{STAGES[st]}<small>{d.success ? 'Nothing left to grow today' : st === 5 ? '' : `${fmtDur((([0, 0.12, 0.4, 0.7, 1][st]) - d.completion) * (d.targets.lecture + d.targets.practice))} to ${STAGES[st + 1].toLowerCase()}`}</small></p><button className="ghost sm" onClick={begin}>Preview</button></div>
    </section>}</>;
}
function VisitView({ v, close }: { v: Visit; close: () => void }) { return <header className="top"><div><h1>{v.title}</h1><p>{v.sub}</p></div><button className="glass" aria-label="Back" onClick={close}><Icon n="close" /></button></header>; }

function Welcome({ state }: { state: State }) {
  const [step, setStep] = useState(0), done = () => update((s) => ({ ...s, welcomed: true }));
  return <div className="welcome" role="dialog" aria-modal="true" aria-label="Welcome"><div key={step}>
    {step === 0 && <><h1>Focus Forest</h1><p>This clearing is yours. Every minute you focus grows it. Lectures raise the trees. Practice brings flowers, water and wildlife.</p><p>Miss a day and something else moves in.</p><button className="cta wide" onClick={() => setStep(1)}>Set my daily targets</button></>}
    {step === 1 && <><h1>Your day</h1><p>Start with these, or make them your own. You can change them any time.</p><TargetEditor state={state} /><button className="cta wide" onClick={() => { if (N.canAsk() && !N.notifyAllowed()) setStep(2); else done(); }}>Use these targets</button></>}
    {step === 2 && <><h1>An evening warning</h1><p>If your day is unfinished at 6 PM, the forest can send you a notification. You can change the time in Settings.</p><button className="cta wide" onClick={async () => { await N.askNotify(); done(); }}>Allow notifications</button><button className="ghost wide" onClick={done}>Not now</button></>}
  </div></div>;
}

