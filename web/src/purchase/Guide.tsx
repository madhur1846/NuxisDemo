// “Tell the agent”: on every scene, every step and every order line a person can write what should be different.
// The agent shows what it understood and what would change. Nothing happens before the yes.
import { useState } from 'react';
import type { GuideAnswer, NewOrder, PState, Work } from '../../../shared/purchase.ts';
import { inr, post, useApp } from '../api.ts';
import { Box, Icon } from '../ui.tsx';
import { HOW, d1, nameOf, num, unitOf, useP } from './kit.tsx';
import { Days } from './Story.tsx';

export type Spot = 'stock' | 'ask' | 'ways' | 'check' | 'decide' | 'goods' | 'orders';
const first = (p: PState, supplier: string) => p.suppliers.find((s) => s.name === supplier)?.contact.split(' ')[0] ?? supplier;
/** About half, as a round number a person would write. */
const half = (qty: number, pack: number) => { const u = Math.max(pack, qty >= 2000 ? 500 : qty >= 400 ? 100 : pack); return Math.max(pack, Math.ceil(Math.round(qty / 2 / u) * u / pack) * pack); };
const HEAD: Record<Spot, string> = { stock: 'Is a number wrong?', ask: 'Did you hear something else?', ways: 'Do you have a better plan?', check: 'Do you have a better plan?', decide: 'Do you have a better plan?', goods: 'Do you know something new?', orders: 'Do you want to change something?' };

/** Sentences to start from, made from this very case. */
/** Half of it, or a little more where the supplier does not sell half. */
const sized = (p: PState, w: Work, total: number, moq: number, pack: number, supplier: string) => { const less = half(total, pack), more = Math.ceil((total * 1.2) / pack) * pack; return less >= moq ? `Buy only ${num(less)} ${unitOf(p, w.part)} from ${supplier}` : `Buy ${num(more)} ${unitOf(p, w.part)} from ${supplier}`; };
function ideas(p: PState, w: Work, spot: Spot): string[] {
  const unit = unitOf(p, w.part), way = w.ways[w.pick], buy = way?.chosen.find((c) => c.kind === 'other_source'), open = p.deliveries.find((d) => d.part === w.part && d.plant === w.plant && d.kind === 'order' && !d.sent), bill = w.asks.some((a) => a.what === 'payment');
  const total = buy ? way.chosen.filter((c) => c.kind === 'other_source' && c.supplier === buy.supplier).reduce((a, c) => a + c.qty, 0) : 0, src = buy && p.sources.find((s) => s.part === w.part && s.supplier === buy.supplier);
  if (spot === 'orders') { const o = w.orders.find((x) => x.kind === 'order'); return o ? [`${nameOf(p, o.part)}: only ${num(half(o.qty, p.sources.find((s) => s.part === o.part && s.supplier === o.supplier)?.pack ?? 1))} ${unitOf(p, o.part)}`, `${nameOf(p, o.part)}: do not order it now`, 'Send it to the CFO'] : []; }
  if (spot === 'stock') { const now = w.before?.usable ?? 0, u = now >= 1000 ? 100 : 10, near = (x: number) => Math.max(u, Math.round(x / u) * u); return [`The store has only ${num(near(now * 0.8))} ${unit}`, `${num(near(now * 0.15))} ${unit} are damaged`]; }
  if (spot === 'ask' || spot === 'goods') return [...(open ? [`Call ${first(p, open.supplier)}`, `${first(p, open.supplier)} said all of it leaves today`] : []), ...(bill && spot === 'ask' ? ['Accounts pays the old bill tomorrow'] : [])];
  return [...(buy && src ? [sized(p, w, total, src.moq, src.pack, buy.supplier)] : []), ...(way?.chosen.some((c) => c.kind === 'swap') ? ['Do not change the production plan'] : ['Not more than ₹10,000 extra']), ...(bill ? ['Accounts pays the old bill tomorrow'] : open ? [`${first(p, open.supplier)} said all of it leaves today`] : [])];
}
function stepIdeas(p: PState, w: Work, step: string): string[] {
  const c = w.ways[w.pick]?.chosen.find((x) => x.id === step), o: NewOrder | undefined = w.orders.find((x) => x.id === step);
  if (o) { const src = p.sources.filter((s) => s.part === o.part && s.approved === 'Yes'), other = src.find((s) => s.supplier !== o.supplier), mine = src.find((s) => s.supplier === o.supplier); return o.kind === 'later' ? [`Keep it on ${d1(o.was)}, do not move it`] : [...(mine && o.qty / 2 >= mine.moq ? [`Only ${num(half(o.qty, mine.pack))} ${unitOf(p, o.part)}`] : []), `${num(o.qty * 2)} ${unitOf(p, o.part)}`, ...(other ? [`Order from ${other.supplier}`] : []), 'Do not order it now']; }
  if (!c) return [];
  const src = p.sources.find((s) => s.part === w.part && s.supplier === c.supplier);
  return c.kind === 'other_source' ? [sized(p, w, w.ways[w.pick].chosen.filter((x) => x.supplier === c.supplier && x.kind === c.kind).reduce((a, x) => a + x.qty, 0), src?.moq ?? 0, src?.pack ?? 1, c.supplier), `Nothing from ${c.supplier}`, `Call ${first(p, c.supplier)} first`] : c.kind === 'swap' ? ['Do not change the production plan'] : c.kind === 'special' ? [`No own vehicle to ${c.supplier}`, `Call ${first(p, c.supplier)} first`] : ['Not this step'];
}

/** Who may tell the agent something about this work now. Empty when the person who is looking may. */
function whoElse(w: Work, me: string, people: { id: string; name: string; limit: number | null; decides: string[] }[]) {
  const cfo = people.find((x) => x.limit === null), who = w.status === 'needs_you' ? people.find((x) => x.id === w.approver) : people.find((x) => x.decides.includes('orders'));
  return me === who?.id || me === cfo?.id ? '' : who?.name ?? '';
}
export const useMayGuide = (w: Work) => { const { me, state } = useApp(); return ['needs_you', 'watching'].includes(w.status) && w.kind !== 'replace' && !whoElse(w, me.id, state.people); };

/** The open line at the bottom of every scene. */
export function GuideBar({ w, spot }: { w: Work; spot: Spot }) {
  const p = useP(), { me, state } = useApp(), [note, setNote] = useState(''), [ask, setAsk] = useState(''), other = whoElse(w, me.id, state.people);
  if (w.status === 'done' || w.kind === 'replace') return null;
  if (!['needs_you', 'watching'].includes(w.status)) return <div className="px-tell off"><Icon name="talk" size={17} /><p>You can tell the agent what to do differently as soon as it has a plan.</p></div>;
  if (other) return <div className="px-tell off"><Icon name="talk" size={17} /><p>{other} can tell the agent what to do differently. You are looking as {me.name}.</p></div>;
  return <><form className="px-tell" onSubmit={(e) => { e.preventDefault(); if (note.trim().length >= 3) setAsk(note.trim()); }}>
    <h3>{w.status === 'watching' ? HEAD.goods : HEAD[spot]}<span>Write it in your own words, in Hindi or English.</span></h3>
    <div><input aria-label="Tell the agent" value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} placeholder={`For example: ${ideas(p, w, spot)[0] ?? 'call the supplier again'}`} /><button className="b p" disabled={note.trim().length < 3}>Show me</button></div>
    <div className="ti">{ideas(p, w, spot).map((t) => <button type="button" key={t} className="b" onClick={() => setNote(t)}>{t}</button>)}</div>
  </form>{ask && <GuideBox w={w} start={ask} close={(done) => { setAsk(''); if (done) setNote(''); }} />}</>;
}

/** The link at one step or one order line. */
export function Change({ w, step, title }: { w: Work; step: string; title: string }) {
  const [on, setOn] = useState(false);
  return <><button type="button" className="lk" onClick={() => setOn(true)}>Change</button>{on && <GuideBox w={w} step={step} title={title} close={() => setOn(false)} />}</>;
}

function GuideBox({ w, step = '', title = '', start = '', close }: { w: Work; step?: string; title?: string; start?: string; close: (done: boolean) => void }) {
  const p = useP(), { me, state, run } = useApp(), [note, setNote] = useState(start), [a, setA] = useState<GuideAnswer | null>(null), [busy, setBusy] = useState(false), [asked, setAsked] = useState(false), unit = w.part ? unitOf(p, w.part) : '';
  const { engine, hasKey } = state.ai, offer = engine === 'qwen' ? 'Let Qwen read it, free' : hasKey ? 'Let Claude read it, about $0.02' : '';
  const read = async (live = false) => { setBusy(true); setAsked(true); await run(async () => setA(await post<GuideAnswer>('p/guide', { id: w.id, user: me.id, note, option: step, live }))); setBusy(false); };
  if (start && !asked) { setAsked(true); void read(); }
  const say = a?.lines.length ? 'The list is changed.' : a?.then ? `Sent to ${a.then}.` : a?.asks.length ? 'The agent is asking.' : a?.way ? 'Approved. The agent is doing it.' : 'Taken over.';
  const yes = async () => { setBusy(true); const ok = await run(() => post('p/guide/decide', { id: w.id, user: me.id, yes: true }), say); setBusy(false); if (ok) close(true); };
  const back = async () => { setA(null); await run(() => post('p/guide/decide', { id: w.id, user: me.id, yes: false })); };
  return <Box close={() => close(false)} busy={busy} keep={!!note && (!a || !!a.question)}>
    {!a || a.question ? <>
      <h1>{title ? 'What should be different?' : 'Tell the agent'}</h1>
      {title && <p className="so">{title}</p>}
      {a?.question && <p className="nt am"><b>The agent answers:</b> {a.question}</p>}
      <label className="fl">In your own words<textarea autoFocus rows={3} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Hindi, Hinglish or English" /></label>
      {step && !a && <div className="ti">{stepIdeas(p, w, step).map((t) => <button key={t} className="b" onClick={() => setNote(t)}>{t}</button>)}</div>}
      <div className="ac"><button className="b p" disabled={busy || note.trim().length < 3} onClick={() => read()}>{busy ? 'Calculating' : 'Show me what would change'}</button>{a?.question && offer && <button className="b" disabled={busy} onClick={() => read(true)}>{offer}</button>}<button className="b" disabled={busy} onClick={() => close(false)}>Cancel</button></div>
    </> : <>
      <h1>This is what I understood</h1>
      <p className="so">You wrote: “{a.note}”</p>
      <ul className="px-got">{a.understood.map((t) => <li key={t}><Icon name="check" size={15} />{t}</li>)}{a.missed.map((t) => <li key={t} className="no"><Icon name="close" size={15} />I did not understand “{t}”. It is not in the new plan.</li>)}</ul>
      {a.way && <>
        <dl className="px-cmp"><div><dt>Extra cost</dt><dd>{a.was && a.was.cost !== a.way.cost && <s>{inr(a.was.cost)}</s>}<b>{inr(a.way.cost)}</b></dd></div><div><dt>Will the line keep running?</dt><dd className={a.way.covers ? 'gn' : 'rd'}><b>{a.way.covers ? 'Yes' : `No, ${num(a.way.left)} ${unit} are missing`}</b></dd></div></dl>
        {a.before && <div className="px-ww one"><Days l={a.before} balance={a.way.balance} plant={w.plant} plan={a.way.chosen} small /></div>}
        <h2>The new plan</h2>
        <ul className="px-new">{a.way.chosen.map((c) => <li key={c.id}><span><b>{c.title}{['other_source', 'transfer'].includes(c.kind) ? `, ${num(c.qty)} ${unit}` : ''}</b>{a.fresh.includes(c.id) && <em>New</em>}<small>{c.detail}</small></span><span className="n">{c.cost ? inr(c.cost) : 'No extra cost'}</span></li>)}{a.dropped.map((t) => <li key={t} className="out"><span><s>{t}</s></span><span className="n">Not any more</span></li>)}</ul>
      </>}
      {a.solved && <p className="px-ok">With this the line has enough material. Nothing has to be bought, and the old plan is dropped.</p>}
      {a.lines.length > 0 && <ul className="px-new">{a.lines.map((l) => <li key={l.id}><span><b>{l.name}</b><small><s>{l.was}</s></small><small className="nw">{l.now}</small>{l.effect && <small className={l.bad ? 'rd' : ''}>{l.effect}</small>}</span><span className="n">{l.amount ? `${l.amount > 0 ? '+' : '−'}${inr(Math.abs(l.amount))}` : ''}</span></li>)}</ul>}
      {a.asks.map((x) => <div key={x.to} className="mail px-ask"><b>{HOW[x.how]} to {x.person}</b><p>{x.text}</p>{x.english && <p className="so">{x.english}</p>}</div>)}
      {a.effect && <p className="nt">{a.effect}</p>}
      {a.then && <p className="nt am">{a.then}, CFO, has to approve this{a.way && !a.way.covers ? ', because the line would lose some pieces' : ''}.</p>}
      <div className="ac"><button className="b p" disabled={busy} onClick={yes}>{a.lines.length ? 'Change the list' : a.then ? `Send to ${a.then}` : a.asks.length ? (a.asks[0].how === 'phone' ? 'Yes, call now' : 'Yes, ask now') : a.way ? 'Approve the new plan' : 'Yes, take it over'}</button><button className="b" disabled={busy} onClick={back}>Write it differently</button><button className="b" disabled={busy} onClick={() => { void back(); close(false); }}>Keep the old {w.kind === 'orders' ? 'list' : 'plan'}</button>{a.by === 'words' && offer && <button className="b t" disabled={busy} onClick={() => read(true)}>Not right? {offer}</button>}</div>
    </>}
  </Box>;
}
