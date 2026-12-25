// “Tell the agent”: the person writes what to do, the agent says what it understood, and only a yes makes it happen.
import { useState } from 'react';
import type { Action, ItemDetail, Job, Plan } from '../../shared/types.ts';
import { inr, post, title, useApp } from './api.ts';
import { Box } from './ui.tsx';

/** Sentences to start from, made for this step. */
function ideas(item: ItemDetail, step: Action | undefined, cfo: boolean) {
  const kinds = step ? [step.kind] : item.actions.filter((a) => a.status === 'proposed').map((a) => a.kind), mail = kinds.some((k) => k === 'claim_money' || k === 'message');
  return [ASK[item.job], step ? 'Wait until Monday' : 'Keep it on hold until Monday', ...(step && ['claim_money', 'message'].includes(step.kind) ? [item.job === 'payments' ? 'Ask them to reply by 5 January' : 'Tell the supplier we need the answer by 5 January'] : []), ...(cfo ? [] : ['Send it to the CFO']), ...(step ? ['Leave this out'] : mail && kinds.length > 1 ? ['Do not send the message'] : [])];
}
const ASK: Record<Job, string> = { bills: 'Ask Stores first if the count is right', payments: 'Ask Sales first if we agreed to this', statements: 'Ask Purchase first if this order is still open', orders: 'Ask Planning first if we need the full quantity' };

/** With “only” the person speaks about one step. Everything else on the item stays as it is. */
export function Guide({ item, only = null, close }: { item: ItemDetail; only?: number | null; close: () => void }) {
  const { state, me, run } = useApp();
  const [note, setNote] = useState(''), [plan, setPlan] = useState<Plan | null>(null), [busy, setBusy] = useState(false);
  const { engine, hasKey } = state.ai, ai = engine === 'qwen' ? 'Qwen' : hasKey ? 'Claude' : '', step = item.actions.find((a) => a.id === only);
  const read = async (live: boolean) => { setBusy(true); await run(async () => setPlan(await post<Plan>('guide', { id: item.id, user: me.id, note, live, only }))); setBusy(false); };
  const decide = async (yes: boolean) => {
    setBusy(true);
    const ok = await run(() => post('guide/decide', { id: item.id, user: me.id, yes }), yes ? (plan!.then ? `Sent to ${plan!.then}` : 'The agent does it like this.') : undefined);
    setBusy(false);
    if (ok) { if (yes) close(); else setPlan(null); }
  };
  const now = plan?.actions.filter((a) => a.when === 'now') ?? [], fixed = plan?.actions.filter((a) => a.when === 'open') ?? [], off = plan?.offline && <p className="nt am">{ai} did not read this. {plan.offline} It was read without AI.</p>, later = plan?.actions.filter((a) => a.when === 'after_reply') ?? [];
  const steps = (l: Plan['actions']) => <ul className="pl">{l.map((a, i) => <li key={i}><div className="h"><b>{a.title}</b>{a.amount > 0 && <span className="n">{inr(a.amount)}</span>}</div>{a.changed && a.changed !== 'New' && <small className="am">{a.changed}</small>}{a.body && <details open={!!a.changed}><summary>Read the message to {a.to || item.party}</summary><div className="mail"><b>{a.subject}</b><p>{a.body}</p></div></details>}</li>)}</ul>;
  return (
    <Box close={close} busy={busy} keep={!!note && (!plan || !!plan.question)}>
      {!plan || plan.question ? <>
        <h1>Tell the agent</h1><p className="so">{step ? `${title(item)}: ${step.title}` : title(item)}</p>
        {plan?.question ? <div className="nt am"><b>The agent answers:</b> {plan.question}</div> : <p className="so">Say in your own words what it should do. It first shows you what it understood. Nothing happens before your yes.</p>}{off}
        <label className="fl">Your instruction<textarea autoFocus rows={4} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Hindi, Hinglish or English" /></label>
        {!note && <div className="ti">{ideas(item, step, me.limit === null).map((t) => <button key={t} className="b" onClick={() => setNote(t)}>{t}</button>)}</div>}
        <div className="ac"><button className="b p" disabled={busy || note.trim().length < 3} onClick={() => read(!!ai)}>{busy ? 'Reading' : ai === 'Claude' ? 'Ask Claude, about $0.02' : ai ? 'Ask Qwen, free' : 'Show me what you understood'}</button>{ai === 'Claude' && <button className="b" disabled={busy || note.trim().length < 3} onClick={() => read(false)}>Read it without AI, free</button>}<button className="b" disabled={busy} onClick={close}>Cancel</button></div>
      </> : <>
        <h1>This is what I understood</h1>
        <p className="so">You said: “{plan.note}”</p>
        <p className="why" style={{ margin: '10px 0 16px' }}>{plan.understood}</p>{off}
        {plan.warn.length > 0 && <div className="nt am">{plan.warn.map((t) => <p key={t}>{t}</p>)}</div>}
        {(plan.then || now.length > 0) && <h2>{plan.then ? `What I will ask ${plan.then} to approve` : 'What I will do now'}</h2>}
        {plan.then ? steps([...now, ...later].filter((a) => a.kind !== 'cfo_approval')) : steps(now)}
        {!plan.then && later.length > 0 && <><h2>What waits until you say so</h2>{steps(later)}</>}
        {plan.dropped.length > 0 && <><h2>What I will not do</h2><ul className="pl no">{plan.dropped.map((t) => <li key={t}>{t}</li>)}</ul></>}
        {fixed.length > 0 && <><h2>Corrected to fit, still needs its own approval</h2>{steps(fixed)}</>}
        <div className="ac stk"><button className="b p" disabled={busy} onClick={() => decide(true)}>{plan.then ? `Send to ${plan.then}` : 'Yes, do it like this'}</button><button className="b" disabled={busy} onClick={() => { void decide(false); }}>Write it differently</button><button className="b" disabled={busy} onClick={async () => { await run(() => post('guide/decide', { id: item.id, user: me.id, yes: false })); close(); }}>Keep the old plan</button></div>
      </>}
    </Box>
  );
}
