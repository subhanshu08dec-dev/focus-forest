import React, { useRef, useState } from 'react';
import { exportData, importData, savePrefs, saveTargets, State, update } from '../core/store';
import { targetsOn } from '../core/engine';
import { dayKey, fmtDur } from '../core/time';
import * as C from '../core/cloud';
import { askFloat, askNotify, canFloat, hasFloat, canAsk, notifyAllowed, save } from '../core/native';
import { check, install, installed, useUpdate } from '../core/update';
import { Account } from './Friends';
import { Seg, Switch, toast } from './bits';

const say = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');
export function TargetEditor({ state }: { state: State }) {
  const t = targetsOn(state.targets, dayKey(Date.now()));
  const step = (k: 'lecture' | 'practice', d: number) => { const n = { ...t, [k]: Math.max(0, Math.min(16 * 3600, t[k] + d * 900)) }; if (n.lecture + n.practice < 900) return toast('Keep at least 15 minutes in one of the targets.'); if (n.lecture + n.practice > 24 * 3600) return toast('A day has only 24 hours.'); saveTargets(n); };
  return <div className="targets">{(['lecture', 'practice'] as const).map((k) => <div key={k}><span className={`k ${k}`}>{k === 'lecture' ? 'Lecture' : 'Practice'}</span><div className="stepper"><button aria-label={`Less ${k}`} onClick={() => step(k, -1)}>−</button><output aria-live="polite">{fmtDur(t[k])}</output><button aria-label={`More ${k}`} onClick={() => step(k, 1)}>+</button></div></div>)}<p className="soft">{fmtDur(t.lecture + t.practice)} a day. Changes apply from today. Past days keep the targets they had.</p></div>;
}
function Updates() {
  const u = useUpdate(), v = installed(), go = u.state === 'available'; if (!v.code) return null;
  const line = { idle: `Installed: ${v.name}`, checking: 'Asking GitHub', latest: `You have the latest version, ${v.name}.`, available: `Version ${u.release?.name} is ready. Your data stays.`, downloading: `Downloading, ${u.pct ?? 0}%`, installing: 'Confirm the update when Android asks.', hidden: 'The app cannot see releases while the GitHub repository is private.', failed: u.why ?? '' }[u.state];
  return <><h2>App updates</h2><p className="soft" aria-live="polite">{line}</p>{go && u.why && <p className="note">{u.why}</p>}<button className={go ? 'cta wide' : 'ghost wide'} disabled={u.state === 'checking' || u.state === 'downloading'} onClick={() => (go || u.state === 'installing' ? install() : check())}>{go ? `Update to ${u.release!.name}` : u.state === 'installing' ? 'Try again' : 'Check for updates'}</button></>;
}
export function Settings({ state }: { state: State }) {
  const p = state.prefs, a = state.auth, [ok, setOk] = useState(notifyAllowed()), [url, setUrl] = useState(state.cloud?.url ?? ''), [key, setKey] = useState(state.cloud?.key ?? ''), [msg, setMsg] = useState(''), [name, setName] = useState(a?.username ?? ''), [del, setDel] = useState(false), [busy, setBusy] = useState(false), file = useRef<HTMLInputElement>(null);
  const ask = async () => { await askNotify(); setTimeout(() => setOk(notifyAllowed()), 600); };
  const prof = async (x: Parameters<typeof C.saveProfile>[0], done: string) => { setBusy(true); try { await C.saveProfile(x); toast(done); } catch (e) { toast(say(e)); } finally { setBusy(false); } };
  const connect = (e: React.FormEvent) => { e.preventDefault(); setMsg(''); try { const u = C.cleanUrl(url), k = key.trim(); if (!k) throw 0; if (/service_role/.test((() => { try { return atob(k.split('.')[1] ?? ''); } catch { return ''; } })()) || k.startsWith('sb_secret_')) return setMsg('That is the secret key. Use the public one, called anon or publishable.'); update((s) => ({ ...s, cloud: { url: u, key: k } })); toast('Project connected. Create an account next.'); } catch { setMsg('Enter the project URL and its public key.'); } };
  return <section className="page narrow"><h1>Settings</h1>
    <Updates />
    <h2>Daily targets</h2><TargetEditor state={state} />
    <h2>Evening invasion</h2>
    <label className="row"><span><b>Starts at</b><small>If today is unfinished by then, the Hollow appears and comes closer until midnight.</small></span><input type="time" value={p.invasionTime} onChange={(e) => e.target.value && savePrefs({ invasionTime: e.target.value })} /></label>
    <h2>Notifications</h2>
    <Switch on={p.notifyEvening} set={(v) => savePrefs({ notifyEvening: v })} label="Evening warning" hint="When the invasion starts and time is still missing" />
    <Switch on={p.notifyTarget} set={(v) => savePrefs({ notifyTarget: v })} label="Session and target reached" hint="When a running session hits its length or fills a target" />
    {!ok && (p.notifyEvening || p.notifyTarget) && <p className="note">{canAsk() ? <>Notifications are not allowed on this device yet. <button className="link" onClick={ask}>Allow them</button></> : 'This browser blocks notifications for the app. Change that in the browser settings.'}</p>}
    {hasFloat() && <><h2>Floating timer</h2><Switch on={p.floating !== false} set={(v) => { savePrefs({ floating: v }); if (v && !canFloat()) askFloat(); }} label="Show outside the app" hint="A small timer at the edge of the screen while a session is open" />{p.floating !== false && !canFloat() && <p className="note">Android needs your permission for this. <button className="link" onClick={askFloat}>Allow display over other apps</button></p>}</>}
    <h2>Motion</h2><Seg label="Motion" value={p.motion} set={(m) => savePrefs({ motion: m })} options={[['auto', 'Follow device'], ['less', 'Keep it still']]} />
    <h2>Account</h2>
    {a ? <>
      <p>Signed in as <b>{a.email}</b>. {state.unsent.length ? `${state.unsent.length} sessions are waiting to sync.` : 'Everything is synced.'}</p>
      <form className="inline" onSubmit={(e) => { e.preventDefault(); prof({ username: name.trim().toLowerCase() }, 'Username saved.'); }}><label className="field">Username<input value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="none" /></label><button className="ghost" disabled={busy || name === a.username}>Save</button></form>
      <h2>Privacy</h2>
      <Switch on={a.visibility === 'friends'} set={(v) => prof({ visibility: v ? 'friends' : 'private' }, v ? 'Accepted friends can see your forest.' : 'Your profile is private.')} label="Friends can see my forest" hint="Off makes your profile private. No one can visit or find you by name." />
      {a.visibility === 'friends' && <Switch on={a.shareProgress} set={(v) => prof({ share_progress: v }, 'Saved.')} label="Share my daily progress" hint="Off hides your percentages and streak. Single sessions are never shared." />}
      <div className="pair"><button className="ghost" disabled={busy} onClick={async () => { setBusy(true); try { await C.sync(); toast('Synced.'); } catch (e) { toast(say(e)); } finally { setBusy(false); } }}>Sync now</button><button className="ghost" onClick={() => C.signOut()}>Sign out</button></div>
      <button className="link warn" onClick={async () => { if (!del) return setDel(true); try { await C.deleteAccount(); toast('Account deleted. Your history stays on this phone.'); } catch (e) { toast(say(e)); } setDel(false); }}>{del ? 'Tap again to delete the account and all cloud data' : 'Delete account'}</button>
    </> : C.cloudConfig() ? <><p className="soft">Optional. An account backs up your history and lets you add friends.</p><Account /></> : <p className="soft">You are using the app without an account. Everything is stored on this phone.</p>}
    {!C.builtIn && !a && <details className="more" open={!state.cloud}><summary>Cloud project</summary><p className="soft">For backup and friends, create a free Supabase project, run supabase/schema.sql from the repository in its SQL editor, and paste the two public values here. Friends must use the same project.</p>
      <form className="form" onSubmit={connect}><label className="field">Project URL<input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://yourproject.supabase.co" autoCapitalize="none" inputMode="url" /></label><label className="field">Public key (anon or publishable)<input value={key} onChange={(e) => setKey(e.target.value)} autoCapitalize="none" /></label>{msg && <p className="note" role="alert">{msg}</p>}<div className="pair"><button className="cta">Connect</button>{state.cloud && <button type="button" className="ghost" onClick={() => { update((s) => ({ ...s, cloud: null })); setUrl(''); setKey(''); }}>Disconnect</button>}</div></form></details>}
    <h2>Your data</h2><p className="soft">A backup file holds your sessions, targets and tasks. Restoring adds what is missing and never removes anything.</p>
    <div className="pair"><button className="ghost" onClick={() => save(`focus-forest-${dayKey(Date.now())}.json`, exportData())}>Save backup</button><button className="ghost" onClick={() => file.current?.click()}>Restore backup</button></div>
    <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { const n = importData(await f.text()); toast(n ? `${n} sessions restored.` : 'Nothing new in that backup.'); } catch { toast('That file is not a Focus Forest backup.'); } }} />
  </section>;
}
