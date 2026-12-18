import React, { useMemo, useState } from 'react';
import { Category, elapsed, Summary, Timer } from '../core/engine';
import { fmtClock, fmtDur, fmtTime } from '../core/time';
import { getState, State, timerDiscard, timerFinish, timerPause, timerResume, timerStart } from '../core/store';
import { buzz } from '../core/native';
import { Dialog, Icon, Seg, toast } from './bits';

export const NAME: Record<Category, string> = { lecture: 'Lecture', practice: 'Practice' };

/** The day as a cross-section of a trunk: each ring is about an hour of the target. */
function Rings({ d, active }: { d: Summary['today']; active: Category | null }) {
  const total = d.targets.lecture + d.targets.practice, n = Math.max(2, Math.min(12, Math.round(total / 3600)));
  let nl = Math.round((d.targets.lecture / total) * n); if (d.targets.lecture && !nl) nl = 1; if (d.targets.practice && nl === n) nl = n - 1;
  const paths = useMemo(() => Array.from({ length: n }, (_, i) => {
    const r = 96 + ((i + 0.5) / n) * 92; let p = '';
    for (let k = 0; k <= 96; k++) { const a = (k / 96) * Math.PI * 2 - Math.PI / 2, w = r + Math.sin(a * 3 + 0.6) * 2.6 + Math.sin(a * 5 + i * 0.35) * 1.3 + Math.sin(a * 2 - i * 0.12) * 1.8; p += `${k ? 'L' : 'M'}${(200 + Math.cos(a) * w).toFixed(2)} ${(200 + Math.sin(a) * w).toFixed(2)}`; }
    return p;
  }), [n]);
  return <svg className="rings" viewBox="0 0 400 400" aria-hidden="true">{paths.map((p, i) => {
    const c: Category = i < nl ? 'lecture' : 'practice', k = c === 'lecture' ? i : i - nl, m = c === 'lecture' ? nl : n - nl, v = Math.max(0, Math.min(1, (c === 'lecture' ? d.lectureP : d.practiceP) * m - k)), w = Math.min(7.5, 60 / n);
    return <g key={i} className={`${c}${active === c && v < 1 && (v > 0 || (c === 'lecture' ? d.lectureP : d.practiceP) * m >= k) ? ' live' : ''}`}><path d={p} className="bed" strokeWidth={w * 0.45} /><path d={p} className="fill" pathLength={1} strokeDasharray={`${v} 1.1`} strokeWidth={w} style={{ opacity: v > 0.002 ? 1 : 0 }} /></g>;
  })}</svg>;
}
const Digits = ({ s }: { s: number }) => { const c = fmtClock(s), str = `${c.h ? `${c.h}:` : ''}${c.m}:${c.s}`; return <span className={c.h ? 'digits long' : 'digits'} aria-hidden="true">{[...str].map((x, i) => <i key={str.length - i} className={x === ':' ? 'col' : ''}>{x}</i>)}</span>; };
export const runTime = (t: Timer, now: number) => { const c = fmtClock(elapsed(t, now)); return `${c.h ? `${c.h}:` : ''}${c.m}:${c.s}`; };

export function Focus({ state, sum, now, cat, setCat, goal, setGoal }: { state: State; sum: Summary; now: number; cat: Category; setCat: (c: Category) => void; goal: number; setGoal: (n: number) => void }) {
  const t = state.timer, d = sum.today, c = t?.cat ?? cat, secs = t ? elapsed(t, now) : 0, left = Math.max(0, d.targets[c] - d[c]);
  const [end, setEnd] = useState<{ id: string; secs: number; wasRunning: boolean } | null>(null);
  const todays = state.sessions.filter((s) => s.day === d.day).slice().reverse();
  const stop = () => { if (!t) return; const was = t.since !== null; timerPause(); const q = getState().timer; if (q) setEnd({ id: q.id, secs: elapsed(q, Date.now()), wasRunning: was }); };
  return <section className="focus">
    <div className="focus-main">
      <h1 className="sr">Focus timer</h1>
      <Seg label="Focus category" value={c} set={(v) => { if (t) toast(`Finish this ${NAME[t.cat].toLowerCase()} session before switching.`); else setCat(v); }} options={[['lecture', 'Lecture'], ['practice', 'Practice']]} />
      <div className={`dial ${t ? (t.since === null ? 'paused' : 'running') : ''}`}>
        <Rings d={d} active={t && t.since !== null ? t.cat : null} />
        <div className="dial-in">
          <Digits s={secs} /><span className="sr" role="timer">{fmtDur(secs)} elapsed</span>
          <p>{!t ? (left ? `${fmtDur(left)} of ${NAME[c].toLowerCase()} left today` : `${NAME[c]} target done`) : t.since === null ? 'Paused' : t.goal ? (secs < t.goal ? `${fmtDur(Math.ceil((t.goal - secs) / 60) * 60)} to go` : `${fmtDur(t.goal)} reached`) : `${fmtDur(left)} left today`}</p>
        </div>
      </div>
      <div className="controls">
        {!t && <button className="cta" onClick={() => { buzz(); timerStart(c, goal); }}><Icon n="play" />Start {NAME[c].toLowerCase()}</button>}
        {t && <><button className="cta" onClick={() => { buzz(); (t.since === null ? timerResume : timerPause)(); }}><Icon n={t.since === null ? 'play' : 'pause'} />{t.since === null ? 'Resume' : 'Pause'}</button><button className="ghost" onClick={() => { buzz(); stop(); }}><Icon n="stop" />Finish</button></>}
      </div>
      {!t && <div className="lengths" role="radiogroup" aria-label="Remind me after">{[[0, 'No limit'], [25, '25 min'], [50, '50 min'], [90, '90 min']].map(([m, l]) => <button role="radio" aria-checked={goal === (m as number) * 60} key={m} onClick={() => setGoal((m as number) * 60)}>{l}</button>)}</div>}
    </div>
    <div className="log">
      <div className="two"><p><b className="k lecture">Lecture</b><span>{fmtDur(d.lecture)} <small>of {fmtDur(d.targets.lecture)}</small></span></p><p><b className="k practice">Practice</b><span>{fmtDur(d.practice)} <small>of {fmtDur(d.targets.practice)}</small></span></p></div>
      <h2>Today's sessions</h2>
      {todays.length ? <ol>{todays.map((s) => <li key={s.id}><b className={`k ${s.cat}`}>{NAME[s.cat]}</b><span>{fmtTime(s.start)} to {fmtTime(s.end)}</span><em>{fmtDur(s.seconds)}</em></li>)}</ol> : <p className="soft">Nothing recorded yet. Each session you finish is listed here and feeds the forest.</p>}
    </div>
    {end && t && t.id === end.id && <Finish key={end.id} secs={end.secs} cat={t.cat} onKeep={() => { if (end.wasRunning) timerResume(); setEnd(null); }} onSave={(k) => { const r = timerFinish(end.id, k); setEnd(null); buzz(30); toast(r === 'saved' ? `${fmtDur(k ?? end.secs)} of ${NAME[t.cat].toLowerCase()} recorded.` : 'Too short to record. Sessions need at least 10 seconds.'); }} onDiscard={() => { timerDiscard(end.id); setEnd(null); toast('Session discarded.'); }} />}
  </section>;
}
function Finish({ secs, cat, onKeep, onSave, onDiscard }: { secs: number; cat: Category; onKeep: () => void; onSave: (k?: number) => void; onDiscard: () => void }) {
  const [trim, setTrim] = useState(secs > 4 * 3600), [mins, setMins] = useState(Math.floor(secs / 60)), [sure, setSure] = useState(false), max = Math.floor(secs / 60);
  return <Dialog title="Finish this session?" onClose={onKeep}>
    <p className="big">{fmtDur(trim ? mins * 60 : secs)} <small>of {NAME[cat].toLowerCase()}</small></p>
    {secs > 4 * 3600 && <p className="soft">This one ran for a long time. If you forgot to stop it, set the time you really focused.</p>}
    {max >= 2 && (trim ? <label className="field">Time you focused<input type="range" min={1} max={max} value={mins} onChange={(e) => setMins(+e.target.value)} aria-valuetext={fmtDur(mins * 60)} /></label> : <button className="link" onClick={() => setTrim(true)}>I stopped earlier</button>)}
    <button className="cta wide" onClick={() => onSave(trim && mins < max ? mins * 60 : undefined)}>Save session</button>
    <div className="pair"><button className="ghost" onClick={onKeep}>Keep going</button><button className="ghost warn" onClick={() => (sure ? onDiscard() : setSure(true))}>{sure ? 'Tap again to discard' : 'Discard'}</button></div>
  </Dialog>;
}
