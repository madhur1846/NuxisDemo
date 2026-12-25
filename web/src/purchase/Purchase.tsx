// The AI Purchase Executive has its own screens. They open from the drop-down at the top.
import { useState } from 'react';
import type { Answer, Ledger, PState, Work } from '../../../shared/purchase.ts';
import { inr, post, useApp } from '../api.ts';
import { Box, Icon, Tabs } from '../ui.tsx';
import { KINDS, PContext, Status, atRisk, caseHref, d1, dangerDays, nameOf, num, partHref, progress, unitOf, useP, wd } from './kit.tsx';
import { TEAM } from '../../../shared/team.ts';
import { AgentPage, agentHref } from './Team.tsx';
import { Home, Queue } from './Home.tsx';
import { DemoBar } from './Demo.tsx';
import { Live } from './Live.tsx';
import { Log } from './Log.tsx';
import { WorkPage } from './WorkPage.tsx';
import { Material, Orders, PartPage, SupplierPage, Suppliers } from './Records.tsx';
import './purchase.css';
export { usePurchase } from './kit.tsx';

export function PurchaseNav({ at, state, me }: { at: string; state: PState | null; me: string }) {
  const here = at.split('/')[0] || 'overview', mine = state?.work.filter((w) => w.status === 'needs_you' && w.approver === me).length;
  const link = (key: string, name: string, icon: string, count?: number) => <a key={key} href={`#/p${key === 'overview' ? '' : `/${key}`}`} aria-current={here === key || (key === 'overview' && here === 'case') ? 'page' : undefined}><Icon name={icon} />{name}{count ? <b>{count}</b> : null}</a>;
  return <><div>{link('overview', 'Work list', 'all')}{link('live', 'Live agent', 'live')}{link('needs', 'Approval required', 'needs', mine)}</div>
    <div><h2>The team</h2>{TEAM.map((m) => <a key={m.key} href={agentHref(m.key)} aria-current={at === `agent/${m.key}` ? 'page' : undefined}><Icon name={m.icon} />{m.role}{state && state.team.find((t) => t.role === m.role)?.state !== 'rests' && <i className={`px-dot ${state.team.find((t) => t.role === m.role)?.state}`} />}</a>)}</div>
    <div><h2>Plan and stock</h2>{link('plan', 'Production plan', 'today')}{link('material', 'Material', 'box')}{link('suppliers', 'Suppliers', 'people')}{link('orders', 'Orders on the way', 'truck')}</div>
    <div><h2>Set up</h2>{link('limits', 'What it may do', 'control')}{link('audit', 'Audit log', 'audit')}</div></>;
}

export function Purchase({ path, state, error, asking }: { path: string; state: PState | null; error: string; asking: boolean }) {
  if (!state) return error ? <div className="px"><div className="hd"><div><h1>The team cannot start</h1></div></div><p className="err" role="alert">{error}</p></div> : null;
  const [page = '', a = '', b = ''] = path.split('/');
  if (page === 'live') return <PContext value={state}><Live asking={asking} show={a} /></PContext>;
  if (page === 'agent') return <PContext value={state}><AgentPage key={a} at={a} /></PContext>;
  if (page === 'audit') return <PContext value={state}><Log /></PContext>;
  return <PContext value={state}><div className="px">{page === 'plan' ? <Board /> : page === 'needs' ? <Needs /> : page === 'case' ? <WorkPage id={a} key={a} /> : page === 'material' ? (a ? <PartPage part={a} plant={Number(b)} /> : <Material />) : page === 'suppliers' ? (a ? <SupplierPage name={path.slice(10)} /> : <Suppliers />) : page === 'orders' ? <Orders /> : page === 'limits' ? <Limits /> : <Home />}<DemoBar /></div></PContext>;
}

/** The person changes the world, the agent has to cope with it. */
export function Happen({ close }: { close: () => void }) {
  const p = useP(), { me, run } = useApp();
  const [type, setType] = useState<'late' | 'count' | 'demand'>('late');
  const orders = p.deliveries.filter((d) => d.kind === 'order' && !d.sent).sort((a, b) => a.due.localeCompare(b.due)), stock = p.stock.filter((s) => s.state === 'usable').sort((a, b) => nameOf(p, a.part).localeCompare(nameOf(p, b.part)));
  const [order, setOrder] = useState(orders[0]?.id ?? ''), [days, setDays] = useState('6'), [lot, setLot] = useState(stock[0]?.id ?? ''), [less, setLess] = useState('60'), [product, setProduct] = useState(p.products[0].code), [more, setMore] = useState('50');
  const send = async () => {
    const s = stock.find((x) => x.id === lot);
    const body = type === 'late' ? { type, delivery: order, qty: Number(days) } : type === 'count' ? { type, part: s?.part, plant: s?.plant, qty: -Math.round(((s?.qty ?? 0) * Number(less)) / 100) } : { type, product, qty: Number(more) };
    if (await run(async () => { await post('p/happen', { ...body, user: me.id }); await post('p/run', { on: true, user: me.id }); }, 'Done. The agent looks at everything again.')) close();
  };
  return <Box close={close}><h1>Test a problem</h1><p className="so">The agent does not know it before. It calculates everything again with the new numbers.</p>
    <div className="px-pick">{([['late', 'An order is late'], ['count', 'The stock count is wrong'], ['demand', 'A customer wants more']] as const).map(([k, name]) => <button key={k} aria-pressed={type === k} onClick={() => setType(k)}>{name}</button>)}</div>
    <div className="ff">
      {type === 'late' && <><label className="wide"><span>Which order</span><select value={order} onChange={(e) => setOrder(e.target.value)}>{orders.map((d) => <option key={d.id} value={d.id}>{d.po}, {nameOf(p, d.part)}, {d.supplier}, due {d1(d.due)}</option>)}</select></label><label><span>Leaves how many working days later</span><input type="number" min="1" max="20" value={days} onChange={(e) => setDays(e.target.value)} /></label></>}
      {type === 'count' && <><label className="wide"><span>Which material</span><select value={lot} onChange={(e) => setLot(e.target.value)}>{stock.map((s) => <option key={s.id} value={s.id}>{nameOf(p, s.part)}, Plant {s.plant}, {s.qty.toLocaleString('en-IN')} {unitOf(p, s.part)}</option>)}</select></label><label><span>How many percent are missing</span><input type="number" min="1" max="100" value={less} onChange={(e) => setLess(e.target.value)} /></label></>}
      {type === 'demand' && <><label className="wide"><span>Which product</span><select value={product} onChange={(e) => setProduct(e.target.value)}>{p.products.map((x) => <option key={x.code} value={x.code}>{x.name}, {x.customer}</option>)}</select></label><label><span>How many percent more</span><input type="number" min="1" max="300" value={more} onChange={(e) => setMore(e.target.value)} /></label></>}
    </div>
    <div className="ac"><button className="b p" onClick={send}>Make it happen</button><button className="b" onClick={close}>Cancel</button></div>
  </Box>;
}

const Head = ({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) => <div className="hd"><div><h1>{title}</h1>{text && <p>{text}</p>}</div>{children}</div>;

/* ---------- the production plan ---------- */
/** The lines for the next days. A red day has no material. */
function Board() {
  const p = useP(), days = p.ledgers[0]?.days.slice(0, 12) ?? [], risk = atRisk(p);
  const uses = (l: Ledger, plant: number, product: string) => l.plant === plant && p.bom.some((b) => b.product === product && b.part === l.part);
  return <><Head title="Production plan" text="One row is one line: a team with its machines. One box is one day: what the line makes, and how many. Red: not enough material for that day."></Head>
    <div className="card px-board"><table><thead><tr><th>Line</th>{days.map((d) => <th key={d}>{wd(d)}<small>{d1(d)}</small></th>)}</tr></thead>
    <tbody>{p.lines.map((l) => <tr key={l.id}><th>{l.name}<small>Plant {l.plant}</small></th>{days.map((d, i) => {
      const r = p.plan.find((x) => x.line === l.id && x.date === d); if (!r) return <td key={d} />;
      const near = risk.filter((x) => uses(x, l.plant, r.product)), gone = near.filter((x) => dangerDays(p, x)[i]), come = near.find((x) => x.into[i] > 0.5), name = p.products.find((x) => x.code === r.product)!.name, w = gone.length ? [...p.work].reverse().find((x) => x.kind === 'rescue' && x.part === gone[0].part && x.plant === gone[0].plant && x.status !== 'done') : undefined;
      const body = <><b>{name}</b><small>{r.qty.toLocaleString('en-IN')}</small>{gone.length ? <em>{nameOf(p, gone[0].part)} is short</em> : come ? <em className="come"><Icon name="truck" size={13} />{nameOf(p, come.part)} comes</em> : null}</>;
      return <td key={d}>{gone.length ? <a className="stop" href={w ? caseHref(w.id) : partHref(gone[0])}>{body}</a> : come ? <a href={partHref(come)}>{body}</a> : <span>{body}</span>}</td>;
    })}</tr>)}</tbody></table></div>
    {p.news.length > 0 && <section className="px-sec px-gap"><h2>What happened</h2><News n={10} /></section>}</>;
}
function News({ n }: { n: number }) {
  const p = useP(), l = [...p.news].reverse().sort((a, b) => b.day.localeCompare(a.day) || Number(b.kind !== 'plain') - Number(a.kind !== 'plain')).slice(0, n);
  return <ul className="card px-news">{l.map((x, i) => <li key={i}><i className={`dot-${x.kind}`} /><small>{d1(x.day)}</small>{x.work ? <a href={caseHref(x.work)}>{x.text}</a> : <span>{x.text}</span>}</li>)}</ul>;
}

function Needs() {
  const p = useP(), { me, state } = useApp(), all = p.work.filter((w) => w.status === 'needs_you'), mine = all.filter((w) => w.approver === me.id), other = all.filter((w) => w.approver !== me.id);
  return <><Head title="Approval required" text={`For ${me.name}, ${me.role}. The agent has asked everybody and compared all ways. You decide.`} />
    <Queue groups={[['', mine]]} empty="Nothing needs you right now." />
    {other.length > 0 && <section className="px-sec"><h2>For {[...new Set(other.map((w) => state.people.find((x) => x.id === w.approver)?.name))].join(', ')}</h2><Queue groups={[['', other]]} /></section>}</>;
}

/** The person answers as the supplier, in their own words. */
export function PlayBox({ only }: { only?: Work }) {
  const p = useP(), { run } = useApp(), [text, setText] = useState(''), [busy, setBusy] = useState(false), [read, setRead] = useState<{ sure: boolean; text: string; said: string } | null>(null);
  const heard = read && <p className={`nt ${read.sure ? 'ok' : 'am'}`} role="status">You wrote “{read.said}” <b>{read.text}</b></p>;
  const list = (only ? [only] : p.work).flatMap((w) => w.asks.filter((a) => a.sent && !a.answered && ['supply', 'source', 'replace'].includes(a.what)).map((a) => ({ w, a }))), [chosen, setChosen] = useState(''), now = list.find((x) => x.a.id === chosen) ?? list[0];
  if (!now) return heard ? heard : only ? null : <p className="nt">You play the suppliers. When the agent asks one, you can answer here.</p>;
  const po = p.deliveries.find((d) => d.id === now.a.ref)?.po;
  const send = async () => { setBusy(true); await run(async () => { const a = await post<Answer>('p/reply', { id: now.w.id, ask: now.a.id, text }), unit = unitOf(p, now.w.part); setText('');
    setRead({ sure: a.lots.length > 0 || a.no, text: a.lots.length ? `${a.lots.map((l) => `${num(l.qty)} ${unit} on ${d1(l.date)}`).join(', ')} counts.${a.unclear ? ` ${a.unclear}` : ''}` : a.no ? 'They cannot supply it.' : a.payment ? 'They wait for a payment. Nothing is counted yet.' : `${a.unclear} Nothing is counted, and it asks again.`, said: text }); }); setBusy(false); };
  return <div className="fx px-play"><h2>You are {now.a.person}, {now.a.to}</h2>{heard}
    {list.length > 1 && <select aria-label="Who do you play" value={now.a.id} onChange={(e) => setChosen(e.target.value)}>{list.map((x) => <option key={x.a.id} value={x.a.id}>{x.a.to}, {x.w.title}</option>)}</select>}
    <p className="so">The agent asked for {now.a.qty.toLocaleString('en-IN')} {unitOf(p, now.w.part)} of {nameOf(p, now.w.part)}{po ? `, ${po}` : ''}. Answer in Hindi, Hinglish or English.</p>
    <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: aadha kal nikal jayega, baaki 2 Jan ko" />
    <div className="ac"><button className="b p" disabled={busy || text.trim().length < 2} onClick={send}>Send as {now.a.person.split(' ')[0]}</button></div></div>;
}

/* ---------- What it may do ---------- */
function Limits() {
  const p = useP(), { me, state, run } = useApp(), [value, setValue] = useState(String(p.limit)), may = me.id === 'arun' || me.limit === null, head = state.people.find((x) => x.id === 'arun')!;
  const row = (what: string, how: string, who: string) => <tr key={what}><td>{what}</td><td>{how}</td><td>{who}</td></tr>;
  return <><Head title="What it may do" text="The agents do the routine alone. Money and changes of the plan need a person." />
    <div className="set"><div className="card"><h2>Limit for doing it alone</h2><div className="ln"><div><b>Extra cost for one shortage</b><small>Above this it asks. Buying and changing the production plan always need a person.</small></div><div className="un"><label className="num"><span>₹</span><input type="number" min="0" aria-label="Extra cost the agent may decide alone" value={value} disabled={!may} onChange={(e) => setValue(e.target.value)} /></label><button className="b" disabled={!may || Number(value) === p.limit || value === ''} onClick={() => run(() => post('p/limit', { limit: Number(value), user: me.id }), 'Saved.')}>Save</button></div></div></div>
      <div className="card"><h2>Who decides what</h2><table className="t"><thead><tr><th>Step</th><th>Rule</th><th>Decides</th></tr></thead><tbody>
        {row('Ask suppliers, remind them, call them', 'Always', 'The agent')}{row('Write the promised dates into the ERP', 'Always', 'The agent')}{row(p.lines.some((l) => l.plant !== p.lines[0].plant) ? 'Bring stock from the other plant, own vehicle' : 'Send our own vehicle to a supplier', `Up to ${inr(p.limit)} extra cost`, 'The agent')}{row('Place a purchase order', `Up to ${inr(head.limit ?? 0)}`, head.name)}{row('Change the production plan', 'After Planning has agreed', head.name)}{row('Orders above that, or a line that cannot be saved', 'Always', state.people.find((x) => x.limit === null)?.name ?? 'CFO')}{row('Buy from a source the customer has not approved', 'Never', 'Nobody in this app')}{row('Pay a supplier', 'Never. It only asks Accounts for the day', 'Accounts')}
      </tbody></table></div>
      <div className="card"><h2>Which agent may do what</h2><table className="t px-who"><thead><tr><th>Agent</th><th>May</th><th>May never</th></tr></thead><tbody>{TEAM.map((m) => <tr key={m.key}><td><a href={agentHref(m.key)}>{m.role}</a></td><td>{m.may.join('. ')}</td><td>{m.never.join('. ')}</td></tr>)}</tbody></table></div></div></>;
}
