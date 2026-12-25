// One piece of work: the shortage in numbers, the plan, the decision, and everything that was said and done.
import { useState } from 'react';
import type { Chosen, Work } from '../../../shared/purchase.ts';
import { inr, post, useApp } from '../api.ts';
import { Icon } from '../ui.tsx';
import { KINDS, Status, d1, nameOf, num, partHref, supHref, unitOf, useP } from './kit.tsx';
import { Plain, Simulated } from './Home.tsx';
import { CasePage, Now } from './CasePage.tsx';
import { OrderPaper } from './Records.tsx';
import { Change, GuideBar, Tell, useMayGuide } from './Guide.tsx';

export function WorkPage({ id }: { id: string }) {
  const p = useP(), w = p.work.find((x) => x.id === id);
  if (!w) return <><h1>This case is not here</h1><p className="so">The demo may have been reset. <a href="#/p">Back to the work list</a></p></>;
  return <>
    <div className="hd px-hd"><div><p className="so"><a href="#/p">Work list</a> / {KINDS[w.kind]}</p><h1>{w.title}{w.po && <span>, {w.po}</span>}<Simulated /></h1></div><div className="px-st"><Status w={w} /></div></div>
    {w.kind === 'rescue' ? <CasePage w={w} key={w.id} /> : <><Now w={w} /><Plain w={w} /></>}
  </>;
}

const ICON: Record<Chosen['kind'], string> = { check_lot: 'check', transfer: 'truck', special: 'truck', other_source: 'orders', new_order: 'orders', payment: 'payments', swap: 'statements', later: 'today' };
/** The yes. Only the person who may decide sees the button. */
export function Approve({ w }: { w: Work }) {
  const { me, state, run, setMe } = useApp(), [busy, setBusy] = useState(false), who = state.people.find((x) => x.id === w.approver);
  if (w.status !== 'needs_you') return w.approved_by ? <em>Approved by {w.approved_by}</em> : null;
  if (w.approver !== me.id) return <em>{who?.name}, {who?.role}, decides this. <button className="lk" onClick={() => who && setMe(who.id)}>Look as {who?.name.split(' ')[0]}</button></em>;
  return <span className="ac"><button className="b p" disabled={busy} onClick={async () => { setBusy(true); await run(() => post('p/approve', { id: w.id, user: me.id }), 'Approved. The agent is doing it.'); setBusy(false); }}>Approve this plan</button><Tell /></span>;
}

/** What will be done, what it costs, and the buttons for the person who decides. */
export function Plan({ w }: { w: Work }) {
  const p = useP(), { run } = useApp(), [, setBusy] = useState(false), way = w.ways[w.pick], open = w.status === 'needs_you', mine = useMayGuide(w) && open, unit = unitOf(p, w.part);
  const go = async (f: () => Promise<unknown>, done?: string) => { setBusy(true); await run(f, done); setBusy(false); };
  return <section><div className="fx px-plan">
    {open && w.ways.length > 1 && <div className="px-ways" role="group" aria-label="Choose a plan">{w.ways.map((x, i) => <button key={i} aria-pressed={i === w.pick} onClick={() => go(() => post('p/choose', { id: w.id, pick: i }))}><b>{i ? (w.ways.length > 2 ? `Other plan ${i}` : 'Other plan') : 'Best plan'}</b><small>{inr(x.cost)} extra{x.covers ? '' : ', not enough'}</small></button>)}</div>}
    <ul>{way.chosen.map((c) => <li key={c.id}><Icon name={ICON[c.kind]} /><div><b>{c.title}{['other_source', 'transfer'].includes(c.kind) ? `, ${num(c.qty)} ${unit}` : ''}</b><small>{c.detail}</small></div><span className="n">{c.cost ? inr(c.cost) : 'No extra cost'}</span>{mine ? <Change w={w} step={c.id} title={`${c.title}${['other_source', 'transfer'].includes(c.kind) ? `, ${num(c.qty)} ${unit}` : ''}`} /> : <span />}</li>)}</ul>
    {way.buy > 0 && <p className="so px-val">All orders in this plan together: {inr(way.buy)}. The extra cost is only what it costs more than usual.</p>}
    {!way.covers && <p className="nt am">{num(way.left)} {unit} are still missing with this plan. No other plan does better.</p>}
  </div></section>;
}

export const Steps = ({ w }: { w: Work }) => <section><h2>What was done, step by step</h2><div className="card px-steps">{w.steps.length ? <ol>{w.steps.map((s, i) => <li key={i} className="in"><small>{d1(s.day)}<br />{s.at}</small><div><em>{s.who}</em><b>{s.text}</b>{s.detail && <span>{s.detail}</span>}</div></li>)}</ol> : <p className="so">Not started yet.</p>}</div></section>;

/** The buying list of one day. A line can be left out before approval. */
export function OrderList({ w }: { w: Work }) {
  const p = useP(), { me, state, run } = useApp(), [skip, setSkip] = useState<string[]>([]), [paper, setPaper] = useState(''), open = w.status === 'needs_you', mine = open && w.approver === me.id, who = state.people.find((x) => x.id === w.approver);
  const part = (kind: 'order' | 'later') => w.orders.filter((o) => o.kind === kind), total = part('order').filter((o) => !(open ? skip.includes(o.id) : o.skip)).reduce((a, o) => a + o.amount, 0);
  const rows = (kind: 'order' | 'later') => part(kind).map((o) => <li key={o.id} className={!open && o.skip ? 'off' : ''}><label className="cb"><input type="checkbox" aria-label={`Include ${nameOf(p, o.part)}`} disabled={!mine} checked={open ? !skip.includes(o.id) : !o.skip} onChange={(e) => setSkip((l) => (e.target.checked ? l.filter((x) => x !== o.id) : [...l, o.id]))} /></label>
    <div><b><a href={partHref(o)}>{nameOf(p, o.part)}</a>, {num(o.qty)} {unitOf(p, o.part)}</b><small><a href={supHref(o.supplier)}>{o.supplier}</a>, {kind === 'later' ? `${o.po}, from ${d1(o.was)} to ${d1(o.date)}` : `delivery ${d1(o.date)}, Plant ${o.plant}`}{o.kind === 'order' && o.po && <>, <button className="lk" onClick={() => setPaper(o.po)}>{o.po}</button></>}</small><p>{o.why}</p></div><span className="n">{inr(o.amount)}{mine && <Change w={w} step={o.id} title={`${nameOf(p, o.part)}, ${num(o.qty)} ${unitOf(p, o.part)} from ${o.supplier}`} />}</span></li>);
  return <section><div className="fx px-orders">
    {part('order').length > 0 && <ul>{rows('order')}</ul>}{part('later').length > 0 && <><h3>Move to a later day</h3><ul>{rows('later')}</ul></>}
    <dl><div><dt>To order</dt><dd>{inr(total)}</dd></div></dl>
    {open && <div className="ac">{mine ? <><button className="b p" disabled={skip.length === w.orders.length} onClick={() => run(() => post('p/approve', { id: w.id, user: me.id, skip }), 'Approved. The orders are going out.')}>{skip.length ? `Approve ${w.orders.length - skip.length} of ${w.orders.length}` : `Approve all ${w.orders.length}`}</button><Tell /></> : <span className="so">{who?.name}, {who?.role}, decides on this. You are looking as {me.name}.</span>}</div>}
  </div>{open && <GuideBar w={w} spot="orders" />}{paper && <OrderPaper po={paper} close={() => setPaper('')} />}</section>;
}
