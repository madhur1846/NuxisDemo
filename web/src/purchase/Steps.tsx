// What an agent did, shown exactly: the email it read, the call it made, the count, the order it sent.
import type { Msg, PState, WStep, Work } from '../../../shared/purchase.ts';
import { isCheck } from '../../../shared/live.ts';
import { inr } from '../api.ts';
import { Icon } from '../ui.tsx';
import { CallButton, HOW, d1, nameOf, num, unitOf, useP, wd } from './kit.tsx';
import { Checked, Days } from './Story.tsx';
import { Mail } from './CasePage.tsx';
import { OrderSheet } from './Records.tsx';
import { lineOf } from './Live.tsx';
import { Because } from './Because.tsx';

/** The answer of the first supplier, the one the case began with. */
export const replyOf = (p: PState, w: Work): Msg | undefined => { const from = w.supplier || p.deliveries.find((d) => d.po === w.po)?.supplier || w.asks.find((a) => a.what === 'supply')?.to; return p.messages.filter((m) => m.work === w.id && m.side === 'them' && m.with === from && m.how !== 'inside' && !/^Dear team,\s+We accept /.test(m.text)).at(-1); };

/** The steps with their time. A click shows one of them. */
export const StepRows = ({ list, at, pick }: { list: WStep[]; at: number; pick: (n: number) => void }) => <ol className="lx-steps">{list.map((s, i) => <li key={i}><button aria-pressed={i === at} onClick={() => pick(i)}><small>{d1(s.day)}, {s.at}</small><span>{s.text.replace(/\.$/, '')}</span></button></li>)}</ol>;

/* ---------- the email, read line by line ---------- */
export function Email({ w }: { w: Work }) {
  const p = useP(), m = replyOf(p, w); if (!m) return <p className="px-big"><i className="sp1" /> Waits for the answer.</p>;
  const unit = unitOf(p, w.part), own = (w.first?.coming ?? []).filter((c) => c.po === w.po).sort((a, b) => a.at - b.at), due = own[0]?.due, all = own.reduce((a, c) => a + c.qty, 0);
  const parts = m.text.split(/(?<=[.!?])(\s+)|(\n+)/).filter((x) => x !== undefined), says = parts.filter((x) => /\b(leave|send|dispatch)/i.test(x)); let k = -1;
  return <><article className="lx-mail"><header><i>{m.person.split(' ').map((x) => x[0]).join('')}</i><div><b>{m.person}, {m.with}</b><small>{HOW[m.how]}, {d1(m.day)}, {m.at}. About {w.po}</small></div></header>
    <p className="tx">{parts.map((x, i) => { if (!says.includes(x)) return <span key={i}>{x}</span>; k++; const c = says.length === own.length ? own[k] : own.at(-1), late = !!c && c.arrive > c.due; return <mark key={i} className={late ? 'r' : 'g'} style={{ '--d': `${1.6 + k * 1.8}s` } as React.CSSProperties}>{x}<small>{late ? 'Late' : 'On time'}</small></mark>; })}</p>{m.english && <p className="so">{m.english}</p>}</article>
    {own.length > 0 && <dl className="lx-f" style={{ '--d': '4.8s' } as React.CSSProperties}><div><dt>We ordered</dt><dd>{num(all)} {unit}<small>for {d1(due)}</small></dd></div>{own.map((c) => <div key={c.id} className={c.arrive > c.due ? 'r' : 'g'}><dt>{c.arrive > c.due ? 'Comes late' : 'Comes on time'}</dt><dd>{num(c.qty)} {unit}<small>{c.arrive > '2099' ? 'no day' : `on ${d1(c.arrive)}`}</small></dd></div>)}</dl>}</>;
}

/* ---------- from the supplier to the customer ---------- */
/** One thing that is late pulls the next one with it. After the plan the same way is green. */
export function Chain({ w, good = false }: { w: Work; good?: boolean }) {
  const p = useP(), l = w.first ?? w.before, unit = unitOf(p, w.part), way = w.ways[w.pick], buy = way?.chosen.find((c) => c.kind === 'other_source'), piece = l?.pieces[0], prod = p.products.find((x) => x.code === piece?.product), line = lineOf(p, w); if (!l || l.stop < 0) return <p className="px-big">No line stops.</p>;
  const day = `${wd(l.days[l.stop])}, ${d1(l.days[l.stop])}`, own = l.coming.filter((c) => c.po === w.po), late = own.filter((c) => c.arrive > c.due).reduce((a, c) => a + c.qty, 0), here = w.status === 'done', order = p.deliveries.find((d) => w.follows.includes(d.id) && d.supplier === buy?.supplier), comes = order?.arrives || order?.due ? d1(order.arrives || order.due) : 'its way';
  const box: [string, string, string, string][] = good && way
    ? [['Supplier', buy?.supplier ?? w.supplier, buy ? `${num(buy.qty)} ${unit} ${here ? 'delivered' : 'ordered'}` : 'As planned', 'truck'], ['Material', nameOf(p, w.part), way.covers ? (here || !buy ? 'Enough' : `Comes on ${comes}`) : `${num(way.left)} ${unit} missing`, 'box'], ['Line', line?.name ?? '', way.covers ? (here ? 'Keeps running' : 'Can keep running') : 'Loses some hours', 'plant'], ['Customer', prod?.customer ?? '', way.covers ? (here ? 'Gets the full order' : 'Can get the full order') : 'Gets a part later', 'people']]
    : [['Supplier', own[0]?.from ?? w.supplier, late ? `${num(late)} ${unit} late` : 'Not enough', 'truck'], ['Material', nameOf(p, w.part), `Runs out ${day}`, 'box'], ['Line', line?.name ?? '', `Stops ${day}`, 'plant'], ['Customer', prod?.customer ?? '', `${num(piece?.qty ?? 0)} pieces missing`, 'people']];
  return <><ol className={`lx-c ${good && way?.covers !== false ? 'g' : 'r'}`}>{box.map(([k, a, b, icon], i) => <li key={k} style={{ '--d': `${0.3 + i * 1.1}s` } as React.CSSProperties}><small>{k}</small><i><Icon name={icon} size={18} /></i><b>{a}</b><span>{b}</span></li>)}</ol>
    {!good && <p className="lx-k" style={{ '--d': '4.6s' } as React.CSSProperties}>If nobody acts, <b>{inr(l.heldUp)}</b> of sales are at risk.</p>}</>;
}

/* ---------- the ways out ---------- */
export function Way({ w }: { w: Work }) {
  const p = useP(), way = w.ways[w.pick], unit = unitOf(p, w.part), used = new Map((way?.chosen ?? []).map((c) => [c.id, c])), list = [...w.options].sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id)) || Number(!!a.no) - Number(!!b.no)), l = w.before;
  return <><p className="px-big">{way ? <>The best plan it found costs <b>{inr(way.cost)} extra</b>.</> : 'No way helps in time.'}</p>
    <ul className="lx-w">{list.map((o, i) => { const c = used.get(o.id); return <li key={o.id} className={c ? 'use' : ''} style={{ '--d': `${0.4 + i * 0.7}s` } as React.CSSProperties}><i><Icon name={c ? 'check' : 'close'} size={15} /></i><b>{o.title}{c && c.qty > 0 ? `, ${num(c.qty)} ${unit}` : ''}</b><span>{c ? c.detail : o.no || o.why || 'Possible, but dearer or not needed'}</span></li>; })}</ul>
    {way && l && <Days l={l} balance={way.balance} plant={w.plant} plan={way.chosen} small />}</>;
}

/* ---------- the order that went out ---------- */
export function Ordered({ w }: { w: Work }) {
  const p = useP(), po = w.trail.filter((t) => t.kind === 'order').at(-1)?.po ?? '', of = (k: string) => w.trail.find((t) => t.kind === k && t.po === po), yes = p.messages.find((m) => m.work === w.id && m.side === 'them' && m.text.includes(`We accept ${po}`));
  const row = (ok: boolean, name: string, text: string) => <li className={ok ? 'ok' : ''}><i>{ok ? <Icon name="check" size={14} /> : <i className="sp1" />}</i><b>{name}</b><span>{text}</span></li>;
  return <><ul className="lx-p">{row(true, 'Order sent', of('order')?.text ?? '')}{row(!!of('erp'), 'In the ERP', of('erp')?.text ?? 'Waits for the entry number')}{row(!!of('accepted'), 'Supplier accepts', yes?.understood || 'Waits for the answer')}</ul><div className="card lx-paper"><OrderSheet po={po} /></div></>;
}

/* ---------- one single step ---------- */
export const StepView = ({ w, s }: { w: Work; s: WStep }) => <><Shown w={w} s={s} /><Because w={w} s={s} /></>;
function Shown({ w, s }: { w: Work; s: WStep }) {
  const p = useP(), t = s.text, po = t.match(/\b(?:PO|RET)-\d+/)?.[0] ?? '', own = p.messages.filter((m) => m.work === w.id), at = own.filter((m) => m.day === s.day && m.at === s.at);
  const reply = / answered$/.test(t) ? at.find((m) => m.side === 'them' && t.includes(m.person)) : / accepted PO/.test(t) ? own.find((m) => m.side === 'them' && m.text.includes(`We accept ${po}`)) : undefined;
  const asks = /^(Email|WhatsApp) to |^Called |^No reply yet/.test(t) ? at.find((m) => m.side === 'us' && t.includes(m.person)) : undefined, m = reply ?? asks, call = m?.how === 'phone' ? own.filter((x) => x.with === m.with && x.how === 'phone') : [];
  const head = <div className="lx-h"><small>{wd(s.day)}, {d1(s.day)}, {s.at}. {w.title}</small><p className="px-big">{t.replace(/\.$/, '')}</p>{s.detail && !/Added everything/.test(t) && <p className="px-sub">{s.detail}</p>}</div>, us = `Purchase, ${p.company.name}`;
  if (reply && reply.id === replyOf(p, w)?.id && w.first && reply.how === 'email' && reply.with === w.supplier) return <>{head}<Email w={w} /></>;
  if (m) return <>{head}{call.length ? <><Talk list={call} /><p><CallButton list={call} /></p></> : <Mail m={m} to={us} />}</>;
  if (/runs out/.test(t) && w.first) return <>{head}<Chain w={w} /><Days l={w.first} balance={w.first.balance} plant={w.plant} small /></>;
  if (/^The ERP (shows|does not show)/.test(t) && w.first) return <>{head}<div className="tw"><table className="t lx-erp"><thead><tr><th>Left at the end of the day</th>{w.first.days.slice(0, 7).map((d) => <th key={d} className="n">{wd(d)} {Number(d.slice(8))}</th>)}</tr></thead><tbody><tr><td>What the ERP thinks</td>{w.first.paper.slice(0, 7).map((x, i) => <td key={i} className="n">{num(x)}</td>)}</tr><tr><td>What is really there</td>{w.first.balance.slice(0, 7).map((x, i) => <td key={i} className={`n${x < -0.005 ? ' rd' : ''}`}>{num(x).replace('-', '−')}</td>)}</tr></tbody></table></div></>;
  if (/^Compared/.test(t)) return <>{head}<Way w={w} /></>;
  if (isCheck(t) && w.checks) return <>{head}<Checked w={w} /></>;
  if (/^Order .* sent to/.test(t) && po) return <>{head}<div className="card lx-paper"><OrderSheet po={po} /></div></>;
  if (/for approval$/.test(t) && w.ways[w.pick]) return <>{head}<Way w={w} /></>;
  // Goods on the way: everything that happened to this order until then, and what is still to come.
  const way = po ? w.steps.filter((x) => x.text.includes(po) && /sent to|taken over|accepted PO|\bleft\b|arrived|^Quality /.test(x.text)) : [];
  if (way.length) return <>{head}<ul className="lx-t">{way.map((x) => <li key={x.text} className={x === s ? 'now' : ''}><small>{wd(x.day)}, {d1(x.day)}</small><i><Icon name={/\bleft\b/.test(x.text) ? 'truck' : /arrived/.test(x.text) ? 'box' : /sent to/.test(x.text) ? 'orders' : 'check'} size={16} /></i><span>{x.text.replace(/\.$/, '')}</span></li>)}</ul></>;
  if (/^I watch|passed quality/.test(t) && w.ways[w.pick]) return <>{head}<Chain w={w} good /></>;
  const lot = w.kind === 'replace' ? w.orders[0] : undefined;
  if (lot) return <>{head}<dl className="lx-f"><div><dt>Rejected</dt><dd>{num(lot.qty)} {unitOf(p, w.part)}<small>{nameOf(p, w.part)}</small></dd></div><div><dt>Worth</dt><dd>{inr(lot.amount)}<small>not paid until new goods are here</small></dd></div><div><dt>Supplier</dt><dd>{w.supplier}</dd></div></dl></>;
  const said = own.filter((x) => x.side === 'them').at(-1); if (said) return <>{head}<Mail m={said} to={us} /></>;
  return head;
}
const Talk = ({ list }: { list: Msg[] }) => <div className="px-lines lx-call">{list.map((m) => <div key={m.id} className={`px-m ${m.side}`}><p lang={/[\u0900-\u097F]/.test(m.text) ? 'hi' : undefined}>{m.text}</p>{m.english && <p className="tr">{m.english}</p>}</div>)}</div>;
