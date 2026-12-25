// One shortage on one page, as it stands now: what changed, what it means for the line, what the team proposes, and what is proven after the yes.
// Nothing here is played. Opening or leaving the page changes nothing.
import { useState } from 'react';
import type { Msg, Proof, Work } from '../../../shared/purchase.ts';
import { inr, useApp } from '../api.ts';
import { Icon } from '../ui.tsx';
import { CallButton, HOW, d1, nameOf, num, stand, unitOf, useP, wd } from './kit.tsx';
import { Approve, Plan, Steps } from './WorkPage.tsx';
import { Change, GuideBar, LateGoods, useMayGuide } from './Guide.tsx';
import { Checked, Goods, Story } from './Story.tsx';
import { OrderPaper } from './Records.tsx';
import { member } from './Team.tsx';

/** What happened, who moves now, what comes then. */
export function Now({ w }: { w: Work }) {
  const p = useP(), { state } = useApp(), s = stand(p, w, state.people), live = ['working', 'new'].includes(w.status) && p.on;
  return <dl className="px-stand card"><div><dt>Where it stands</dt><dd>{s.what}</dd></div><div className={w.status === 'needs_you' ? 'you' : ''}><dt>Waits for</dt><dd>{live && <i className="sp1" />}{s.waits}</dd></div><div><dt>{w.status === 'done' ? 'Result' : live ? 'Doing now' : 'Next step'}</dt><dd>{s.next}</dd>{w.status === 'needs_you' && w.kind === 'rescue' && w.ways.length > 0 && <dd className="to"><button className="lk" onClick={() => document.getElementById('plan')?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>See the plan and decide</button></dd>}</div></dl>;
}

export function CasePage({ w }: { w: Work }) {
  const [play, setPlay] = useState(false), way = w.ways[w.pick], bought = w.trail.some((t) => t.kind === 'order'), ready = !!w.first && !!w.before;
  if (play) return <><p className="px-back"><button className="lk" onClick={() => setPlay(false)}>Back to the case as it stands now</button></p><Story w={w} auto /></>;
  return <><Now w={w} /><div className="px-case">
    <div>
      {ready ? <Change_ w={w} /> : <section className="card px-box"><p className="so">The Shortage agent is counting.</p></section>}
      {way ? <Proposal w={w} /> : ready && <section className="card px-box"><h2>What we propose</h2><p className="so">{w.status === 'needs_you' ? 'No way helps in time. Please tell the customer early. The team counts again with every change.' : w.steps.at(-1)?.text ?? ''}</p></section>}
      {way && (way.buy > 0 || bought) && <After w={w} />}
      {way && !way.buy && !bought && ['watching', 'done'].includes(w.status) && <section className="card px-box"><h2>What happened then</h2><Goods w={w} /></section>}
      {w.options.length > 0 && <GuideBar w={w} spot={bought ? 'goods' : 'decide'} />}
    </div>
    <div><Papers w={w} /><Handed w={w} />
      <details className="px-more"><summary>Every single step, with time</summary><Steps w={w} /></details>
      {['needs_you', 'watching', 'done'].includes(w.status) && <p className="px-again"><button className="lk" onClick={() => setPlay(true)}>Play it again, step by step</button></p>}
    </div>
  </div></>;
}

/* ---------- what changed, and what it does to the line ---------- */
function Change_({ w }: { w: Work }) {
  const p = useP(), l = w.before!, way = w.ways[w.pick], unit = unitOf(p, w.part), own = w.first!.coming.filter((c) => c.po === w.po).sort((a, b) => a.at - b.at), late = own.at(-1), ours = l.stop >= 0 ? l.coming.filter((c) => c.at > l.stop && c.usable < '2099' && w.trail.some((t) => t.kind === 'order' && t.po === c.po)).at(-1) : undefined, made = l.pieces.map((x) => `${num(x.qty)} ${p.products.find((q) => q.code === x.product)?.name}`);
  const shown = Math.min(l.days.length, Math.max(6, ...l.coming.filter((c) => c.at < l.days.length).map((c) => c.at + 1), l.stop + 2), 10), days = l.days.slice(0, shown), extra = (i: number) => (way?.chosen ?? []).filter((c) => c.from === i && c.qty > 0).reduce((a, c) => a + c.qty, 0);
  const row = (name: string, f: (i: number) => { text: string; cls?: string }, cls = '') => <tr className={cls}><th>{name}</th>{days.map((d, i) => { const x = f(i); return <td key={d} className={x.cls}>{x.text}</td>; })}</tr>;
  return <section className="card px-box"><h2>What changed</h2>
    <p className="px-big">{ours ? <>{ours.from} sends our new order later. <b>{ours.po}, {num(ours.qty)} {unit}, can be used only on {d1(ours.usable)}</b>.</> : own.length > 1 ? <>{own[0].from} splits {w.po}. {own.slice(0, -1).map((c) => `${num(c.qty)} ${unit} can be used on ${d1(c.usable)}`).join(', ')}, the other <b>{num(late!.qty)} {unit} only on {d1(late!.usable)}</b>.</> : late ? <>{late.from} is late. <b>{w.po} can be used only on {d1(late.usable)}</b>.</> : <>{nameOf(p, w.part)} runs out on <b>{l.stop >= 0 ? d1(l.days[l.stop]) : 'no day'}</b>.</>}</p>
    <p className="px-sub">{l.stop >= 0 ? `Without a new step ${made.length ? `the plant cannot make ${made.join(' and ')}.` : 'the line stands still.'}` : 'The new dates are enough for the line.'} {l.paperStop < 0 && l.stop >= 0 ? 'The ERP still shows no problem.' : ''}</p>
    <div className="px-bal"><table><thead><tr><th>{unit === 'm' ? 'Metres' : unit}</th>{days.map((d) => <th key={d}>{wd(d)}<small>{d1(d)}</small></th>)}</tr></thead><tbody>
      {row('The line needs', (i) => ({ text: l.need[i] > 0.5 ? num(l.need[i]) : '' }))}
      {row('From open orders', (i) => ({ text: l.into[i] > 0.5 ? `+${num(l.into[i])}` : '' }))}
      {way && way.chosen.some((c) => c.qty > 0) && row('From the plan', (i) => ({ text: extra(i) ? `+${num(extra(i))}` : '', cls: 'gd' }))}
      {row('Left, if nobody acts', (i) => ({ text: num(l.balance[i]).replace('-', '−'), cls: l.balance[i] < -0.005 ? 'rd' : '' }), 'sum')}
      {way && row('Left, with the plan', (i) => ({ text: num(way.balance[i]).replace('-', '−'), cls: way.balance[i] < -0.005 ? 'rd' : 'gn' }), 'sum')}
    </tbody></table></div>
    {way?.covers && <Tight w={w} />}
  </section>;
}
/** A purchase head asks about it first: the day on which nothing is left. */
export function Tight({ w }: { w: Work }) {
  const p = useP(), l = w.before!, way = w.ways[w.pick], unit = unitOf(p, w.part), low = Math.min(...way.balance), at = way.balance.indexOf(low), need = l.need[at] || 0; if (low > Math.max(...l.need) * 0.25 || !need) return null;
  const all = p.ledgers.find((x) => x.part === w.part && x.plant === w.plant), use = all && all.days.find((d, i) => d > l.days[at] && all.need[i] > 0.5), next = l.coming.find((c) => c.usable > l.days[at] && c.usable < '2099'), src = p.sources.find((s) => s.part === w.part && s.supplier === way.chosen.find((c) => c.kind === 'other_source')?.supplier);
  return <p className="px-tight"><Icon name="today" size={16} /><span><b>{num(low)} {unit} are left on {d1(l.days[at])}.</b> {use ? `The next use is on ${d1(use)}` : 'After that the plan needs no more'}{next ? `, and ${num(next.qty)} ${unit} come on ${d1(next.usable)}` : ''}.{w.status === 'needs_you' && src ? ` For more safety, 500 ${unit} more cost ${inr(500 * src.rate)}: write it below.` : ''}</span></p>;
}

/* ---------- the proposal ---------- */
function Proposal({ w }: { w: Work }) {
  const p = useP(), { state } = useApp(), way = w.ways[w.pick], unit = unitOf(p, w.part), mine = useMayGuide(w) && w.status === 'needs_you', used = (id: string) => way.chosen.find((c) => c.id === id), offers = w.options.filter((o) => o.kind === 'other_source' || o.kind === 'new_order').sort((a, b) => Number(!!used(b.id)) - Number(!!used(a.id)) || Number(!!a.no) - Number(!!b.no)), other = way.chosen.some((c) => c.kind !== 'other_source') || w.ways.length > 1;
  const rate = (s: string) => p.sources.find((x) => x.part === w.part && x.supplier === s)?.rate ?? 0, chosen = way.chosen.find((c) => c.kind === 'other_source'), main = way.chosen.filter((c) => c.kind === 'other_source').reduce((a, c) => a + c.qty, 0), n = w.checks?.list.length ?? 0, bad = w.checks?.list.filter((c) => !c.ok).length ?? 0, wrote = [...w.steps].reverse().find((s) => s.who === 'Person' && / (wrote|chose): /.test(s.text))?.text, head = state.people.find((x) => x.decides.includes('orders'));
  return <section id="plan" className="card px-box"><h2>{w.status === 'needs_you' ? 'What we propose' : w.approved_by ? 'What was approved' : 'The plan'}</h2>
    <p className="px-big">{chosen ? <>Order <b>{num(chosen.qty)} {unit} from {chosen.supplier}</b>. {way.covers ? 'Then the line does not stop.' : `${num(way.left)} ${unit} still stay missing.`}</> : way.covers ? 'With these steps the line does not stop.' : `${num(way.left)} ${unit} still stay missing.`}</p>
    <div className="px-money">{way.buy > 0 && <span>Order value, before tax<b>{inr(way.buy)}</b></span>}<span>More than the usual price<b>{inr(way.cost)}</b></span><span title="Goods that could not be made in time. The customer may still take them later.">Sales at risk without it<b>{inr(w.before?.heldUp ?? 0)}</b></span><Approve w={w} /></div>
    {wrote && <p className="px-wrote"><Icon name="talk" size={16} />{wrote}</p>}
    {other && <Plan w={w} />}<LateGoods way={way} asked={!!w.approved_by} />
    {offers.length > 0 && <div className="tw"><table className="t px-offers"><thead><tr><th>Supplier</th><th className="n">Rate</th><th className="n">{main ? `For ${num(main)} ${unit}` : 'Value'}</th><th>Usable from</th><th>Result</th></tr></thead><tbody>{offers.map((o) => { const c = used(o.id), day = o.from < (w.before?.days.length ?? 0) ? w.before!.days[o.from] : '', r = rate(o.supplier); return <tr key={o.id} className={c ? 'use' : ''}>
      <td><b className="nm1">{o.supplier}</b><small>{o.kind === 'new_order' ? 'A normal order' : o.most ? `Offers ${num(o.most)} ${unit}` : 'Not asked'}</small></td><td className="n">₹{r}</td><td className="n">{c || main ? inr(Math.round((c?.qty ?? main) * r)) : ''}</td><td className="nw">{day ? d1(day) : <span className="so">{o.kind === 'new_order' ? 'Too late' : 'None'}</span>}</td>
      <td>{c ? <><b className="nm1 gn">Chosen</b>{mine && <Change w={w} step={o.id} title={`${o.title}, ${num(c.qty)} ${unit}`} />}</> : <span>{o.no || o.why}</span>}</td></tr>; })}</tbody></table></div>}
    {n > 0 && <details className="px-chk"><summary><Icon name={bad ? 'close' : 'check'} size={15} />{bad ? `The Ordering agent found ${bad} mistake${bad > 1 ? 's' : ''}` : `The Ordering agent counted everything again: ${n} of ${n} right`}</summary><Checked w={w} /></details>}
    {w.status === 'needs_you' && way.buy > 0 && <p className="so px-why">Why a person: every new order needs a yes. Up to {inr(head?.limit ?? 0)} from {head?.name}, above that or when pieces stay missing from the CFO.</p>}
  </section>;
}

/* ---------- after the yes ---------- */
const STEPS: [Proof['kind'], string, string][] = [['order', 'Order sent', 'Supplier has the order'], ['erp', 'In the ERP', 'Entry number'], ['accepted', 'Supplier accepts', 'In writing'], ['arrived', 'Goods arrive', 'Stores counts them'], ['quality', 'Quality passes', 'Then the case is closed']];
/** A yes is not the end. Every step needs its own proof, and only the last one closes the case. */
function After({ w }: { w: Work }) {
  const p = useP(), [paper, setPaper] = useState(''), unit = unitOf(p, w.part), pos = [...new Set(w.trail.filter((t) => t.kind === 'order').map((t) => t.po))], list = pos.length ? pos : [''];
  if (w.approved_by && !pos.length && w.steps.some((s) => s.text === 'Production plan changed')) return <section className="card px-box"><h2>After the yes</h2><p className="px-ok">The new days are in the production plan. Nothing was bought, so no goods have to be followed.</p></section>;
  return <section className="card px-box"><h2>After the yes<span>{w.approved_by ? 'Only the last step closes the case' : 'A yes alone does not close a case'}</span></h2>
    {list.map((po) => { const have = w.trail.filter((t) => t.po === po && po), done = STEPS.filter(([k]) => have.some((t) => t.kind === k)).length, d = p.deliveries.find((x) => x.po === po); return <div key={po || 'none'} className="px-after">{po && <p><button className="lk" onClick={() => setPaper(po)}>{po}</button></p>}
      <ol>{STEPS.map(([k, name, hint], i) => { const t = have.filter((x) => x.kind === k), last = t.at(-1), qty = t.reduce((a, x) => a + x.qty, 0), bad = !!last && last.less > 0; return <li key={k} className={bad ? 'bad' : last ? 'ok' : po && i === done ? 'cu' : ''}><i>{bad ? '!' : last ? <Icon name="check" size={14} /> : i + 1}</i><b>{name}</b><small>{last ? `${d1(last.day)}, ${last.at}` : k === 'arrived' && d ? `Expected ${d1(d.arrives || w.before?.coming.find((c) => c.id === d.id && c.arrive < '2099')?.arrive || d.due)}` : hint}</small>{last && <small>{k === 'arrived' || k === 'quality' ? `${num(qty)} ${unit}${bad ? `, ${num(last.less)} ${unit} ${k === 'arrived' ? 'missing' : 'not usable'}` : ''}` : k === 'erp' ? last.text.replace('Entry ', 'No. ') : last.text}</small>}</li>; })}</ol></div>; })}
    {paper && <OrderPaper po={paper} close={() => setPaper('')} />}
  </section>;
}

/* ---------- the papers of the case ---------- */
interface Paper { id: string; icon: string; name: string; from: string; when: string; body: React.ReactNode }
export const Mail = ({ m, to }: { m: Msg; to: string }) => <div className="px-mail"><p className="so">{m.side === 'them' ? `From ${m.person}, ${m.with}` : `To ${m.person}, ${m.with}`}{m.side === 'them' ? `. To ${to}` : ''}</p><p className="tx" lang={/[\u0900-\u097F]/.test(m.text) ? 'hi' : undefined}>{m.text}</p>{m.english && <p className="so tx">{m.english}</p>}{m.understood && <p className="un"><Icon name="check" size={14} />Read as: {m.understood}</p>}</div>;

function Papers({ w }: { w: Work }) {
  const p = useP(), [open, setOpen] = useState<string | null>(null), [paper, setPaper] = useState(''), unit = unitOf(p, w.part), msgs = p.messages.filter((m) => m.work === w.id), us = `Purchase, ${p.company.name}`, l = w.first, list: Paper[] = [], supplier = w.supplier || l?.coming[0]?.from;
  const mail = msgs.filter((m) => m.side === 'them' && m.with === supplier && m.how !== 'inside'), start = mail.at(-1);
  if (start) list.push({ id: `m${start.id}`, icon: 'docs', name: `${HOW[start.how]} from ${start.with}`, from: w.po, when: `${d1(start.day)}, ${start.at}`, body: <Mail m={start} to={us} /> });
  if (l) { const own = l.coming.filter((c) => c.po === w.po), date = own[0]?.due; list.push({ id: 'erp0', icon: 'box', name: 'Stock and order in the ERP', from: 'Before the email', when: `${d1(l.days[0])}`, body: <table className="px-snap"><tbody><tr><td>Usable stock</td><td>{num(l.usable)} {unit}</td></tr>{l.checking > 0 && <tr><td>Waits in quality</td><td>{num(l.checking)} {unit}</td></tr>}{own.length > 0 && <tr><td>{w.po}, due {d1(date)}</td><td>{num(own.reduce((a, c) => a + c.qty, 0))} {unit}</td></tr>}{l.days.map((d, i) => l.need[i] > 0.5 && <tr key={d}><td>Need on {d1(d)}</td><td>{num(l.need[i])} {unit}</td></tr>)}</tbody></table> }); }
  for (const name of new Set(w.asks.filter((a) => a.what === 'source').map((a) => a.to))) { const talk = msgs.filter((m) => m.with === name && !w.trail.some((t) => t.po && m.text.includes(t.po))), said = talk.filter((m) => m.side === 'them').at(-1), src = p.sources.find((s) => s.part === w.part && s.supplier === name); if (said) list.push({ id: `q${name}`, icon: said.how === 'phone' ? 'phone' : 'docs', name: `Offer from ${name}`, from: `${HOW[said.how]}, ₹${src?.rate} per ${unit}`, when: `${d1(said.day)}, ${said.at}`, body: <><Mail m={said} to={us} />{said.how === 'phone' && <CallButton list={talk} />}<p className="so">Price: {src?.note}.</p></> }); }
  for (const t of w.trail) {
    const reply = t.kind === 'accepted' ? msgs.find((m) => m.side === 'them' && m.text.includes(`We accept ${t.po}`)) : undefined, when = `${d1(t.day)}, ${t.at}`;
    if (t.kind === 'order') list.push({ id: `o${t.po}`, icon: 'orders', name: `Our order ${t.po}`, from: t.text, when, body: <><p>{num(t.qty)} {unit} of {nameOf(p, w.part)}, approved by {w.approved_by}.</p><button className="b" onClick={() => setPaper(t.po)}>Open the order</button></> });
    if (t.kind === 'erp') list.push({ id: `e${t.po}`, icon: 'box', name: `ERP entry for ${t.po}`, from: 'Simulated ERP', when, body: <p>{t.text}. {num(t.qty)} {unit}. The supplier has not accepted it with this.</p> });
    if (reply) list.push({ id: `a${t.po}`, icon: 'docs', name: `${reply.with} accepts ${t.po}`, from: 'Email', when, body: <Mail m={reply} to={us} /> });
    if (t.kind === 'arrived') list.push({ id: `r${t.po}${t.day}`, icon: 'truck', name: `Goods receipt for ${t.po}`, from: 'Stores', when, body: <p>{num(t.qty)} {unit} counted{t.less ? `. ${num(t.less)} ${unit} of the order are missing` : '. The full amount'}. They cannot be used before Quality has tested them.</p> });
    if (t.kind === 'quality') list.push({ id: `y${t.po}${t.day}`, icon: 'search', name: `Quality report for ${t.po}`, from: 'Quality', when, body: <p>{t.qty ? `${num(t.qty)} ${unit} passed` : t.text}{t.less ? `. ${num(t.less)} ${unit} cannot be used` : ', none rejected'}.</p> });
  }
  if (!list.length) return null;
  const now = open ?? (w.trail.length ? list.at(-1)!.id : list[0].id);
  return <section className="card px-papers"><h2>Papers of this case<span>{list.length}</span></h2><ul>{list.map((x) => <li key={x.id} className={now === x.id ? 'on' : ''}><button aria-expanded={now === x.id} onClick={() => setOpen(now === x.id ? '' : x.id)}><i><Icon name={x.icon} size={16} /></i><span><b>{x.name}</b><small>{x.from}</small></span><small>{x.when}</small></button>{now === x.id && <div>{x.body}</div>}</li>)}</ul>
    {paper && <OrderPaper po={paper} close={() => setPaper('')} />}</section>;
}

/* ---------- who gave what to whom ---------- */
function Handed({ w }: { w: Work }) {
  const p = useP(), l = p.hands.filter((h) => h.work === w.id); if (!l.length) return null;
  return <section className="card px-handed"><h2>Who did what</h2><ol>{l.map((h, i) => { const m = member(h.from); return <li key={i}><i><Icon name={m?.icon ?? 'people'} size={15} /></i><div><b>{h.from}<Icon name="next" size={13} />{h.to}</b><span>{h.what}</span></div><small>{h.at}</small></li>; })}</ol></section>;
}
