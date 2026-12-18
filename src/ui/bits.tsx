import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Category } from '../core/engine';

const I: Record<string, React.ReactNode> = {
  home: <><path d="M12 3.2 6.6 10h2.3L5 15.4h14L15.1 10h2.3z" /><path d="M12 15.4V21" /></>,
  focus: <><circle cx="12" cy="12" r="8.6" /><circle cx="12" cy="12" r="4.9" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /></>,
  forest: <><path d="M8 4 4.4 9.4h1.7L3.4 14h9.2L9.9 9.4h1.7z" /><path d="M8 14v6" /><path d="M16.6 9.2c2.5 0 4.1 1.8 4.1 3.9s-1.7 3.7-4.1 3.7c-1 0-1.9-.3-2.6-.8" /><path d="M16.6 13v7" /></>,
  insights: <><path d="M4.5 20v-5M9.5 20V9.5M14.5 20v-7.5M19.5 20V4.5" /></>,
  friends: <><circle cx="8.8" cy="8.4" r="3.3" /><path d="M2.8 19.4c.3-3.6 2.7-5.6 6-5.6s5.7 2 6 5.6" /><path d="M15.6 5.5a3.2 3.2 0 0 1 0 5.9M17.6 14.3c2.2.6 3.4 2.3 3.6 5.1" /></>,
  todo: <><path d="m3.8 6.6 1.7 1.7 3-3.3M3.8 16.6l1.7 1.7 3-3.3M12.5 7h8M12.5 17h8" /></>,
  settings: <><path d="M4 7.5h9M18.5 7.5H20M4 16.5h1.5M11 16.5h9" /><circle cx="15.7" cy="7.5" r="2.6" /><circle cx="8.2" cy="16.5" r="2.6" /></>,
  back: <path d="m14.5 5-7 7 7 7" />, close: <path d="m6 6 12 12M18 6 6 18" />, plus: <path d="M12 5v14M5 12h14" />,
  play: <path d="M8 5.2v13.6L19 12z" fill="currentColor" />, pause: <path d="M8.5 5.5v13M15.5 5.5v13" strokeWidth="3" />, stop: <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor" />,
  edit: <path d="M4.5 19.5 5.4 15 15.8 4.6l3.6 3.6L9 18.6zM13.5 7l3.6 3.6" />, trash: <path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7" />, check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  flame: <path d="M12 3c.6 3.3 4.9 5.3 4.9 10.2A4.9 4.9 0 0 1 12 18.2a4.9 4.9 0 0 1-4.9-5c0-2.2 1-3.6 2.1-4.7.2 1.5.8 2.3 1.6 2.7C10.6 8.5 10.7 5.6 12 3zM8 21h8" />,
  minus: <path d="M5 12h14" />, centre: <><circle cx="12" cy="12" r="3" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /></>, path: <path d="M6 20c8-2 2-7 6-9s7-3 6-7M6 20a1.5 1.5 0 1 0 0-.1M18 4a1.5 1.5 0 1 0 0-.1" />, lock: <><rect x="6" y="11" width="12" height="8.5" rx="2" /><path d="M8.5 11V8.5a3.5 3.5 0 0 1 7 0V11" /></>,
  eye: <><path d="M2.8 12S6 6 12 6s9.2 6 9.2 6-3.2 6-9.2 6-9.2-6-9.2-6z" /><circle cx="12" cy="12" r="2.6" /></>,
};
export const Icon = ({ n, s = 22 }: { n: string; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>;

export function Switch({ on, set, label, hint }: { on: boolean; set: (v: boolean) => void; label: string; hint?: string }) {
  return <button type="button" role="switch" aria-checked={on} className="row switch" onClick={() => set(!on)}><span><b>{label}</b>{hint && <small>{hint}</small>}</span><i className={on ? 'tog on' : 'tog'} /></button>;
}
export function Seg<T extends string>({ value, set, options, label }: { value: T; set: (v: T) => void; options: [T, string][]; label: string }) {
  const i = options.findIndex((o) => o[0] === value);
  return <div className="seg" role="radiogroup" aria-label={label} style={{ '--n': options.length, '--i': Math.max(i, 0) } as React.CSSProperties}>{i >= 0 && <i />}{options.map(([v, t]) => <button type="button" role="radio" aria-checked={v === value} key={v} onClick={() => set(v)}>{t}</button>)}</div>;
}
/** Bottom sheet on phones, centred dialog on larger screens. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null; ref.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) { const f = ref.current.querySelectorAll<HTMLElement>('button,input,select,textarea,[href]'); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (e.shiftKey && (document.activeElement === a || document.activeElement === ref.current)) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
    };
    addEventListener('keydown', key); dialogs.push(onClose);
    return () => { removeEventListener('keydown', key); const i = dialogs.indexOf(onClose); if (i >= 0) dialogs.splice(i, 1); before?.focus?.(); };
  }, []); // eslint-disable-line
  return createPortal(<div className="veil" onClick={(e) => e.target === e.currentTarget && onClose()}><div className="dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}><h2>{title}</h2>{children}</div></div>, document.querySelector('.app') ?? document.body);
}
export const dialogs: (() => void)[] = [];

/** Today's line: one stem, split between the two targets in proportion. */
export function Stem({ lecture, practice, tl, tp }: { lecture: number; practice: number; tl: number; tp: number }) {
  const seg = (c: Category, v: number, t: number) => t > 0 && <div className={`stem-seg ${c}`} style={{ flexGrow: t }}><i style={{ transform: `scaleX(${Math.min(1, v / t)})` }} /></div>;
  return <div className="stem" aria-hidden="true">{seg('lecture', lecture, tl)}{seg('practice', practice, tp)}</div>;
}
let pushToast: (t: string) => void = () => {};
export const toast = (t: string) => pushToast(t);
export function Toasts() {
  const [t, set] = useState<{ t: string; k: number } | null>(null);
  useEffect(() => { let h = 0; pushToast = (x) => { clearTimeout(h); set({ t: x, k: Date.now() }); h = window.setTimeout(() => set(null), 3600); }; return () => clearTimeout(h); }, []);
  return <div className="toasts" role="status" aria-live="polite">{t && <p key={t.k}>{t.t}</p>}</div>;
}
