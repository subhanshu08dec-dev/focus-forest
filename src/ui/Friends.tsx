import React, { useCallback, useEffect, useState } from 'react';
import { State } from '../core/store';
import * as C from '../core/cloud';
import { dayKey, fmtDay } from '../core/time';
import { condition } from './Insights';
import { Icon, Seg, toast } from './bits';

const say = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');
export function Account() {
  const [mode, setMode] = useState<'in' | 'up'>('up'), [f, setF] = useState({ email: '', password: '', username: '' }), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg('');
    if (mode === 'up' && !/^[a-z0-9_]{3,20}$/i.test(f.username)) return setMsg('Choose a username with 3 to 20 letters, numbers or underscores.');
    if (mode === 'up' && f.password.length < 8) return setMsg('Use at least 8 characters for the password.');
    setBusy(true);
    try { if (mode === 'in') { await C.signIn(f.email, f.password); toast('Signed in.'); } else if ((await C.signUp(f.email, f.password, f.username)) === 'confirm') { setMode('in'); setMsg('Account created. Open the link in your email to confirm it. The page it opens may look broken, that is fine. Then sign in here.'); } else toast('Account created.'); }
    catch (x) { setMsg(say(x)); } finally { setBusy(false); }
  };
  return <form className="form" onSubmit={go}>
    <Seg label="Account" value={mode} set={(m) => { setMode(m); setMsg(''); }} options={[['up', 'Create account'], ['in', 'Sign in']]} />
    {mode === 'up' && <label className="field">Username<input value={f.username} onChange={set('username')} autoCapitalize="none" autoComplete="username" required /></label>}
    <label className="field">Email<input type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></label>
    <label className="field">Password<input type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} required /></label>
    {msg && <p className="note" role="alert">{msg}</p>}
    <button className="cta wide" disabled={busy}>{busy ? 'One moment' : mode === 'up' ? 'Create account' : 'Sign in'}</button>
  </form>;
}
export function Friends({ state, visit, openSettings }: { state: State; visit: (f: C.Friend) => void; openSettings: () => void }) {
  const a = state.auth, [list, setList] = useState<C.Friend[] | null>(null), [err, setErr] = useState(''), [h, setH] = useState(''), [sure, setSure] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setList(await C.friends()); setErr(''); } catch (e) { setErr(say(e)); } }, []);
  useEffect(() => { if (a?.uid) load(); }, [a?.uid, load]);
  const act = async (f: () => Promise<unknown>, done?: string) => { setBusy(true); try { await f(); if (done) toast(done); await load(); } catch (e) { toast(say(e)); } finally { setBusy(false); setSure(''); } };
  const add = (e: React.FormEvent) => { e.preventDefault(); if (h.trim()) act(async () => { const r = await C.addFriend(h); toast({ sent: 'Request sent.', accepted: 'You are now friends.', already: 'You are already friends.', pending: 'Your request is still waiting.', self: 'That is your own name.', not_found: 'No one found with that username or code.', too_many: 'Too many open requests. Wait for some replies first.' }[r]); if (r === 'sent' || r === 'accepted') setH(''); }); };
  if (!C.cloudConfig()) return <section className="page narrow"><h1>Friends</h1><p className="lead">Friends need a cloud backend, and this copy of the app is not connected to one yet.</p><p>Connect a free Supabase project once, and you and your friends can visit each other's forests. Everything else in the app works without it.</p><button className="cta" onClick={openSettings}>Connect a project</button></section>;
  if (!a) return <section className="page narrow"><h1>Friends</h1><p className="lead">Create an account to visit friends' forests and keep your history backed up. Your focus time on this phone comes with you.</p><Account /></section>;
  const by = (s: C.Friend['state']) => (list ?? []).filter((f) => f.state === s), yes = by('accepted'), inc = by('incoming'), out = by('outgoing'), today = dayKey(Date.now());
  return <section className="page narrow"><h1>Friends</h1>
    <form className="add" onSubmit={add}><input value={h} onChange={(e) => setH(e.target.value)} placeholder="Username or invitation code" aria-label="Username or invitation code" autoCapitalize="none" /><button className="round" aria-label="Send friend request" disabled={!h.trim() || busy}><Icon n="plus" /></button></form>
    <p className="code"><span>Your invitation code</span><button onClick={async () => { try { await navigator.clipboard.writeText(a.code); toast('Code copied.'); } catch { toast(`Your code is ${a.code}`); } }}>{a.code}</button></p>
    {err && <p className="note" role="alert">{err} <button className="link" onClick={load}>Try again</button></p>}
    {!list && !err && <p className="soft pad">Looking for your friends</p>}
    {inc.length > 0 && <><h2>Requests</h2><ul className="people">{inc.map((f) => <li key={f.friendship}><b>{f.username}</b><span className="acts"><button className="cta sm" disabled={busy} onClick={() => act(() => C.acceptFriend(f.friendship), `You and ${f.username} are now friends.`)}>Accept</button><button className="ghost sm" disabled={busy} onClick={() => act(() => C.removeFriend(f.friendship), 'Request declined.')}>Decline</button></span></li>)}</ul></>}
    {list && <h2>Your friends</h2>}
    {list && !yes.length && <p className="soft">No friends here yet. Share your code, or add someone by username.</p>}
    <ul className="people">{yes.map((f) => <li key={f.friendship}><div><b>{f.username}</b><small>{!f.visible ? 'Keeps their forest private' : f.health === null ? 'Has not planted a forest yet' : <>{Math.round(f.hours ?? 0)}h land, {condition(f.health).toLowerCase()}{f.completion !== null && `, ${f.day === today ? `${Math.round(f.completion * 100)}% of today's target` : `last seen ${fmtDay(f.day!, { day: 'numeric', month: 'short' })}`}`}{f.streak ? `, ${f.streak} day streak` : ''}</>}</small></div>
      <span className="acts">{f.visible && f.health !== null && <button className="cta sm" onClick={() => visit(f)}>Visit</button>}<button className="ghost sm" disabled={busy} onClick={() => (sure === f.friendship ? act(() => C.removeFriend(f.friendship), `${f.username} removed.`) : setSure(f.friendship))}>{sure === f.friendship ? 'Tap to confirm' : 'Remove'}</button></span></li>)}</ul>
    {out.length > 0 && <><h2>Waiting for a reply</h2><ul className="people">{out.map((f) => <li key={f.friendship}><b>{f.username}</b><button className="ghost sm" disabled={busy} onClick={() => act(() => C.removeFriend(f.friendship), 'Request withdrawn.')}>Withdraw</button></li>)}</ul></>}
  </section>;
}
