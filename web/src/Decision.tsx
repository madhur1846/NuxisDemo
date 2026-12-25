// The steps the agent wants to take, and the person's decision on them.
import { useState } from 'react';
import type { Action, ItemDetail } from '../../shared/types.ts';
import { inr, lineHref, post, title, useApp } from './api.ts';
import { linesOf } from './Lines.tsx';
import { Guide } from './Guide.tsx';
import { Icon } from './ui.tsx';

export interface Edit { subject?: string; body?: string; skip?: boolean }

/** The message as it will go out. The person who decides can change it. */
export function Letter({ action: a, edit, mine, set }: { action: Action; edit: Edit; mine: boolean; set: (p: Edit) => void }) {
  return <div className="mail"><p className="so">To {a.to}</p><label className="fl">Subject<input value={edit.subject ?? a.subject} readOnly={!mine} onChange={(e) => set({ subject: e.target.value })} /></label><label className="fl">Message<textarea rows={9} value={edit.body ?? a.body} readOnly={!mine} onChange={(e) => set({ body: e.target.value })} /></label></div>;
}

/** Which lines a step belongs to. */
function For({ item, action }: { item: ItemDetail; action: Action }) {
  const own = linesOf(item, action);
  return <p className="for">For {own.length ? own.map(({ l, i }) => <a key={i} href={lineHref(item.id, i)}>{l.what}</a>) : `all of ${title(item)}`}</p>;
}

/** All steps of an item in one box. When each line has its own step, the steps stay on the pages of the lines, so nobody has to guess what belongs where. */
export function Decision({ item, owner }: { item: ItemDetail; owner?: { id: string; name: string; role: string } }) {
  const { me, run } = useApp();
  const [guiding, setGuiding] = useState(false);
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const [back, setBack] = useState(false), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const open = item.actions.filter((a) => a.status === 'proposed'), done = item.actions.filter((a) => a.status !== 'proposed');
  const mine = owner?.id === me.id;
  const set = (id: number, patch: object) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));
  const go = async (fn: () => Promise<unknown>, text: string) => { setBusy(true); await run(fn, text); setBusy(false); };
  const own = open.filter((a) => linesOf(item, a).length), many = own.length > 4, shown = many ? open.filter((a) => !own.includes(a)) : open, listed = many ? done.filter((a) => !linesOf(item, a).length) : done;
  // A step that waits because a person said so is not approved together with the others.
  const ready = open.some((a) => !a.held) ? open.filter((a) => !a.held) : open, count = ready.filter((a) => !edits[a.id]?.skip).length;
  return (
    <>
      {open.length > 0 && <div className="fx">
        <h2>What the agent wants to do</h2>
        {many && <p className="so">Each line above has its own step. Open a line to read its message and approve it alone, or approve all {ready.length} here.</p>}
        {shown.map((a) => <div className="act" key={a.id}>
          <div className="h"><label className="cb"><input type="checkbox" checked={ready.includes(a) && !edits[a.id]?.skip} disabled={!mine || !ready.includes(a)} onChange={(e) => set(a.id, { skip: !e.target.checked })} /><b>{a.title}</b></label>{a.amount > 0 && <span className="n">{inr(a.amount)}</span>}</div>
          {a.held && <p className="for">Waits. You said: “{a.held}”</p>}
          {item.finding!.lines.length > 1 && <For item={item} action={a} />}
          {a.body && <details><summary>Read the message{a.to ? ` to ${a.to}` : ''}</summary><Letter action={a} edit={edits[a.id] ?? {}} mine={mine} set={(p) => set(a.id, p)} /></details>}
        </div>)}
        {back ? <div style={{ marginTop: 10 }}><label className="fl">What should the agent check again?<textarea autoFocus rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: ask Planning first, the January schedule may change again." /></label><div className="ac"><button className="b p" disabled={busy || note.trim().length < 3} onClick={() => go(() => post('send-back', { id: item.id, user: me.id, note }), 'Sent back to the agent')}>Send back</button><button className="b" onClick={() => setBack(false)}>Cancel</button></div></div>
          : <div className="ac">{mine ? <><button className="b p" disabled={busy || !count} onClick={() => go(() => post('approve', { id: item.id, user: me.id, edits }), 'Approved. The agent has done it.')}>{count === ready.length ? (ready.length > 1 ? `Approve all ${count}` : 'Approve') : `Approve ${count} of ${ready.length}`}</button><button className="b" disabled={busy} onClick={() => setGuiding(true)}><Icon name="talk" />Tell the agent</button><button className="b" disabled={busy} onClick={() => setBack(true)}>Send back</button></> : owner && <small>Only {owner.name}, {owner.role}, can approve this.</small>}</div>}
        {guiding && <Guide item={item} close={() => setGuiding(false)} />}
      </div>}
      {item.status === 'sent_back' && item.note && <div className="nt am">Sent back with this note: “{item.note}”. To let the agent work on it again, press “Check live”.</div>}
      {listed.length > 0 && <div style={{ margin: '18px 0' }}><h2>Done</h2><DoneList actions={listed} /></div>}
    </>
  );
}

export function DoneList({ actions }: { actions: Action[] }) {
  return <div>{actions.map((a) => <div className="act dn" key={a.id}><div className="h"><span><b>{a.title}</b><small style={{ display: 'block' }}>{a.status === 'skipped' ? `Left out by ${a.by}` : `By ${a.by === 'Agent' ? 'the agent' : a.by}, ${new Date(a.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`}</small></span>{a.amount > 0 && <span className="n">{inr(a.amount)}</span>}</div>{a.body && a.status === 'done' && <details><summary>Read the message to {a.to || 'them'}</summary><div className="mail"><b>{a.subject}</b><p>{a.body}</p></div></details>}</div>)}</div>;
}
