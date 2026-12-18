/** A small Supabase client: accounts, sync and friends over its REST API. Works offline-first: records queue locally. */
import { Auth, freshAccountState, getState, mergeTodos, State, summaryOf, Todo, update } from './store';
import { addSessions, Session, TargetEntry } from './engine';
import { dayKey } from './time';

declare const __SUPABASE_URL__: string; declare const __SUPABASE_KEY__: string;
const BUILT = { url: __SUPABASE_URL__, key: __SUPABASE_KEY__ };
export const builtIn = !!(BUILT.url && BUILT.key);
export const cloudConfig = () => (builtIn ? BUILT : getState().cloud);
export const cleanUrl = (u: string) => { const x = new URL(/^https?:/.test(u.trim()) ? u.trim() : `https://${u.trim()}`); if (x.protocol !== 'https:' && x.hostname !== 'localhost') throw new Error('url'); return x.origin; };

export class CloudError extends Error { constructor(m: string, public code = '') { super(m); } }
const friendly = (status: number, b: { msg?: string; message?: string; error_description?: string; error_code?: string; code?: string }): string => {
  const c = b.error_code ?? b.code ?? '', m = b.msg ?? b.message ?? b.error_description ?? '';
  if (c === 'invalid_credentials') return 'That email and password do not match an account.';
  if (c === 'email_not_confirmed') return 'Confirm your email first. Check your inbox for the link, then sign in.';
  if (c === 'user_already_exists' || c === 'email_exists') return 'An account with this email already exists. Sign in instead.';
  if (c === 'weak_password') return 'Choose a longer password.';
  if (c.startsWith('over_') || status === 429) return 'Too many attempts. Wait a minute and try again.';
  if (c === '23505') return 'That username is taken.'; if (c === '23514') return 'Use 3 to 20 letters, numbers or underscores.';
  if (c === 'PGRST202' || c === 'PGRST205' || c === '42P01') return 'The database is not set up yet. Run supabase/schema.sql in your project.';
  return m || `The server answered with an error (${status}).`;
};
async function http(path: string, o: { method?: string; body?: unknown; token?: string; prefer?: string } = {}) {
  const c = cloudConfig(); if (!c) throw new CloudError('Cloud is not set up.', 'no_cloud');
  let r: Response;
  try { r = await fetch(c.url + path, { method: o.method ?? (o.body === undefined ? 'GET' : 'POST'), headers: { apikey: c.key, ...(o.token || !c.key.startsWith('sb_') ? { Authorization: `Bearer ${o.token ?? c.key}` } : {}), 'Content-Type': 'application/json', ...(o.prefer ? { Prefer: o.prefer } : {}) }, body: o.body === undefined ? undefined : JSON.stringify(o.body) }); }
  catch { throw new CloudError('No connection. Your focus time is safe on this phone and will sync later.', 'offline'); }
  const text = await r.text(); let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!r.ok) throw new CloudError(friendly(r.status, j ?? {}), r.status === 401 ? 'auth' : j?.code ?? '');
  return j;
}
interface TokenReply { access_token: string; refresh_token: string; expires_in: number; user: { id: string; email: string } }
let renewing: Promise<string> | null = null;
async function token(): Promise<string> {
  const a = getState().auth; if (!a) throw new CloudError('Sign in first.', 'auth');
  if (a.expires - Date.now() > 60e3) return a.access;
  return (renewing ??= (async () => {
    try {
      const t: TokenReply = await http('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: a.refresh } });
      update((s) => (s.auth ? { ...s, auth: { ...s.auth, access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000 } } : s)); return t.access_token;
    } catch (e) { if (e instanceof CloudError && e.code !== 'offline') { update((s) => ({ ...s, auth: null })); throw new CloudError('Your sign-in has expired. Sign in again.', 'auth'); } throw e; }
    finally { renewing = null; }
  })());
}
const api = async (path: string, o: { method?: string; body?: unknown; prefer?: string } = {}) => http(`/rest/v1/${path}`, { ...o, token: await token() });

async function enter(t: TokenReply) {
  const s = getState();
  if (s.owner && s.owner !== t.user.id && s.unsent.length) throw new CloudError('This phone still holds unsynced focus time from another account. Sign in to that account first so nothing is lost.', 'owner');
  const p = (await http('/rest/v1/profiles?select=*', { token: t.access_token }))?.[0]; if (!p) throw new CloudError('The database is not set up yet. Run supabase/schema.sql in your project.');
  const auth: Auth = { uid: t.user.id, email: t.user.email, access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000, username: p.username, code: p.invite_code, visibility: p.visibility, shareProgress: p.share_progress };
  update((x) => {
    const other = x.owner && x.owner !== auth.uid, base = other ? freshAccountState(x) : x;
    return { ...base, auth, owner: auth.uid, unsent: x.owner === auth.uid ? base.unsent : base.sessions.map((q) => q.id), cursor: x.owner === auth.uid ? base.cursor : 0, todosPushed: x.owner === auth.uid ? base.todosPushed : 0 };
  });
  await sync();
}
export const signIn = async (email: string, password: string) => enter(await http('/auth/v1/token?grant_type=password', { body: { email: email.trim(), password } }));
export async function signUp(email: string, password: string, username: string): Promise<'in' | 'confirm'> {
  const r = await http('/auth/v1/signup', { body: { email: email.trim(), password, data: { username } } });
  if (r?.access_token) { await enter(r); return 'in'; } return 'confirm';
}
export async function signOut() { try { await http('/auth/v1/logout', { method: 'POST', token: getState().auth?.access }); } catch { /* sign out locally regardless */ } update((s) => ({ ...s, auth: null })); }
export async function deleteAccount() { await api('rpc/delete_account', { body: {} }); update((s) => ({ ...s, auth: null, owner: null, cursor: 0, todosPushed: 0, unsent: s.sessions.map((x) => x.id) })); }
export async function saveProfile(p: { username?: string; visibility?: 'private' | 'friends'; share_progress?: boolean }) {
  const a = getState().auth!; const r = (await api(`profiles?id=eq.${a.uid}`, { method: 'PATCH', body: p, prefer: 'return=representation' }))?.[0];
  if (r) update((s) => (s.auth ? { ...s, auth: { ...s.auth, username: r.username, visibility: r.visibility, shareProgress: r.share_progress } } : s));
}

let syncing: Promise<void> | null = null;
export const sync = () => (syncing ??= run().finally(() => { syncing = null; }));
async function run() {
  if (!getState().auth) return; const me = getState().auth!.uid;
  // 1. sessions up: ids are fixed, so a retry after a lost answer cannot create a second copy
  for (;;) {
    const s = getState(), ids = s.unsent.slice(0, 300); if (!ids.length) break; const set = new Set(ids), rows = s.sessions.filter((x) => set.has(x.id));
    if (rows.length) await api('sessions?on_conflict=user_id,id', { body: rows.map((x) => ({ id: x.id, run: x.run, cat: x.cat, day: x.day, start_ms: x.start, end_ms: x.end, seconds: x.seconds })), prefer: 'resolution=ignore-duplicates,return=minimal' });
    update((q) => ({ ...q, unsent: q.unsent.filter((i) => !set.has(i)) }));
  }
  // 2. sessions down
  for (;;) {
    const cur = getState().cursor, rows: { id: string; run: string; cat: Session['cat']; day: string; start_ms: number; end_ms: number; seconds: number; seq: number }[] = await api(`sessions?select=*&seq=gt.${cur}&order=seq&limit=500`); if (!rows.length) break;
    update((s) => ({ ...s, cursor: rows[rows.length - 1].seq, sessions: addSessions(s.sessions, rows.map((r) => ({ id: r.id, run: r.run, cat: r.cat, day: r.day, start: r.start_ms, end: r.end_ms, seconds: r.seconds }))) })); if (rows.length < 500) break;
  }
  // 3. to-dos: the newest edit wins
  const remote: (Todo & { user_id?: string })[] = await api('todos?select=id,text,daily,done,created,updated,deleted&limit=1000'), rm = new Map(remote.map((t) => [t.id, t]));
  update((s) => ({ ...s, todos: mergeTodos(s.todos, remote) }));
  const up = getState().todos.filter((t) => { const r = rm.get(t.id); return !r || t.updated > r.updated; });
  if (up.length) await api('todos?on_conflict=user_id,id', { body: up.map((t) => ({ id: t.id, text: t.text, daily: t.daily, done: t.done, created: t.created, updated: t.updated, deleted: !!t.deleted })), prefer: 'resolution=merge-duplicates,return=minimal' });
  // 4. settings, newest wins; the earliest first day and the account's own forest seed are kept
  const r = (await api('settings?select=*'))?.[0] as { targets: TargetEntry[]; prefs: State['prefs']; first_day: string; seed: number; updated: number } | undefined;
  if (r) update((s) => ({ ...s, seed: r.seed, firstDay: r.first_day < s.firstDay ? r.first_day : s.firstDay, ...(r.updated > s.settingsUpdated ? { targets: r.targets, prefs: { ...s.prefs, ...r.prefs }, settingsUpdated: r.updated } : {}) }));
  const s = getState(); if (s.auth?.uid !== me) return;
  if (!r || s.settingsUpdated > r.updated || s.firstDay < r.first_day) await api('settings?on_conflict=user_id', { body: { targets: s.targets, prefs: s.prefs, first_day: s.firstDay, seed: s.seed, updated: s.settingsUpdated }, prefer: 'resolution=merge-duplicates,return=minimal' });
  // 5. the forest friends may see
  const q = summaryOf(s, dayKey(Date.now())), t = q.today;
  await api('forests?on_conflict=user_id', { body: { seed: s.seed, day: t.day, lecture: t.lectureP, practice: t.practiceP, completion: Math.min(1, t.completion), health: q.health, hours: t.hours, streak: q.streak, longest: q.longest, updated_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates,return=minimal' });
}

export interface Friend { friendship: string; username: string; state: 'accepted' | 'incoming' | 'outgoing'; visible: boolean; shares_progress: boolean; seed: number | null; day: string | null; lecture: number | null; practice: number | null; completion: number | null; health: number | null; hours: number | null; streak: number | null; longest: number | null; updated_at: string | null }
export const friends = (): Promise<Friend[]> => api('rpc/friends_list', { body: {} });
export const addFriend = (handle: string): Promise<'sent' | 'accepted' | 'already' | 'pending' | 'self' | 'not_found' | 'too_many'> => api('rpc/send_friend_request', { body: { handle } });
export const acceptFriend = (id: string) => api('rpc/accept_friend_request', { body: { request: id } });
export const removeFriend = (id: string) => api(`friendships?id=eq.${id}`, { method: 'DELETE' });
