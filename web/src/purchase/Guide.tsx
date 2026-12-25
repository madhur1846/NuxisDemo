// “Tell the agent”: on every scene, every step and every order line a person can write what should be different.
// The agent shows what it understood and what would change. Nothing happens before the yes.
import { useState } from 'react';
import type { Choices, GuideAnswer, NewOrder, PState, Way, Work } from '../../../shared/purchase.ts';
import { inr, post, useApp } from '../api.ts';
import { Box, Icon } from '../ui.tsx';
import { HOW, d1, nameOf, num, unitOf, useP } from './kit.tsx';
import { Days } from './Story.tsx';

/** A plan that only makes goods later, in one short sentence. */
export const laterText = (way: Way) => { const l = way.chosen.flatMap((c) => c.late ?? []), n = Math.max(0, ...l.map((x) => x.days)); return l.length && !way.buy ? `${[...new Set(l.map((x) => x.name))].join(' and ')} up to ${n} working day${n > 1 ? 's' : ''} later` : ''; };

/** Goods a customer gets later with this plan. It belongs next to every yes. */
export function LateGoods({ way, asked = false }: { way: Way; asked?: boolean }) {
  const l = way.chosen.flatMap((c) => c.late ?? []), who = [...new Set(l.map((x) => x.customer))].join(' and '); if (!l.length) return null;
  return <section className="px-late"><h2>{who} gets these goods later</h2><table><thead><tr><th>Goods</th><th>Promised</th><th>New day</th><th className="n">Late by</th></tr></thead><tbody>{l.map((x) => <tr key={x.promised + x.name}><td>{num(x.qty)} {x.name}</td><td>{d1(x.promised)}</td><td><b>{d1(x.made)}</b></td><td className="n">{x.days} working day{x.days > 1 ? 's' : ''}</td></tr>)}</tbody></table><p>{inr(l.reduce((a, x) => a + x.value, 0))} of goods. {asked ? `${who} has to be told the new days.` : `Ask ${who} first. I do not know if they accept it or charge for it.`}</p></section>;
}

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
  return [...(buy && src ? [sized(p, w, total, src.moq, src.pack, buy.supplier)] : []), ...(way?.chosen.some((c) => c.kind === 'swap' || c.kind === 'later') ? ['Do not change the production plan'] : ['Not more than ₹10,000 extra']), ...(bill ? ['Accounts pays the old bill tomorrow'] : open ? [`${first(p, open.supplier)} said all of it leaves today`] : [])];
}
function stepIdeas(p: PState, w: Work, step: string): string[] {
  const c = w.ways[w.pick]?.chosen.find((x) => x.id === step), o: NewOrder | undefined = w.orders.find((x) => x.id === step);
  if (o) { const src = p.sources.filter((s) => s.part === o.part && s.approved === 'Yes'), other = src.find((s) => s.supplier !== o.supplier), mine = src.find((s) => s.supplier === o.supplier); return o.kind === 'later' ? [`Keep it on ${d1(o.was)}, do not move it`] : [...(mine && o.qty / 2 >= mine.moq ? [`Only ${num(half(o.qty, mine.pack))} ${unitOf(p, o.part)}`] : []), `${num(o.qty * 2)} ${unitOf(p, o.part)}`, ...(other ? [`Order from ${other.supplier}`] : []), 'Do not order it now']; }
  if (!c) return [];
  const src = p.sources.find((s) => s.part === w.part && s.supplier === c.supplier);
  return c.kind === 'other_source' ? [sized(p, w, w.ways[w.pick].chosen.filter((x) => x.supplier === c.supplier && x.kind === c.kind).reduce((a, x) => a + x.qty, 0), src?.moq ?? 0, src?.pack ?? 1, c.supplier), `Nothing from ${c.supplier}`, `Call ${first(p, c.supplier)} first`] : c.kind === 'swap' || c.kind === 'later' ? ['Do not change the production plan'] : c.kind === 'special' ? [`No own vehicle to ${c.supplier}`, `Call ${first(p, c.supplier)} first`] : ['Not this step'];
}

/** Who may tell the agent something about this work now. Empty when the person who is looking may. */
function whoElse(w: Work, me: string, people: { id: string; name: string; limit: number | null; decides: string[] }[]) {
  const cfo = people.find((x) => x.limit === null), who = w.status === 'needs_you' ? people.find((x) => x.id === w.approver) : people.find((x) => x.decides.includes('orders'));
  return me === who?.id || me === cfo?.id ? '' : who?.name ?? '';
}
export const useMayGuide = (w: Work) => { const { me, state } = useApp(); return ['needs_you', 'watching'].includes(w.status) && w.kind !== 'replace' && !whoElse(w, me.id, state.people); };

/** Claude reads what a person writes about a plan, when there is a key and Qwen is not chosen. */
const reads = (ai: { engine: string; hasKey: boolean }, w: Work) => ai.hasKey && ai.engine !== 'qwen' && w.kind !== 'orders';

interface Picked { choices: Choices; text: string }
/** The same wishes as buttons. They need no AI and no internet. */
function Choose({ w, go }: { w: Work; go: (x: Picked) => void }) {
  const p = useP(), [c, setC] = useState<Choices>({ wait: 0, cost: null, from: '' }), sellers = [...new Set(p.sources.filter((s) => s.part === w.part && s.approved === 'Yes' && !s.main).map((s) => s.supplier))];
  const row = <T,>(name: string, now: T, list: [T, string][], set: (v: T) => void) => <div className="px-set"><span>{name}</span><div className="px-sw" role="group" aria-label={name}>{list.map(([v, t]) => <button type="button" key={t} aria-pressed={v === now} onClick={() => set(v)}>{t}</button>)}</div></div>;
  const text = [c.wait ? `The customer can wait ${c.wait} days` : '', c.cost === null ? '' : c.cost ? `at most ${inr(c.cost)} extra` : 'no extra cost', c.from === 'nobody' ? 'no new order' : c.from ? `only from ${c.from}` : ''].filter(Boolean).join(', ');
  return <div className="px-choose"><p>Or set it here. This is free and needs no AI.</p>
    {row('The customer can wait', c.wait, [[0, 'No'], [2, '2 days'], [4, '4 days'], [6, '6 days']], (wait) => setC({ ...c, wait }))}
    {row('Extra cost', c.cost, [[null, 'Any'], [5000, `Up to ${inr(5000)}`], [0, 'Nothing extra']], (cost) => setC({ ...c, cost }))}
    {sellers.length > 0 && row('New order from', c.from, [['', 'Any'], ...sellers.map((s) => [s, s.split(' ')[0]] as [string, string]), ['nobody', 'Nobody']], (from) => setC({ ...c, from }))}
    <button type="button" className="b" disabled={!text} onClick={() => go({ choices: c, text: text[0].toUpperCase() + text.slice(1) })}>Show me</button></div>;
}

/** Next to every approve button: leads to the line below where a person writes what should be different. */
export const Tell = () => <button type="button" className="b" onClick={(e) => { const all = [...document.querySelectorAll<HTMLElement>('.px-tell input[aria-label="Tell the agent"]')], at = e.currentTarget.getBoundingClientRect().top, box = all.find((x) => x.getBoundingClientRect().top > at) ?? all[0]; box?.scrollIntoView({ block: 'center', behavior: 'smooth' }); box?.focus({ preventScroll: true }); }}><Icon name="talk" />Tell the agent</button>;

/** The open line at the bottom of every scene. */
export function GuideBar({ w, spot }: { w: Work; spot: Spot }) {
  const p = useP(), { me, state } = useApp(), [note, setNote] = useState(''), [ask, setAsk] = useState(''), [set, setSet] = useState<Picked | null>(null), other = whoElse(w, me.id, state.people);
  if (w.status === 'done' || w.kind === 'replace') return null;
  if (!['needs_you', 'watching'].includes(w.status)) return <div className="px-tell off"><Icon name="talk" size={17} /><p>You can tell the agent what to do differently as soon as it has a plan.</p></div>;
  if (other) return <div className="px-tell off"><Icon name="talk" size={17} /><p>{other} can tell the agent what to do differently. You are looking as {me.name}.</p></div>;
  const claude = reads(state.ai, w), open = w.kind === 'rescue' && w.status === 'needs_you';
  return <><form className="px-tell" onSubmit={(e) => { e.preventDefault(); if (note.trim().length >= 3) setAsk(note.trim()); }}>
    <h3>{w.status === 'watching' ? HEAD.goods : HEAD[spot]}<span>{claude ? 'Write it in your own words. Claude reads it, about $0.05.' : state.ai.engine === 'qwen' ? 'Write it in your own words, in Hindi or English.' : open ? 'Write a simple sentence. Without an API key only those are understood.' : 'Write it in your own words, in Hindi or English.'}</span></h3>
    <div><input aria-label="Tell the agent" value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} placeholder={claude && open ? 'For example: we can deliver 4 days later, but no extra cost' : `For example: ${ideas(p, w, spot)[0] ?? 'call the supplier again'}`} /><button className="b p" disabled={note.trim().length < 3}>{claude ? 'Ask Claude' : 'Show me'}</button></div>
    {open ? <Choose w={w} go={setSet} /> : <div className="ti">{ideas(p, w, spot).map((t) => <button type="button" key={t} className="b" onClick={() => setNote(t)}>{t}</button>)}</div>}
  </form>{set && <GuideBox w={w} start={set.text} choices={set.choices} close={() => setSet(null)} />}{ask && <GuideBox w={w} start={ask} close={(done) => { setAsk(''); if (done) setNote(''); }} />}</>;
}

/** The link at one step or one order line. */
export function Change({ w, step, title }: { w: Work; step: string; title: string }) {
  const [on, setOn] = useState(false);
  return <><button type="button" className="lk" onClick={() => setOn(true)}>Change</button>{on && <GuideBox w={w} step={step} title={title} close={() => setOn(false)} />}</>;
}

function GuideBox({ w, step = '', title = '', start = '', choices, close }: { w: Work; step?: string; title?: string; start?: string; choices?: Choices; close: (done: boolean) => void }) {
  const p = useP(), { me, state, run } = useApp(), [note, setNote] = useState(start), [a, setA] = useState<GuideAnswer | null>(null), [busy, setBusy] = useState(false), [asked, setAsked] = useState(false), unit = w.part ? unitOf(p, w.part) : '';
  const { engine, hasKey } = state.ai, claude = reads(state.ai, w), offer = claude ? '' : engine === 'qwen' ? 'Let Qwen read it, free' : hasKey ? 'Let Claude read it, about $0.02' : '';
  const read = async (live = claude, set?: Choices) => { setBusy(true); setAsked(true); await run(async () => setA(await post<GuideAnswer>('p/guide', { id: w.id, user: me.id, note, option: step, live: live && !set, ...(set && { choices: set }) }))); setBusy(false); };
  if (start && !asked) { setAsked(true); void read(claude, choices); }
  const say = a?.lines.length ? 'The list is changed.' : a?.then ? `Sent to ${a.then}.` : a?.asks.length ? 'The agent is asking.' : a?.way ? 'Approved. The agent is doing it.' : 'Taken over.';
  const yes = async () => { setBusy(true); const ok = await run(() => post('p/guide/decide', { id: w.id, user: me.id, yes: true }), say); setBusy(false); if (ok) close(true); };
  const back = async () => { setA(null); await run(() => post('p/guide/decide', { id: w.id, user: me.id, yes: false })); };
  if (busy && !a && claude && !choices) return <Box close={() => close(false)} busy><h1>Claude is working on it</h1><p className="so">You wrote: “{note}”</p><p className="px-think"><i className="sp1" />It finds out what you mean, and lets the software calculate plans until one fits.</p></Box>;
  const tried = !!a && a.tried.length > 0 && (a.tried.length > 1 || !!a.question) && <><h2>What it tried</h2><ul className="px-try">{a.tried.map((t, i) => <li key={i} className={t.ok ? 'ok' : ''}><Icon name={t.ok ? 'check' : 'close'} size={15} /><div><b>{t.text}</b><small>{t.result}</small></div></li>)}</ul></>;
  const off = a?.offline && <p className="nt am">Claude did not read this. {a.offline} It was read without AI.</p>;
  if (choices && a?.question) return <Box close={() => close(false)}><h1>This is not possible</h1><p className="so">You chose: “{note}”</p><p className="nt am">{a.question}</p><div className="ac"><button className="b p" onClick={() => close(false)}>Choose again</button></div></Box>;
  return <Box close={() => close(false)} busy={busy} keep={!!note && (!a || !!a.question)}>
    {!a || a.question ? <>
      <h1>{title ? 'What should be different?' : 'Tell the agent'}</h1>
      {title && <p className="so">{title}</p>}
      {a?.question && <p className="nt am"><b>The agent answers:</b> {a.question}</p>}{off}{tried}
      <label className="fl">In your own words<textarea autoFocus rows={3} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Hindi, Hinglish or English" /></label>
      {step && !a && <div className="ti">{stepIdeas(p, w, step).map((t) => <button key={t} className="b" onClick={() => setNote(t)}>{t}</button>)}</div>}
      <div className="ac"><button className="b p" disabled={busy || note.trim().length < 3} onClick={() => read()}>{busy ? 'Calculating' : claude ? 'Ask Claude, about $0.05' : 'Show me what would change'}</button>{a?.question && offer && <button className="b" disabled={busy} onClick={() => read(true)}>{offer}</button>}<button className="b" disabled={busy} onClick={() => close(false)}>Cancel</button></div>
    </> : <>
      <h1>{a.near ? 'Not possible like this. This is the closest plan' : 'This is what I understood'}</h1>
      <p className="so">You {a.by === 'choice' ? 'chose' : 'wrote'}: “{a.note}”</p>{off}
      {a.says && <p className="px-says"><b>Claude:</b> {a.says}</p>}
      <ul className="px-got">{a.understood.map((t) => <li key={t}><Icon name="check" size={15} />{t}</li>)}{a.missed.map((t) => <li key={t} className="no"><Icon name="close" size={15} />I did not understand “{t}”. It is not in the new plan.</li>)}</ul>
      {a.way && <>
        <dl className="px-cmp"><div><dt>Extra cost</dt><dd>{a.was && a.was.cost !== a.way.cost && <s>{inr(a.was.cost)}</s>}<b>{inr(a.way.cost)}</b></dd></div><div><dt>Will the line keep running?</dt><dd className={a.way.covers ? 'gn' : 'rd'}><b>{a.way.covers ? 'Yes' : `No, ${num(a.way.left)} ${unit} are missing`}</b></dd></div></dl>
        <LateGoods way={a.way} />
        {a.before && <div className="px-ww one"><Days l={a.before} balance={a.way.balance} plant={w.plant} plan={a.way.chosen} small /></div>}
        <h2>The new plan</h2>
        <ul className="px-new">{a.way.chosen.map((c) => <li key={c.id}><span><b>{c.title}{['other_source', 'transfer'].includes(c.kind) ? `, ${num(c.qty)} ${unit}` : ''}</b>{a.fresh.includes(c.id) && <em>New</em>}<small>{c.detail}</small></span><span className="n">{c.cost ? inr(c.cost) : 'No extra cost'}</span></li>)}{a.dropped.map((t) => <li key={t} className="out"><span><s>{t}</s></span><span className="n">Not any more</span></li>)}</ul>
      </>}
      {a.solved && <p className="px-ok">With this the line has enough material. Nothing has to be bought, and the old plan is dropped.</p>}
      {a.lines.length > 0 && <ul className="px-new">{a.lines.map((l) => <li key={l.id}><span><b>{l.name}</b><small><s>{l.was}</s></small><small className="nw">{l.now}</small>{l.effect && <small className={l.bad ? 'rd' : ''}>{l.effect}</small>}</span><span className="n">{l.amount ? `${l.amount > 0 ? '+' : '−'}${inr(Math.abs(l.amount))}` : ''}</span></li>)}</ul>}
      {a.asks.map((x) => <div key={x.to} className="mail px-ask"><b>{HOW[x.how]} to {x.person}</b><p>{x.text}</p>{x.english && <p className="so">{x.english}</p>}</div>)}
      {a.effect && <p className="nt">{a.effect}</p>}
      {a.then && <p className="nt am">{a.then}, CFO, has to approve this{a.way && !a.way.covers ? ', because the line would lose some pieces' : a.way?.chosen.some((c) => c.late?.length) ? ', because a customer gets goods late' : ''}.</p>}
      {tried}{a.paid > 0 && <p className="so">Claude read this for about ${a.paid.toFixed(3)}.</p>}
      <div className="ac"><button className="b p" disabled={busy} onClick={yes}>{a.lines.length ? 'Change the list' : a.then ? `Send to ${a.then}` : a.asks.length ? (a.asks[0].how === 'phone' ? 'Yes, call now' : 'Yes, ask now') : a.way ? 'Approve the new plan' : 'Yes, take it over'}</button><button className="b" disabled={busy} onClick={back}>Write it differently</button><button className="b" disabled={busy} onClick={() => { void back(); close(false); }}>Keep the old {w.kind === 'orders' ? 'list' : 'plan'}</button>{a.by === 'words' && offer && !a.offline && <button className="b t" disabled={busy} onClick={() => read(true)}>Not right? {offer}</button>}</div>
    </>}
  </Box>;
}
