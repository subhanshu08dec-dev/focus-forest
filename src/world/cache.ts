declare const __MODELS__: string;
/** Finished models are stored on the device, keyed by the version of the model code. */
export interface Raw { v: Float32Array; i: Uint32Array }
export const kept = new Map<string, Raw>();
let db: IDBDatabase | null = null;
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('focus-forest-models', 1); r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** Loads stored models. Gives up quickly, because they can always be made again. */
export const ready: Promise<void> = Promise.race([
  (async () => {
    try {
      db = await open(); await new Promise<void>((ok) => { const t = db!.transaction('m', 'readwrite'), s = t.objectStore('m'), v = s.get('version'); v.onsuccess = () => { if (v.result !== __MODELS__) { s.clear(); s.put(__MODELS__, 'version'); return; } const c = s.openCursor(); c.onsuccess = () => { const q = c.result; if (!q) return; if (q.key !== 'version' && q.value?.v && q.value?.i) kept.set(String(q.key), q.value); q.continue(); }; }; t.oncomplete = () => ok(); t.onerror = t.onabort = () => ok(); });
    } catch { /* storage is off */ }
  })(), new Promise<void>((ok) => setTimeout(ok, 700))]);
export function keep(k: string, r: Raw) { if (db) try { db.transaction('m', 'readwrite').objectStore('m').put(r, k); } catch { /* full or closed */ } }
