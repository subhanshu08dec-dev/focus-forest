/** Bridge to the Android shell. In a browser the same calls fall back to what the web allows. */
interface Shell { alarm(id: string, at: number, title: string, text: string): void; cancel(id: string): void; timer(json: string): void; takeActions?(): string; canFloat?(): boolean; askFloat?(): void; idle(): void; canNotify(): boolean; askNotify(): void; save(name: string, text: string): void; buzz(ms: number): void; version?(): string; canInstall(): boolean; allowInstall(): void; update(url: string): void; bars?(dark: boolean): void }
declare global { interface Window { Shell?: Shell; __back?: () => boolean; __timer?: () => void; __update?: (what: string, detail: string) => void } }
const sh = () => window.Shell;
export const isApp = () => !!window.Shell;
const timers = new Map<string, number>();
export const notifyAllowed = () => (sh() ? sh()!.canNotify() : typeof Notification !== 'undefined' && Notification.permission === 'granted');
export const canAsk = () => !!sh() || (typeof Notification !== 'undefined' && Notification.permission !== 'denied');
export async function askNotify() { if (sh()) sh()!.askNotify(); else if (typeof Notification !== 'undefined') try { await Notification.requestPermission(); } catch { /* blocked here */ } }
export function cancel(id: string) { if (sh()) sh()!.cancel(id); else { clearTimeout(timers.get(id)); timers.delete(id); } }
export function alarm(id: string, at: number, title: string, text: string) {
  if (sh()) return sh()!.alarm(id, at, title, text);
  cancel(id); const ms = at - Date.now(); if (ms <= 0 || ms > 864e5) return;
  timers.set(id, window.setTimeout(() => { if (notifyAllowed()) try { new Notification(title, { body: text, tag: id }); } catch { /* not supported */ } }, ms));
}
/** What the floating timer and the notification need to know. Times are in milliseconds. */
export interface Floating { id: string; title: string; cat: string; running: boolean; elapsed: number; at: number; base: number; target: number; floating: boolean }
export const showTimer = (f: Floating) => sh()?.timer(JSON.stringify(f));
export const hasFloat = () => !!sh()?.canFloat; export const canFloat = () => !!sh()?.canFloat?.(); export const askFloat = () => sh()?.askFloat?.();
export function takeActions(): { id: string; act: 'pause' | 'resume'; at: number }[] { try { const a = JSON.parse(sh()?.takeActions?.() ?? '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
export const idle = () => sh()?.idle();
export const buzz = (ms = 12) => { if (sh()) sh()!.buzz(ms); else navigator.vibrate?.(ms); };
export function save(name: string, text: string) {
  if (sh()) return sh()!.save(name, text);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
