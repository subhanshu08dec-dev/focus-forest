/** Day keys are local calendar days, "YYYY-MM-DD", taken from the device time zone. */
const p2 = (n: number) => String(n).padStart(2, '0');
export const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const keyDate = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (k: string, n: number) => { const d = keyDate(k); d.setDate(d.getDate() + n); return dayKey(d.getTime()); };
export const dayStart = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
export const atTime = (k: string, hhmm: string) => { const [y, m, d] = k.split('-').map(Number), [h, mi] = hhmm.split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };
export const fmtDur = (s: number) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? (m ? `${h}h ${m}m` : `${h}h`) : m ? `${m}m` : s ? `${s}s` : '0m'; };
export const fmtClock = (s: number) => { s = Math.max(0, Math.floor(s)); return { h: Math.floor(s / 3600), m: p2(Math.floor((s % 3600) / 60)), s: p2(s % 60) }; };
export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const fmtDay = (k: string, o: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) => keyDate(k).toLocaleDateString([], o);
