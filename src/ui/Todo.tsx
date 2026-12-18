import React, { useState } from 'react';
import { State, Todo, todoAdd, todoDone, todoEdit } from '../core/store';
import { buzz } from '../core/native';
import { Icon, Seg, toast } from './bits';

function Item({ t, today }: { t: Todo; today: string }) {
  const [edit, setEdit] = useState<string | null>(null), done = todoDone(t, today);
  const save = () => { const x = edit?.trim(); if (x && x !== t.text) todoEdit(t.id, { text: x.slice(0, 300) }); setEdit(null); };
  return <li className={done ? 'done' : ''}>
    <button className="tick" role="checkbox" aria-checked={done} aria-label={t.text} onClick={() => { buzz(); todoEdit(t.id, { done: done ? null : today }); }}><Icon n="check" s={16} /></button>
    {edit === null ? <span className="txt">{t.text}</span> : <input autoFocus value={edit} maxLength={300} aria-label="Edit task" onChange={(e) => setEdit(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEdit(null); }} />}
    <button className="ico" aria-label={`Edit ${t.text}`} onClick={() => setEdit(t.text)}><Icon n="edit" s={19} /></button>
    <button className="ico" aria-label={`Delete ${t.text}`} onClick={() => { todoEdit(t.id, { deleted: true }); toast('Task deleted.'); }}><Icon n="trash" s={19} /></button>
  </li>;
}
export function Todos({ state, today }: { state: State; today: string }) {
  const [text, setText] = useState(''), [kind, setKind] = useState<'once' | 'daily'>('once'), all = state.todos.filter((t) => !t.deleted);
  const daily = all.filter((t) => t.daily), open = all.filter((t) => !t.daily && !t.done), done = all.filter((t) => !t.daily && t.done).reverse();
  const list = (title: string, l: Todo[]) => l.length > 0 && <><h2>{title}</h2><ul className="todos">{l.map((t) => <Item key={t.id} t={t} today={today} />)}</ul></>;
  return <section className="page narrow"><h1>To-do</h1>
    <form className="add" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { todoAdd(text, kind === 'daily'); setText(''); } }}><input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Add a task" aria-label="New task" enterKeyHint="done" /><button className="round" aria-label="Add task" disabled={!text.trim()}><Icon n="plus" /></button></form>
    <Seg label="Repeat" value={kind} set={setKind} options={[['once', 'One time'], ['daily', 'Every day']]} />
    {!all.length && <p className="soft pad">Write down what you want to study today. Tasks set to every day come back each morning.</p>}
    {list('Every day', daily)}{list('To do', open)}{list('Completed', done)}
  </section>;
}
