import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DayState, levelOf, LEVELS, Session, Summary } from '../core/engine';
import { addDays, fmtDay, fmtDur, keyDate } from '../core/time';
import { Icon, Seg } from './bits';

type Period = 'week' | 'month' | 'year';
interface Bar { key: string; label: string; name: string; lecture: number; practice: number; target: number; days: string[] }
const monday = (k: string) => addDays(k, -((keyDate(k).getDay() + 6) % 7));

function bars(p: Period, sum: Summary, today: string): { bars: Bar[]; title: string; prev: number } {
  const get = (k: string) => sum.byDay.get(k), span = (from: string, n: number) => { let t = 0; for (let i = 0; i < n; i++) t += get(addDays(from, i))?.total ?? 0; return t; };
  const one = (k: string, label: string): Bar => { const d = get(k); return { key: k, label, name: fmtDay(k, { weekday: 'short', day: 'numeric', month: 'short' }), lecture: d?.lecture ?? 0, practice: d?.practice ?? 0, target: d ? d.targets.lecture + d.targets.practice : 0, days: [k] }; };
  if (p === 'week') { const m = monday(today); return { title: 'This week', prev: span(addDays(m, -7), 7), bars: Array.from({ length: 7 }, (_, i) => one(addDays(m, i), keyDate(addDays(m, i)).toLocaleDateString([], { weekday: 'short' }))) }; }
  const [y, mo] = today.split('-').map(Number);
  if (p === 'month') { const n = new Date(y, mo, 0).getDate(), first = `${today.slice(0, 8)}01`, pn = new Date(y, mo - 1, 0).getDate(); return { title: keyDate(today).toLocaleDateString([], { month: 'long', year: 'numeric' }), prev: span(addDays(first, -pn), pn), bars: Array.from({ length: n }, (_, i) => one(addDays(first, i), i % 7 === 0 ? String(i + 1) : '')) }; }
  let prev = 0; for (const d of sum.days) if (d.day.startsWith(`${y - 1}-`)) prev += d.total;
  return { title: String(y), prev, bars: Array.from({ length: 12 }, (_, i) => { const pre = `${y}-${String(i + 1).padStart(2, '0')}`, ds = sum.days.filter((d) => d.day.startsWith(pre)), dt = keyDate(`${pre}-01`); return { key: pre, label: dt.toLocaleDateString([], { month: 'narrow' }), name: dt.toLocaleDateString([], { month: 'long' }), lecture: ds.reduce((a, d) => a + d.lecture, 0), practice: ds.reduce((a, d) => a + d.practice, 0), target: 0, days: ds.map((d) => d.day) }; }) };
}
function Chart({ list, unit }: { list: Bar[]; unit: string }) {
  const [on, setOn] = useState<number | null>(null), max0 = Math.max(3600, ...list.map((b) => Math.max(b.lecture + b.practice, b.target))), step = [1, 2, 4, 5, 10, 20, 25, 50, 100, 200].find((s) => max0 / 3600 / s <= 4) ?? 400, top = Math.ceil(max0 / 3600 / step) * step * 3600;
  const W = 340, H = 168, w = W / list.length, bw = Math.min(24, w * 0.66), y = (v: number) => H - (v / top) * H, b = on === null ? null : list[on];
  return <figure className="chart"><figcaption className="read" aria-live="polite">{b ? <><b>{b.name}</b> {fmtDur(b.lecture + b.practice)}, {fmtDur(b.lecture)} lecture and {fmtDur(b.practice)} practice</> : <span className="soft">Tap a bar for details</span>}</figcaption>
    <svg viewBox={`-26 -8 ${W + 30} ${H + 30}`} role="img" aria-label={`Focus time per ${unit}, split into lecture and practice`} onPointerLeave={(e) => e.pointerType === 'mouse' && setOn(null)}>
      {Array.from({ length: top / 3600 / step + 1 }, (_, i) => i * step).map((h) => <g key={h}><line x1={0} x2={W} y1={y(h * 3600)} y2={y(h * 3600)} className="grid" /><text x={-6} y={y(h * 3600) + 3.5} textAnchor="end">{h}h</text></g>)}
      {list.map((q, i) => { const x = i * w + (w - bw) / 2, yl = y(q.lecture), hp = (q.practice / top) * H, r = Math.min(3.5, bw / 2), gap = q.lecture && q.practice ? 2 : 0; const cap = (Y: number, h: number) => `M${x} ${Y + h}V${Y + Math.min(r, h)}Q${x} ${Y} ${x + r} ${Y}H${x + bw - r}Q${x + bw} ${Y} ${x + bw} ${Y + Math.min(r, h)}V${Y + h}Z`;
        return <g key={q.key} className={on !== null && on !== i ? 'dim' : ''}>
          {q.lecture > 0 && (q.practice > 0 ? <rect x={x} y={yl} width={bw} height={H - yl} className="lecture" /> : <path d={cap(yl, H - yl)} className="lecture" />)}
          {q.practice > 0 && <path d={cap(yl - hp, Math.max(1, hp - gap))} className="practice" />}
          {q.target > 0 && <line x1={x - 1.5} x2={x + bw + 1.5} y1={y(q.target)} y2={y(q.target)} className="aim" />}
          {q.label && <text x={i * w + w / 2} y={H + 15} textAnchor="middle">{q.label}</text>}
          <rect x={i * w} y={-8} width={w} height={H + 28} fill="transparent" onPointerEnter={() => setOn(i)} onClick={() => setOn(i)} /></g>; })}
    </svg>
    <div className="legend"><span className="k lecture">Lecture</span><span className="k practice">Practice</span>{list.some((x) => x.target) && <span className="k aim">Target</span>}</div>
    <details><summary>Show as a table</summary><table><thead><tr><th>{unit === 'month' ? 'Month' : 'Day'}</th><th>Lecture</th><th>Practice</th></tr></thead><tbody>{list.filter((x) => x.lecture + x.practice > 0).map((x) => <tr key={x.key}><td>{x.name}</td><td>{fmtDur(x.lecture)}</td><td>{fmtDur(x.practice)}</td></tr>)}</tbody></table></details>
  </figure>;
}
function Heat({ sum, today, sel, pick }: { sum: Summary; today: string; sel: string; pick: (k: string) => void }) {
  const ref = useRef<HTMLDivElement>(null), weeks = 53, start = addDays(monday(today), -7 * (weeks - 1));
  useEffect(() => { if (ref.current) ref.current.scrollLeft = ref.current.scrollWidth; }, []);
  let lastM = '';
  return <div className="heat" ref={ref}><div className="heat-in" role="grid" aria-label="Focus on each day of the past year">{Array.from({ length: weeks }, (_, w) => {
    const first = addDays(start, w * 7), m = first.slice(0, 7), show = m !== lastM && keyDate(first).getDate() <= 7; if (show) lastM = m;
    return <div className="wk" role="row" key={first}><small>{show ? keyDate(first).toLocaleDateString([], { month: 'short' }) : ''}</small>{Array.from({ length: 7 }, (_, i) => { const k = addDays(first, i); if (k > today) return <i key={k} />; const d = sum.byDay.get(k), l = levelOf(d); return <button role="gridcell" key={k} className={`c l${l}${k === today ? ' now' : ''}`} aria-selected={sel === k} tabIndex={sel === k ? 0 : -1} aria-label={`${fmtDay(k)}, ${LEVELS[l]}${d?.total ? `, ${fmtDur(d.total)}` : ''}`} onClick={() => pick(k)} onKeyDown={(e) => { const n = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key]; if (n) { e.preventDefault(); const q = addDays(k, n); if (q <= today && q >= start) { pick(q); requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus()); } } }} />; })}</div>;
  })}</div></div>;
}
export const condition = (h: number) => (h >= 0.95 ? 'Thriving' : h >= 0.75 ? 'Healthy' : h >= 0.5 ? 'Worn' : h >= 0.2 ? 'Badly damaged' : h > 0 ? 'Barely standing' : 'Destroyed');

export function Insights({ sum, sessions, visit }: { sum: Summary; sessions: Session[]; visit: (d: DayState) => void }) {
  const today = sum.today.day, [p, setP] = useState<Period>('week'), [sel, pick] = useState(today), d = sum.byDay.get(sel), B = useMemo(() => bars(p, sum, today), [p, sum, today]);
  const total = B.bars.reduce((a, b) => a + b.lecture + b.practice, 0), active = B.bars.flatMap((b) => b.days).filter((k) => sum.byDay.get(k)?.total).length, diff = total - B.prev;
  const hours = useMemo(() => { const h = Array(24).fill(0); for (const s of sessions) { const span = s.end - s.start; if (span <= 0) continue; const k = s.seconds / span; for (let a = s.start; a < s.end;) { const q = new Date(a), nx = Math.min(s.end, new Date(q.getFullYear(), q.getMonth(), q.getDate(), q.getHours() + 1).getTime()); if (nx <= a) break; h[q.getHours()] += (nx - a) * k; a = nx; } } return h as number[]; }, [sessions]);
  const peak = Math.max(...hours), best = hours.indexOf(peak), hr = (h: number) => new Date(2026, 0, 1, h % 24).toLocaleTimeString([], { hour: 'numeric' });
  const stats: [string, string][] = [['Current streak', `${sum.streak} ${sum.streak === 1 ? 'day' : 'days'}`], ['Longest streak', `${sum.longest} ${sum.longest === 1 ? 'day' : 'days'}`], ['Successful days', String(sum.successes)], ['Total focus', fmtDur(sum.seconds)], ['Average completion', `${Math.round(sum.rate * 100)}%`]];
  return <section className="page"><h1>Insights</h1>
    <dl className="stats">{stats.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
    <h2>The past year</h2><Heat sum={sum} today={today} sel={sel} pick={pick} />
    <div className="legend scale"><span>Less</span>{[0, 1, 2, 3, 4].map((l) => <i key={l} className={`c l${l}`} title={LEVELS[l]} />)}<span>Target completed</span></div>
    <div className="dayinfo" aria-live="polite"><h3>{sel === today ? 'Today' : fmtDay(sel)}</h3>
      {d ? <><dl><div><dt className="k lecture">Lecture</dt><dd>{fmtDur(d.lecture)} <small>of {fmtDur(d.targets.lecture)}</small></dd></div><div><dt className="k practice">Practice</dt><dd>{fmtDur(d.practice)} <small>of {fmtDur(d.targets.practice)}</small></dd></div><div><dt>Total</dt><dd>{fmtDur(d.total)}</dd></div><div><dt>Target completed</dt><dd>{(d.completion * 100).toFixed(d.completion < 1 && (d.completion * 1000) % 10 >= 1 ? 1 : 0)}%</dd></div><div><dt>Forest</dt><dd>{condition(d.health)}, {Math.round(d.health * 100)}%</dd></div><div><dt>Streak</dt><dd>{d.status === 'success' ? `Day ${d.streak}` : d.status === 'today' ? (d.streak ? `${d.streak}, still open today` : 'Open') : d.status === 'grace' ? 'First day, no damage' : `Missed, day ${d.missedRun} in a row`}</dd></div></dl><button className="ghost" onClick={() => visit(d)}><Icon n="eye" />See this day's forest</button></> : <p className="soft">Your forest had not been planted yet.</p>}</div>
    <div className="head"><h2>{B.title}</h2><Seg label="Period" value={p} set={setP} options={[['week', 'Week'], ['month', 'Month'], ['year', 'Year']]} /></div>
    <p className="lead">{total ? <>{fmtDur(total)} of focus over {active} {active === 1 ? 'day' : 'days'}{B.prev ? `, ${fmtDur(Math.abs(diff))} ${diff >= 0 ? 'more' : 'less'} than the whole ${p} before` : ''}.</> : `No focus recorded this ${p} yet.`}</p>
    <Chart key={p} list={B.bars} unit={p === 'year' ? 'month' : 'day'} />
    <h2>When you focus</h2>
    {peak ? <><p className="lead">Most of your focus falls between {hr(best)} and {hr(best + 1)}.</p><svg className="hours" viewBox="-2 0 244 66" role="img" aria-label={`Focus by hour of day, strongest at ${hr(best)}`}>{hours.map((v, h) => <g key={h}><title>{`${hr(h)}: ${fmtDur(v)}`}</title><rect x={h * 10 + 1} width={8} y={50 - (v / peak) * 48} height={Math.max(v ? 1.5 : 0, (v / peak) * 48)} rx={1.6} className={h === best ? 'lecture' : 'lecture faint'} /><rect x={h * 10} y={0} width={10} height={54} fill="transparent" /></g>)}<line x1={0} x2={240} y1={50.5} y2={50.5} className="grid" />{[0, 6, 12, 18].map((h) => <text key={h} x={h * 10 + 1} y={62}>{hr(h)}</text>)}</svg></> : <p className="soft">After your first session you will see which hours suit you best.</p>}
  </section>;
}
