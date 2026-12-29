// The AI Sales Executive: from an enquiry to a checked quotation and its follow-up. It opens from the drop-down at the top.
import { useCallback, useEffect, useState } from 'react';
import { STEAM, type OldQ, type SCase, type SState } from '../../../shared/sales.ts';
import type { AuditRow } from '../../../shared/types.ts';
import { get, inr, post, useApp, useChanges } from '../api.ts';
import { Box, Icon } from '../ui.tsx';
import { d1, dayName } from '../purchase/kit.tsx';
import { Flow } from './Flow.tsx';
import { LIVE, SContext, Sim, sHref, standOf, sumsOf, useS } from './kit.tsx';
import '../purchase/purchase.css';
import './sales.css';
export { useSales } from './kit.tsx';

const mineOf = (s: SState | null, me: string) => s?.cases.filter((c) => c.approver === me).length ?? 0;
export function SalesNav({ at, state, me }: { at: string; state: SState | null; me: string }) {
  const here = at.split('/')[0] || 'list', link = (key: string, name: string, icon: string, count?: number) => <a key={key} href={`#/s${key === 'list' ? '' : `/${key}`}`} aria-current={here === key || (key === 'list' && here === 'case') ? 'page' : undefined}><Icon name={icon} />{name}{count ? <b>{count}</b> : null}</a>;
  return <><div>{link('list', 'Work list', 'all')}{link('live', 'Live agent', 'live')}{link('needs', 'Approval required', 'needs', mineOf(state, me))}</div>
    <div><h2>The team</h2>{STEAM.map((m) => <a key={m.key} href={`#/s/agent/${m.key}`} aria-current={at === `agent/${m.key}` ? 'page' : undefined}><Icon name={m.icon} />{m.role}</a>)}</div>
    <div><h2>Quotations</h2>{link('follow', 'Follow-ups', 'today')}{link('old', 'Old quotations', 'back2')}{link('prices', 'Price list', 'box')}</div>
    <div><h2>Set up</h2>{link('limits', 'What it may do', 'control')}{link('audit', 'Audit log', 'audit')}</div></>;
}
export function Sales({ path, state, error }: { path: string; state: SState | null; error: string }) {
  if (!state) return error ? <div className="px"><h1>The team cannot start</h1><p className="err" role="alert">{error}</p></div> : null;
  const [page = '', a = ''] = path.split('/'), c = page === 'live' ? state.cases.find((x) => x.id === LIVE) : page === 'case' ? state.cases.find((x) => x.id === a) : undefined;
  if (c) return <SContext value={state}><Flow key={`${c.id}-${state.run}`} c={c} live={page === 'live'} /></SContext>;
  return <SContext value={state}><div className="px">{page === 'case' ? <><h1>This enquiry is not here</h1><p className="so">The demo may have been reset. <a href="#/s">Back to the work list</a></p></> : page === 'needs' ? <Needs /> : page === 'agent' ? <Agent at={a} /> : page === 'follow' ? <Follows /> : page === 'old' ? <Old /> : page === 'prices' ? <Prices /> : page === 'limits' ? <Limits /> : page === 'audit' ? <Log /> : <List />}</div></SContext>;
}
const Head = ({ title, text, children, sim }: { title: string; text?: string; children?: React.ReactNode; sim?: boolean }) => <div className="hd"><div><h1>{title}{sim && <Sim />}</h1>{text && <p>{text}</p>}</div>{children}</div>;

/* ---------- the work list ---------- */
function Queue({ groups, empty }: { groups: [string, SCase[]][]; empty: string }) {
  const s = useS(), show = groups.filter(([, l]) => l.length); if (!show.length) return <p className="card none">{empty}</p>;
  return <div className="tw card"><table className="t rows px-queue"><colgroup><col style={{ width: '25%' }} /><col style={{ width: '27%' }} /><col style={{ width: '15%' }} /><col /><col style={{ width: 172 }} /></colgroup><thead><tr><th>Enquiry</th><th>What happened</th><th>Waits for</th><th>Next step</th><th>Status</th></tr></thead>
    {show.map(([name, l]) => <tbody key={name}>{groups.length > 1 && <tr className="px-g"><th colSpan={5}>{name}</th></tr>}{l.map((c) => { const x = standOf(s, c); return <tr key={c.id} onClick={() => { location.hash = sHref(c.id); }}><td><i><Icon name="mail" size={17} /></i><a href={sHref(c.id)} onClick={(e) => e.stopPropagation()}>{c.customer}</a><small>{c.id}, {c.subject}</small></td><td>{x.what}</td><td className={c.approver ? 'px-b' : ''}>{x.waits}</td><td>{x.next}</td><td><span className={`s ${x.cls}`}>{x.text}</span></td></tr>; })}</tbody>)}</table></div>;
}
function List() {
  const s = useS(), [add, setAdd] = useState(false), done = s.cases.filter((c) => ['won', 'closed'].includes(c.phase)), yes = s.cases.filter((c) => c.approver), rest = s.cases.filter((c) => !c.approver && !done.includes(c));
  const sent = s.cases.filter((c) => c.phase === 'sent'), open = s.open.reduce((a, o) => a + o.value, 0) + sent.reduce((a, c) => a + sumsOf(s, c).t.total, 0), old = s.old.filter((o) => o.advice === 'write' && !o.done);
  return <><div className="hd"><div><h1>AI Sales Executive<Sim /></h1><p className="px-now"><b>{dayName(s.day)}, {d1(s.day)}</b><span>{yes.length ? `${yes.length} ${yes.length === 1 ? 'enquiry needs' : 'enquiries need'} a yes.` : 'Nothing needs a yes now.'}</span></p></div><button className="b p" onClick={() => setAdd(true)}>New enquiry</button></div>
    <Queue groups={[['Needs a yes', yes], ['Open', rest], ['Closed', done]]} empty="No enquiry is here." />
    <section className="px-sec px-gap"><h2>Is any quotation forgotten?</h2><div className="sx-tiles"><a href="#/s/follow"><b>{s.open.length + sent.length}</b><span>quotations wait for an answer, {inr(open)}</span></a><a href="#/s/follow"><b>{s.open.filter((o) => !o.next).length}</b><span>of them have no next step</span></a><a href="#/s/old"><b>{old.length}</b><span>old quotations are worth a message, {inr(old.reduce((a, o) => a + o.value, 0))}</span></a></div></section>
    {add && <Add close={() => setAdd(false)} />}</>;
}
function Add({ close }: { close: () => void }) {
  const { run, state } = useApp(), [who, setWho] = useState(''), [text, set] = useState(''), [busy, setBusy] = useState(false);
  return <Box close={close} keep><h1>New enquiry</h1><p className="so">Paste an email, or write one. {state.ai.engine === 'saved' ? 'In Demo mode it is read with fixed rules, so plain English works best.' : 'The chosen AI reads it. Do not paste real customer data.'}</p><div className="ff one sx-gap"><label><span>Customer</span><input value={who} onChange={(e) => setWho(e.target.value)} placeholder="Name of the company" /></label><label><span>Email</span><textarea rows={9} value={text} onChange={(e) => set(e.target.value)} placeholder="We need 50 nylon castors, 125 mm, swivel ..." /></label></div>
    <div className="ac"><button className="b p" disabled={busy || text.trim().length < 10} onClick={async () => { setBusy(true); let id = ''; const ok = await run(async () => { id = (await post<{ id: string }>('s/new', { customer: who, text })).id; }); setBusy(false); if (ok) { close(); location.hash = sHref(id); } }}>{busy ? 'The agent reads it' : 'Give it to the agent'}</button><button className="b" onClick={close}>Cancel</button></div></Box>;
}
function Needs() {
  const s = useS(), { me } = useApp(), all = s.cases.filter((c) => c.approver), mine = all.filter((c) => c.approver === me.id), other = all.filter((c) => c.approver !== me.id);
  return <><Head title="Approval required" text={`For ${me.name}, ${me.role}. The agent has prepared everything. You decide.`} /><Queue groups={[['', mine]]} empty="Nothing needs you right now." />{other.length > 0 && <section className="px-sec"><h2>For others in the team</h2><Queue groups={[['', other]]} empty="" /></section>}</>;
}

/* ---------- the agents ---------- */
function Agent({ at }: { at: string }) {
  const s = useS(), m = STEAM.find((x) => x.key === at) ?? STEAM[0], did = s.cases.flatMap((c) => c.steps.map((x, i) => ({ x, c, i }))).filter(({ x }) => x.who === m.role).reverse().sort((a, b) => b.x.day.localeCompare(a.x.day) || b.x.at.localeCompare(a.x.at));
  return <><Head title={m.role} text={m.goal} /><div className="sx-ag"><section><h2>Its job</h2><ol className="card px-does">{m.does.map((t, i) => <li key={t}><i>{i + 1}</i><span>{t}</span></li>)}</ol><h2 className="gap">Its rights</h2><div className="card px-rights"><div><b>It may</b><ul>{m.may.map((t) => <li key={t}><Icon name="check" size={16} />{t}</li>)}</ul></div><div className="no"><b>It may never</b><ul>{m.never.map((t) => <li key={t}><Icon name="close" size={16} />{t}</li>)}</ul></div></div></section>
    <section><h2>What it did</h2><Steps list={did.map(({ x, c, i }) => ({ id: `${c.id}${i}`, at: x.at, text: x.text, sub: `${c.customer}, ${d1(x.day)}`, detail: x.detail, href: sHref(c.id) }))} /></section></div></>;
}
interface Line { id: string; at: string; text: string; sub: string; detail: string; href?: string; more?: string }
/** A click on a line shows exactly what was done. */
function Steps({ list }: { list: Line[] }) {
  if (!list.length) return <p className="card none">Nothing yet. When it does something, you see it here.</p>;
  return <ul className="card sx-steps">{list.map((l) => <li key={l.id}><details><summary><small>{l.at}</small><span>{l.text}<small>{l.sub}</small></span></summary><div><p>{l.detail || 'No more details.'}</p>{l.more && <small>{l.more}</small>}{l.href && <a href={l.href}>Open the enquiry</a>}</div></details></li>)}</ul>;
}

/* ---------- quotations ---------- */
function Follows() {
  const s = useS(), rows = [...s.cases.filter((c) => ['sent', 'later'].includes(c.phase)).map((c) => ({ id: c.quote!.no, customer: c.customer, item: `${c.quote!.qty} × ${c.quote!.code}`, value: sumsOf(s, c).t.total, sent: c.sentOn, done: c.plan.filter((x) => x.sent).length, next: c.phase === 'later' ? c.remind : c.plan.find((x) => !x.sent)?.day ?? '', last: c.heard?.means ?? 'No answer yet', href: sHref(c.id) })), ...s.open.map((o) => ({ ...o, href: '' }))].sort((a, b) => (a.next || '0').localeCompare(b.next || '0'));
  return <><Head title="Follow-ups" text="Every quotation that waits for an answer, with its next step. When the customer answers, the reminders stop." />
    <div className="tw card"><table className="t sx-tab"><thead><tr><th>Quotation</th><th>For</th><th className="n">Value</th><th>Sent</th><th>Reminders</th><th>Last word</th><th>Next step</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id}><td>{r.href ? <a href={r.href}>{r.id}</a> : <b>{r.id}</b>}<small>{r.customer}</small></td><td>{r.item}</td><td className="n">{inr(r.value)}</td><td className="nw">{d1(r.sent)}</td><td><span className="sx-dots" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className={i < r.done ? 'on' : ''} />)}</span>{r.done} of 3</td><td>{r.last}</td><td>{r.next ? <><b>{d1(r.next)}</b><small>{dayName(r.next)}</small></> : <b className="rd">Call them</b>}</td></tr>)}</tbody></table></div></>;
}
function Old() {
  const s = useS(), [open, setOpen] = useState<OldQ | null>(null), groups: [string, OldQ[]][] = [['Worth a message', s.old.filter((o) => o.advice === 'write')], ['Wait', s.old.filter((o) => o.advice === 'wait')], ['Leave alone', s.old.filter((o) => o.advice === 'leave')]];
  return <><Head title="Old quotations" text="The agent reads the last message of each old quotation and finds the ones that may still become an order." />
    <div className="tw card"><table className="t sx-tab"><thead><tr><th>Quotation</th><th>For</th><th className="n">Value</th><th>Last word</th><th>What the agent says</th><th /></tr></thead>{groups.map(([name, l]) => <tbody key={name}><tr className="sx-g"><th colSpan={6}>{name}</th></tr>{l.map((o) => <tr key={o.id}><td><b>{o.id}</b><small>{o.customer}</small></td><td>{o.item}</td><td className="n">{inr(o.value)}</td><td>{o.last}<small>{d1(o.lastOn)}</small></td><td>{o.why}</td><td className="n">{o.advice === 'write' && (o.done ? <span className="sx-yes"><Icon name="check" size={15} />Sent</span> : <button className="b" onClick={() => setOpen(o)}>See the message</button>)}</td></tr>)}</tbody>)}</table></div>{open && <OldBox o={open} close={() => setOpen(null)} />}</>;
}
function OldBox({ o, close }: { o: OldQ; close: () => void }) {
  const { run, me } = useApp(), [text, set] = useState(o.draft), may = me.id !== 'anil';
  return <Box close={close} keep><h1>Message to {o.customer}</h1><p className="so">{o.why}. The old price is not promised again.</p><textarea className="sx-t sx-gap" rows={11} aria-label="Message" value={text} onChange={(e) => set(e.target.value)} /><div className="ac">{may ? <button className="b p" disabled={!text.trim()} onClick={async () => { if (await run(() => post('s/old', { id: o.id, user: me.id, text }), 'Approved. The message is sent.')) close(); }}>Approve and send</button> : <span className="so">The sales team decides this.</span>}<button className="b" onClick={close}>Cancel</button></div></Box>;
}
function Prices() {
  const s = useS();
  return <><Head title="Price list" text="The agent takes every rate and load from here. It never makes up a price." /><div className="tw card"><table className="t sx-tab"><thead><tr><th>Castor</th><th>Wheel</th><th>Type</th><th>Brake</th><th className="n">Carries</th><th className="n">Heat up to</th><th className="n">In stock</th><th className="n">Rate</th></tr></thead><tbody>{s.skus.map((k) => <tr key={k.code}><td><b>{k.code}</b></td><td>{k.dia} mm {k.mat}</td><td>{k.type}, {k.fit}</td><td>{k.brake === 'yes' ? 'Yes' : 'No'}</td><td className="n">{k.load} kg</td><td className="n">{k.temp} °C</td><td className="n">{k.stock}</td><td className="n">{inr(k.rate)}</td></tr>)}</tbody></table></div></>;
}
function Limits() {
  const s = useS(), [a, b, e] = s.people, rows: [string, string, string][] = [['Read an enquiry, find what is missing, write drafts', 'Always', 'The agent'], ['Send reminders', 'Only those approved with the quotation', 'The agent'], ['Send questions to a customer', 'After a yes', a.name], ['Send a quotation', `Up to ${a.max}% discount`, a.name], ['Send a quotation', `From ${a.max}% to ${b.max}% discount`, b.name], ['Give more discount', 'Never in this app', 'Nobody'], ['Allow a castor for heat, vehicles or rough floors', 'Always', e.name], ['Change a rate in the price list', 'Never', 'Nobody in this app'], ['Write to a customer who said stop', 'Never', 'Nobody']];
  return <><Head title="What it may do" text="The agent prepares the work. A person decides what a customer gets." /><div className="tw card"><table className="t sx-tab"><thead><tr><th>Step</th><th>Rule</th><th>Decides</th></tr></thead><tbody>{rows.map((r) => <tr key={r[0] + r[1]}><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td></tr>)}</tbody></table></div></>;
}
function Log() {
  const [d, set] = useState<{ rows: AuditRow[]; check: { ok: boolean; rows: number } } | null>(null), load = useCallback(() => { get<typeof d>('/api/s/audit').then(set).catch(() => {}); }, []); useEffect(load, [load]); useChanges(load);
  return <><Head title="Audit log" text="Everything the agents and the people did, newest first. Click a line to see exactly what was done.">{d && <span className={`s ${d.check.ok ? 'fin' : 'failed'}`}>{d.check.ok ? 'No line was changed' : 'A line was changed'}</span>}</Head>{d && <Steps list={d.rows.map((r) => ({ id: String(r.id), at: r.ref!.split(' ').at(-1)!, text: `${r.who}: ${r.what[0].toLowerCase()}${r.what.slice(1)}`, sub: r.item, detail: r.more, more: `Seal ${r.hash.slice(0, 16)}` }))} />}</>;
}
