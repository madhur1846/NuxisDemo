// Material, suppliers and orders, as the agent sees them.
import { useState } from 'react';
import type { Delivery, Ledger } from '../../../shared/purchase.ts';
import { inr, useApp } from '../api.ts';
import { Box, Icon, Tabs } from '../ui.tsx';
import { Chat, StockChart, atRisk, caseHref, d1, dangerDays, nameOf, num, partHref, supHref, unitOf, useP, wd } from './kit.tsx';

const Head = ({ title, text, back }: { title: string; text?: string; back?: [string, string] }) => <div className="hd px-hd"><div>{back && <p className="so"><a href={back[0]}>{back[1]}</a> / {title}</p>}<h1>{title}</h1>{text && <p>{text}</p>}</div></div>;

/** For how many working days the material lasts, with everything that really comes. */
const lasts = (l: Ledger) => (l.stop < 0 ? `More than ${l.days.length} days` : l.stop === 0 ? 'Today' : `${l.stop} day${l.stop > 1 ? 's' : ''}`);
export function Material() {
  const p = useP(), { plant } = useApp(), [tab, setTab] = useState<'all' | 'red'>('all'), [q, setQ] = useState(''), risk = new Set(atRisk(p).map((l) => l.key));
  const list = p.ledgers.filter((l) => (!plant || String(l.plant) === plant) && (tab === 'all' || risk.has(l.key)) && `${nameOf(p, l.part)} ${l.part}`.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => Number(risk.has(b.key)) - Number(risk.has(a.key)) || (a.stop < 0 ? 99 : a.stop) - (b.stop < 0 ? 99 : b.stop)), days = p.ledgers[0]?.days.slice(0, 14) ?? [];
  return <><Head title="Material" text="Red: the line stands still that day. Gold: below the safety stock. A day counts only what is usable and what really comes." />
    <div className="flt top1"><input type="search" placeholder="Find a material" aria-label="Find a material" value={q} onChange={(e) => setQ(e.target.value)} /></div>
    <section className="cos"><Tabs value={tab} onChange={setTab} tabs={[['all', 'All', p.ledgers.length], ['red', 'Will stop a line', risk.size]]} /><div className="tw"><table className="t rows px-grid"><thead><tr><th>Material</th><th className="n">Usable now</th><th>Lasts for</th>{days.map((d) => <th key={d} className="d" title={d1(d)}>{wd(d)[0]}<small>{Number(d.slice(8))}</small></th>)}</tr></thead>
      <tbody>{list.map((l) => { const red = dangerDays(p, l); return <tr key={l.key} onClick={() => { location.hash = partHref(l); }}><td><a href={partHref(l)} onClick={(e) => e.stopPropagation()}>{nameOf(p, l.part)}</a><small>{l.part}, Plant {l.plant}</small></td><td className="n">{num(l.usable)} {unitOf(p, l.part)}</td><td className="nw">{lasts(l)}</td>{days.map((d, i) => <td key={d} className="d"><i className={red[i] ? 'r' : l.balance[i] < l.safety ? 'g' : 'o'} title={`${d1(d)}: ${num(l.balance[i])} ${unitOf(p, l.part)} at the end of the day${red[i] ? ', not enough' : ''}`} /></td>)}</tr>; })}{!list.length && <tr style={{ cursor: 'default' }}><td className="none" colSpan={3 + days.length}>Nothing here.</td></tr>}</tbody></table></div></section></>;
}

export function PartPage({ part, plant }: { part: string; plant: number }) {
  const p = useP(), l = p.ledgers.find((x) => x.part === part && x.plant === plant), m = p.parts.find((x) => x.code === part);
  if (!l || !m) return <Head title="Not found" back={['#/p/material', 'Material']} />;
  const src = p.sources.filter((s) => s.part === part), used = p.bom.filter((b) => b.part === part), work = p.work.filter((w) => w.part === part && w.plant === plant), stock = p.stock.filter((s) => s.part === part && s.plant === plant);
  return <><Head title={`${m.name}, Plant ${plant}`} text={`${part}. ${num(l.usable)} ${m.unit} usable${l.checking ? `, ${num(l.checking)} in quality` : ''}. Safety stock ${num(l.safety)} ${m.unit}.`} back={['#/p/material', 'Material']} />
    <div className="px-two"><div>
      <section><h2>Stock at the end of each day</h2><div className="card px-pad"><StockChart l={l} label="With what really comes" /></div></section>
      <section><h2>On the way</h2><div className="card">{l.coming.length ? <table className="t"><thead><tr><th>Order</th><th className="n">Quantity</th><th>ERP date</th><th>Usable from</th></tr></thead><tbody>{l.coming.map((c) => <tr key={c.id}><td><b className="nm1">{c.po}</b><small>{c.from}</small></td><td className="n">{num(c.qty)} {m.unit}</td><td className="nw">{d1(c.due)}</td><td><b className="nm1">{c.usable > '2099' ? 'Not coming' : d1(c.usable)}</b><small>{c.why}{m.check_days ? `. ${m.check_days} day${m.check_days > 1 ? 's' : ''} of checking` : ''}</small></td></tr>)}</tbody></table> : <p className="none px-n">Nothing on order.</p>}</div></section>
    </div><div>
      <section><h2>In the store</h2><div className="card"><table className="t"><tbody>{stock.map((s) => <tr key={s.id}><td><b className="nm1">{s.state === 'usable' ? 'Usable' : 'Waiting in quality'}</b><small>{s.place}{s.lot ? `, ${s.lot}` : ''}, since {d1(s.since)}</small></td><td className="n">{num(s.qty)} {m.unit}</td></tr>)}</tbody></table></div></section>
      <section><h2>Who can supply it</h2><div className="card"><table className="t"><tbody>{src.map((s) => <tr key={s.supplier}><td><a href={supHref(s.supplier)}>{s.supplier}</a><small>{s.note}</small></td><td className="nw">₹{s.rate} per {m.unit}<small>{s.lead_days} working days, from {num(s.moq)}</small></td><td>{s.approved === 'Yes' ? <span className="pl1 t-ok">Approved</span> : <span className="pl1 t-wrong">Not approved</span>}</td></tr>)}</tbody></table></div></section>
      <section><h2>Used in</h2><div className="card"><table className="t"><tbody>{used.map((b) => { const q = p.products.find((x) => x.code === b.product)!; return <tr key={b.product}><td><b className="nm1">{q.name}</b><small>{q.customer}</small></td><td className="n">{b.per >= 1 ? num(b.per) : b.per} {m.unit}<small>per piece, {b.scrap_pct}% scrap</small></td></tr>; })}</tbody></table></div></section>
      {work.length > 0 && <section><h2>Work on it</h2><ul className="card px-links">{work.map((w) => <li key={w.id}><a href={caseHref(w.id)}>{w.headline}</a></li>)}</ul></section>}
    </div></div></>;
}

export function Suppliers() {
  const p = useP(), rows = p.trust.map((t) => ({ t, s: p.suppliers.find((s) => s.name === t.supplier)!, open: p.deliveries.filter((d) => d.supplier === t.supplier && !d.sent) })).sort((a, b) => a.t.onTime - b.t.onTime);
  return <><Head title="Suppliers" text="How reliable each one really is, from the last 12 deliveries. The agent plans with this, not with the promise." />
    <div className="tw card"><table className="t rows firms px-sup"><colgroup><col style={{ width: '27%' }} /><col style={{ width: 190 }} /><col style={{ width: 170 }} /><col style={{ width: 120 }} /><col /></colgroup><thead><tr><th>Supplier</th><th>On time</th><th>Usual delay</th><th className="n">Accepted</th><th>Open orders</th></tr></thead><tbody>{rows.map(({ t, s, open }) => <tr key={s.name} onClick={() => { location.hash = supHref(s.name); }}><td><a href={supHref(s.name)} onClick={(e) => e.stopPropagation()}>{s.name}</a><small>{s.city}</small></td><td className="nw"><span className="px-bar"><i className={t.onTime < 0.5 ? 'low' : ''} style={{ width: `${t.onTime * 100}%` }} /></span>{Math.round(t.onTime * 100)}%</td><td>{t.usual ? `${t.usual} day${t.usual > 1 ? 's' : ''}` : 'None'}<small>{t.safe ? `4 of 5 within ${t.safe} day${t.safe > 1 ? 's' : ''}` : 'Almost never late'}</small></td><td className="n">{+(t.good * 100).toFixed(1)}%</td><td>{open.length ? <>{open.length}, {inr(open.reduce((a, d) => a + d.qty * d.rate, 0))}</> : <span className="so">None</span>}</td></tr>)}</tbody></table></div></>;
}
export function SupplierPage({ name }: { name: string }) {
  const p = useP(), s = p.suppliers.find((x) => x.name === name), t = p.trust.find((x) => x.supplier === name); if (!s || !t) return <Head title="Not found" back={['#/p/suppliers', 'Suppliers']} />;
  const own = p.deliveries.filter((d) => d.supplier === name).sort((a, b) => a.due.localeCompare(b.due));
  return <><Head title={s.name} text={`${s.contact}, ${s.phone}. ${s.city}. Prefers ${s.how === 'phone' ? 'a phone call' : s.how === 'whatsapp' ? 'WhatsApp' : 'email'}, speaks ${s.language}.`} back={['#/p/suppliers', 'Suppliers']} />
    <section className="job1 px-top"><dl><div><dt>On time</dt><dd>{Math.round(t.onTime * 100)}%</dd></div><div><dt>Usual delay</dt><dd>{t.usual} day{t.usual === 1 ? '' : 's'}</dd></div><div><dt>Accepted by quality</dt><dd>{+(t.good * 100).toFixed(1)}%</dd></div><div><dt>On the road</dt><dd>{s.transit_days} day{s.transit_days === 1 ? '' : 's'}</dd></div><div><dt>If no answer</dt><dd className="sm">{s.boss}</dd></div></dl></section>
    <div className="px-two"><section><h2>Messages and calls</h2><div className="card px-msgs"><Chat list={p.messages.filter((m) => m.with === name)} names={false} /></div></section><section><h2>Open orders</h2><DeliveryTable list={own} /></section></div></>;
}

function DeliveryTable({ list, wide = false }: { list: Delivery[]; wide?: boolean }) {
  const p = useP(), [paper, setPaper] = useState('');
  if (!list.length) return <p className="card none">No open orders.</p>;
  const says = (d: Delivery) => (d.sent ? `On the road, arrives ${d1(d.arrives)}` : d.ack === 'sent' ? 'Sent, not in the ERP yet' : d.ack === 'erp' ? 'In the ERP, not accepted yet' : d.leaves > '2099' ? (d.confirmed ? 'Cannot be supplied' : 'No day given, not counted') : d.leaves ? `Leaves ${d1(d.leaves)}` : d.confirmed ? 'Confirmed' : 'Not confirmed yet');
  return <div className="tw card"><table className="t px-del"><thead><tr><th>Order</th><th>Material</th><th className="n">Quantity</th><th>ERP date</th><th>What we know</th>{wide && <th className="n">Value</th>}</tr></thead><tbody>{list.map((d) => <tr key={d.id}><td className="nw">{d.kind === 'order' ? <button className="lk" onClick={() => setPaper(d.po)}>{d.po}</button> : <b className="nm1">{d.po}</b>}{wide && <small>{d.supplier}</small>}</td><td><a href={partHref(d)}>{nameOf(p, d.part)}</a><small>Plant {d.plant}</small></td><td className="n">{num(d.qty)} {unitOf(p, d.part)}</td><td className="nw">{d1(d.due)}</td><td><span className={`s ${d.sent ? 'fin' : d.leaves > '2099' ? 'back' : d.leaves || d.confirmed ? 'new' : 'wait'}`}>{says(d)}</span></td>{wide && <td className="n">{d.rate ? inr(d.qty * d.rate) : <span className="so">None</span>}</td>}</tr>)}</tbody></table>{paper && <OrderPaper po={paper} close={() => setPaper('')} />}</div>;
}
export function Orders() {
  const p = useP(), { plant } = useApp(), [tab, setTab] = useState<'all' | 'road' | 'ask' | 'agent'>('all'), all = p.deliveries.filter((d) => !plant || String(d.plant) === plant).sort((a, b) => a.due.localeCompare(b.due));
  const pick = { all, road: all.filter((d) => d.sent), ask: all.filter((d) => !d.sent && !d.confirmed), agent: all.filter((d) => d.kind !== 'order' || !!d.ack) };
  return <><Head title="Orders on the way" text="Every open order, with what the supplier really said." /><section className="cos px-od"><Tabs value={tab} onChange={setTab} tabs={[['all', 'All', pick.all.length], ['road', 'On the road', pick.road.length], ['ask', 'Not confirmed', pick.ask.length], ['agent', 'Placed by the agent', pick.agent.length]]} /><DeliveryTable list={pick[tab]} wide /></section></>;
}

/** The purchase order as the supplier gets it. */
export const OrderPaper = ({ po, close }: { po: string; close: () => void }) => <Box close={close}><OrderSheet po={po} /></Box>;
export function OrderSheet({ po }: { po: string }) {
  const p = useP(), rows = (() => { const sent = p.work.flatMap((w) => w.trail).filter((t) => t.po === po && t.row).map((t) => t.row!); return sent.length ? sent : p.deliveries.filter((d) => d.po === po); })(), first = rows[0]; if (!first) return <><h1>{po}</h1><p className="so">This order has arrived and is closed.</p></>;
  const s = p.suppliers.find((x) => x.name === first.supplier), pl = p.company.plants[String(first.plant)], total = rows.reduce((a, d) => a + d.qty * d.rate, 0), w = p.work.find((x) => x.orders.some((o) => o.po === po) || p.messages.some((m) => m.work === x.id && m.text.includes(`order ${po}:`)));
  return <article className="px-po"><header><div><b>{pl.entity}</b><small>{pl.name}<br />GSTIN {pl.gstin}</small></div><div><h1>Purchase order</h1><b>{po}</b></div></header>
    <dl><div><dt>To</dt><dd>{first.supplier}{s && <small>{s.city}, {s.contact}, {s.phone}</small>}</dd></div><div><dt>Deliver to</dt><dd>{pl.name}</dd></div><div><dt>Approved by</dt><dd>{w?.approved_by || 'Before the agent started'}</dd></div></dl>
    <table className="t"><thead><tr><th>Material</th><th className="n">Quantity</th><th className="n">Rate</th><th>Delivery</th><th className="n">Amount</th></tr></thead><tbody>{rows.map((d) => <tr key={d.id}><td>{nameOf(p, d.part)}<small>{d.part}</small></td><td className="n">{num(d.qty)} {unitOf(p, d.part)}</td><td className="n">₹{d.rate}</td><td className="nw">{d1(d.due)}</td><td className="n">{inr(d.qty * d.rate)}</td></tr>)}</tbody><tfoot><tr><td colSpan={4}>Total before GST</td><td className="n">{inr(total)}</td></tr></tfoot></table>
    <p className="so"><Icon name="docs" size={15} /> Sample document. In the demo it is written to the outbox folder and not sent.</p></article>;
}
