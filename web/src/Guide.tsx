// “Guide the agent”: the person writes what to do, the agent says what it understood, and only a yes makes it happen.
import { useState } from 'react';
import type { ItemDetail, Job, Plan } from '../../shared/types.ts';
import { inr, post, title, useApp } from './api.ts';
import { Box } from './ui.tsx';

const ASK: Record<Job, string> = { bills: 'Ask Stores first if the count is right', payments: 'Ask Sales first if we agreed to this', statements: 'Ask Purchase first if this order is still open', orders: 'Ask Planning first if we need the full quantity' };

export function Guide({ item, close }: { item: ItemDetail; close: () => void }) {
  const { state, me, run } = useApp();
  const [note, setNote] = useState(''), [plan, setPlan] = useState<Plan | null>(null), [busy, setBusy] = useState(false);
  const { engine, hasKey } = state.ai, offer = engine === 'qwen' ? 'Let Qwen read it, free' : hasKey ? 'Let Claude read it, about $0.02' : '';
  const read = async (live: boolean) => { setBusy(true); await run(async () => setPlan(await post<Plan>('guide', { id: item.id, user: me.id, note, live }))); setBusy(false); };
  const decide = async (yes: boolean) => {
    setBusy(true);
    const ok = await run(() => post('guide/decide', { id: item.id, user: me.id, yes }), yes ? (plan!.then ? `Sent to ${plan!.then}` : 'Approved. The agent is doing it.') : 'Rejected. Nothing was done.');
    setBusy(false);
    if (ok) { if (yes) close(); else setPlan(null); }
  };
  const now = plan?.actions.filter((a) => a.when === 'now') ?? [], later = plan?.actions.filter((a) => a.when === 'after_reply') ?? [];
  const steps = (l: Plan['actions']) => <ul className="pl">{l.map((a, i) => <li key={i}><div className="h"><b>{a.title}</b>{a.amount > 0 && <span className="n">{inr(a.amount)}</span>}</div>{a.changed && a.changed !== 'New' && <small className="am">{a.changed}</small>}{a.body && <details><summary>Read the message to {a.to || item.party}</summary><div className="mail"><b>{a.subject}</b><p>{a.body}</p></div></details>}</li>)}</ul>;
  return (
    <Box close={close} busy={busy} keep={!!note && (!plan || !!plan.question)}>
      {!plan || plan.question ? <>
        <h1>Guide the agent on {title(item)}</h1>
        {plan?.question ? <div className="nt am"><b>The agent asks:</b> {plan.question}</div> : <p className="so">Say in your own words what it should do. It first shows you what it understood.</p>}
        <label className="fl">Your instruction<textarea autoFocus rows={4} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: ask Quality first, and tell the supplier we need the credit note by 5 January." /></label>
        {!note && <div className="ti">{[ASK[item.job], 'Keep it on hold until Monday', ...(me.limit === null ? [] : ['Send it to the CFO']), 'Do not send the message'].map((t) => <button key={t} className="b" onClick={() => setNote(t)}>{t}</button>)}</div>}
        <div className="ac"><button className="b p" disabled={busy || note.trim().length < 3} onClick={() => read(engine !== 'saved')}>{busy ? 'Reading' : 'Show me what you understood'}</button>{plan?.question && offer && <button className="b" disabled={busy} onClick={() => read(true)}>{offer}</button>}<button className="b" disabled={busy} onClick={close}>Cancel</button></div>
      </> : <>
        <h1>This is what I understood</h1>
        <p className="so">You said: “{plan.note}”</p>
        <p className="why" style={{ margin: '10px 0 16px' }}>{plan.understood}</p>
        <h2>{plan.then ? `What I will ask ${plan.then} to approve` : 'What I will do now'}</h2>
        {plan.then ? steps([...now, ...later].filter((a) => a.kind !== 'cfo_approval')) : steps(now)}
        {!plan.then && later.length > 0 && <><h2>What waits until you say so</h2>{steps(later)}</>}
        {plan.dropped.length > 0 && <><h2>What I will not do</h2><ul className="pl no">{plan.dropped.map((t) => <li key={t}>{t}</li>)}</ul></>}
        <div className="ac"><button className="b p" disabled={busy} onClick={() => decide(true)}>Approve</button><button className="b" disabled={busy} onClick={() => decide(false)}>Reject</button>{plan.by === 'words' && offer && <button className="b t" disabled={busy} onClick={() => read(true)}>Not right? {offer}</button>}</div>
      </>}
    </Box>
  );
}
