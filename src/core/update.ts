import { useSyncExternalStore } from 'react';
/** Finds newer releases on GitHub. The Android shell downloads the APK and hands it to the system installer. */
export const REPO = 'subhanshu08dec-dev/focus-forest';
export interface Release { code: number; name: string; url: string }
export interface Update { state: 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'installing' | 'hidden' | 'failed'; release?: Release; pct?: number; why?: string }
let cur: Update = { state: 'idle' }; const subs = new Set<() => void>(); const put = (u: Update) => { cur = u; subs.forEach((f) => f()); };
export const useUpdate = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => cur);
/** Releases are tagged v1.1.N, where N is the app's version code. */
export function parse(j: { tag_name?: string; assets?: { name: string; browser_download_url: string }[] }): Release | null {
  const code = Number(/^v\d+\.\d+\.(\d+)$/.exec(j.tag_name ?? '')?.[1]), a = j.assets?.find((x) => x.name.endsWith('.apk')); return code && a ? { code, name: j.tag_name!.slice(1), url: a.browser_download_url } : null;
}
export const installed = () => { const [code, name] = (window.Shell?.version?.() ?? '0|').split('|'); return { code: Number(code), name }; };
export async function check(quiet = false) {
  if (!window.Shell?.version || ['checking', 'downloading', 'installing'].includes(cur.state)) return; if (!quiet) put({ state: 'checking' });
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { cache: 'no-store' }); if (r.status === 404) return quiet ? undefined : put({ state: 'hidden' }); if (!r.ok) throw new Error(r.status === 403 ? 'GitHub is busy. Try again in an hour.' : `GitHub answered ${r.status}.`);
    const rel = parse(await r.json()); if (!rel) throw new Error('The newest release has no app file.'); if (rel.code > installed().code) put({ state: 'available', release: rel }); else if (!quiet) put({ state: 'latest' });
  } catch (e) { if (!quiet) put({ state: 'failed', why: e instanceof TypeError ? 'No internet connection.' : (e as Error).message }); }
}
export function install() { const r = cur.release; if (!r) return; if (!window.Shell!.canInstall()) { put({ state: 'available', release: r, why: 'Allow Focus Forest to install updates, then come back and tap again.' }); window.Shell!.allowInstall(); return; } put({ state: 'downloading', release: r, pct: 0 }); window.Shell!.update(r.url); }
if (typeof window !== 'undefined') window.__update = (what, detail) => { const release = cur.release; if (what === 'pct') put({ state: 'downloading', release, pct: Number(detail) }); else if (what === 'ready') put({ state: 'installing', release }); else put({ state: 'available', release, why: detail || 'The update was not installed.' }); };
