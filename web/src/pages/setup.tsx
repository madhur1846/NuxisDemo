import { useCallback, useEffect, useState } from 'react';
import type { Action, AuditRow, Item, Mode, Rules } from '../../../shared/types.ts';
import { get, href, inr, JOB_KEYS, JOBS, needs, post, time, useApp, useChanges } from '../api.ts';
import { EnginePicker } from '../Top.tsx';
import { Box, ItemTable } from '../ui.tsx';

export function Control() {
  const { state, me, run } = useApp();
  const { ai } = state;
  const allowed = me.id === 'sanjay' || me.limit === null;
  const on = JOB_KEYS.some((j) => state.running[j]) && !state.paused;
  return (
    <div className="set">
      <div className="hd"><div><h1>AI control</h1><p>What the agents may do alone, what needs a person, and what they can never do.</p></div>
        <button className="b" disabled={!on && !state.paused} onClick={() => run(() => post('pause', { on: !state.paused, user: me.id }), state.paused ? 'The agents go on.' : 'All agents stopped at their next step.')}>{state.paused ? 'Let the agents go on' : 'Pause all agents'}</button></div>
      {!allowed && <p className="nt">Only the CFO and the IT administrator can change these. Switch the person at the top right to try it.</p>}
      <section className="card"><h2>Permissions</h2>
      {state.permissions.map((p) => (
        <div className="ln" key={p.key}><span><b>{p.label}</b><small>{p.help}</small></span>
          <span className="seg" role="group" aria-label={p.label}>{(['auto', 'ask', 'off'] as Mode[]).map((m) => <button key={m} aria-pressed={p.mode === m} disabled={p.locked || !allowed} onClick={() => run(() => post('permission', { key: p.key, mode: m, user: me.id }))}>{{ auto: 'By itself', ask: 'After approval', off: 'Off' }[m]}</button>)}</span></div>
      ))}
      <p className="so ft">A change counts for the next item the agent finishes.</p></section>
      <section className="card"><h2>Limits</h2><Limits rules={state.rules} allowed={allowed} /></section>
      <section className="card"><h2>The AI</h2>
      <div className="ln"><span><b>Who does the reading</b><small>{{ saved: 'Demo answers, prepared before on the same files. Free. You can still check one item live from its page.', qwen: `Qwen (${ai.qwenModel}) on this computer. Free, for testing. It makes more mistakes than Claude, so check the amounts.`, claude: `Claude (${ai.model}) reads every item that needs it. A full run costs about $1.50.` }[ai.engine]}</small></span><EnginePicker light /></div>
      {ai.hasKey ? <SpendLimit key={ai.spendLimit} value={ai.spendLimit} allowed={allowed} /> : <p className="nt am">There is no Claude API key yet. Paste it after ANTHROPIC_API_KEY= in the .env file and start the demo again.</p>}
      {ai.lastError && <div className="ln"><span><b>Last problem{ai.engine === 'saved' ? '' : `, ${ai.engine === 'qwen' ? 'Qwen' : 'Claude'}`}</b><small>{ai.lastError}</small></span></div>}
      <dl><div><dt>Calls to Claude</dt><dd>{ai.calls}</dd></div><div><dt>Tokens read and written</dt><dd>{((ai.tokensIn + ai.tokensOut) / 1000).toFixed(0)}k</dd></div><div><dt>Estimated cost</dt><dd>${ai.cost.toFixed(2)}</dd></div></dl></section>
    </div>
  );
}

/** A number with its unit inside the field, so every field has the same width and the same right edge. */
function Num({ before = '', after = '', value, off, set }: { before?: string; after?: string; value: string; off: boolean; set: (v: string) => void }) {
  const [typing, setTyping] = useState(false);
  return <span className="num" data-off={off || undefined}>{before}<input inputMode="decimal" disabled={off} value={typing || !value ? value : Number(value).toLocaleString('en-IN', { maximumFractionDigits: 4 })} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(e) => { if (/^\d*\.?\d*$/.test(e.target.value)) set(e.target.value); }} />{after}</span>;
}

function SpendLimit({ value, allowed }: { value: number; allowed: boolean }) {
  const { me, run } = useApp();
  const [v, setV] = useState(String(value));
  return <label className="ln"><span><b>Spending limit</b><small>Claude stops by itself when the estimated cost since the first start reaches this.</small></span><span className="un">{Number(v) !== value && <button className="b" onClick={() => run(() => post('ai', { user: me.id, limit: Number(v) }), 'Spending limit saved')}>Save</button>}<Num before="$" off={!allowed} value={v} set={setV} /></span></label>;
}

function Limits({ rules, allowed }: { rules: Rules; allowed: boolean }) {
  const { me, run } = useApp();
  const [v, setV] = useState<Record<keyof Rules, string>>(() => Object.fromEntries(Object.entries(rules).map(([k, n]) => [k, String(n)])) as Record<keyof Rules, string>);
  const dirty = (Object.keys(rules) as (keyof Rules)[]).some((k) => Number(v[k]) !== rules[k]);
  const field = (k: keyof Rules, name: string, help: string, unit: string) => <label className="ln"><span><b>{name}</b><small>{help}</small></span><Num before={unit === '₹' ? unit : ''} after={unit === '₹' ? '' : unit} off={!allowed} value={v[k]} set={(x) => setV({ ...v, [k]: x })} /></label>;
  return <>{field('autoLimit', 'Largest amount the agent may act on alone', 'Above this, a person always decides, even if the permission says “By itself”.', '₹')}{field('qtyPct', 'Weighing difference that is fine', 'Bills within this difference pass without a question.', '%')}{field('roundOff', 'Rounding difference that is fine', 'Per bill.', '₹')}{field('msmeDays', 'Longest payment days for micro and small suppliers', 'The law allows at most 45 days.', 'days')}
    {dirty && <div className="ac ft"><button className="b p" onClick={() => run(() => post('rules', { user: me.id, ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(x)])) }), 'Limits saved')}>Save limits</button><button className="b" onClick={() => setV(Object.fromEntries(Object.entries(rules).map(([k, n]) => [k, String(n)])) as typeof v)}>Cancel</button></div>}</>;
}

const LINKS: [string, string, string, string][] = [
  ['ERP (Dynamics 365 or any other)', 'erp/', 'Orders, receipts, bills, price lists, ledger', 'Read access, then approved changes'],
  ['Purchase and accounts mailbox', 'mailbox/', 'Emails with prices, approvals and questions', 'Access to two shared mailboxes'],
  ['Incoming bills and statements', 'inbox/', 'New files, picked up within seconds', 'A shared folder or a mailbox rule'],
  ['Contracts', 'contracts/', 'Rate contracts, quotations, addenda', 'A shared folder'],
  ['Stores and Quality', 'stores/|quality/', 'Signed receipts and quality reports', 'A shared folder or the quality system'],
  ['Bank statement', 'bank/', 'Payments that left the bank. Read only', 'Statement export'],
  ['Tally (suppliers’ ledgers)', 'statements/|inbox/statements/', 'Statements that suppliers export from their own books', 'Statements by email, as today'],
  ['GST portal', 'gst/', 'GSTR-2B for November and the GST IMS list for December', 'Monthly download'],
];
export function Connections() {
  const [files, setFiles] = useState<{ path: string }[]>([]);
  useEffect(() => { get<typeof files>('/api/files').then(setFiles).catch(() => {}); }, []);
  return (
    <div className="set">
      <div className="hd"><div><h1>Connections</h1><p>In this demo each system is a folder with sample files on this computer. No real system is connected.</p></div></div>
      <div className="tw card"><table className="t fixed"><colgroup><col style={{ width: '24%' }} /><col style={{ width: '30%' }} /><col style={{ width: '24%' }} /><col /></colgroup><thead><tr><th>System</th><th>What the agent reads</th><th>Folder in this demo</th><th>What we would need for a test</th></tr></thead>
        <tbody>{LINKS.map(([n, dir, what, need]) => <tr key={n}><td><b style={{ fontWeight: 500 }}>{n}</b></td><td>{what}</td><td>{dir.split('|').map((d) => `data/${d}`).join(', ')}<small>{files.filter((f) => dir.split('|').some((d) => f.path.startsWith(d))).length} file{files.filter((f) => dir.split("|").some((d) => f.path.startsWith(d))).length === 1 ? "" : "s"}</small></td><td>{need}</td></tr>)}</tbody></table></div>
      <section className="card"><h2>Where approved work goes</h2>
      <p className="ft">Messages are saved as text files in the outbox folder. ERP changes are added to outbox/erp_changes.csv. Nothing is sent, nothing is paid.</p></section>
    </div>
  );
}

export function People() {
  const { state, me, setMe } = useApp();
  return (
    <div className="set"><div className="hd"><div><h1>People</h1><p>Who decides what. Anything above a person’s limit goes to the CFO.</p></div></div>
      <div className="tw card"><table className="t fixed"><colgroup><col style={{ width: '24%' }} /><col style={{ width: '36%' }} /><col style={{ width: 130 }} /><col /></colgroup><thead><tr><th>Name</th><th>Decides</th><th className="n">Limit</th><th /></tr></thead>
        <tbody>{state.people.map((p) => <tr key={p.id}><td><b style={{ fontWeight: 500 }}>{p.name}</b><small>{p.role}</small></td><td>{p.decides.map((j) => JOBS[j].name).join(', ') || 'Permissions and connections'}{p.limit === null ? ', and everything above a limit' : ''}</td><td className="n">{p.limit === null ? 'No limit' : p.limit ? inr(p.limit) : ''}</td><td className="n">{p.id === me.id ? <span className="so">You are viewing as {p.name.split(' ')[0]}</span> : <button className="lk" onClick={() => setMe(p.id)}>View as</button>}</td></tr>)}</tbody></table></div></div>
  );
}

export function Audit() {
  const [data, setData] = useState<{ rows: AuditRow[]; check: { ok: boolean; rows: number; brokenAt: number } } | null>(null);
  const [q, setQ] = useState(''), [open, setOpen] = useState(0), { state } = useApp();
  const load = useCallback(() => { get<NonNullable<typeof data>>('/api/audit').then(setData).catch(() => {}); }, []);
  useEffect(load, [load]);
  useChanges(load);
  if (!data) return null;
  const row = data.rows.find((r) => r.id === open);
  const rows = data.rows.filter((r) => `${r.who} ${r.what} ${r.item} ${r.more}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <><div className="hd"><div><h1>Audit log</h1><p>Every step by an agent or a person. Each line is sealed with the one before it, so a later change shows.</p></div>
      <span className={`s ${data.check.ok ? 'fin' : 'failed'}`}>{data.check.ok ? `All ${data.check.rows} lines are untouched` : `Line ${data.check.brokenAt} was changed`}</span></div>
      <div className="flt"><input type="search" placeholder="Filter the log" aria-label="Filter the log" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="tw card"><table className="t log"><colgroup><col style={{ width: 98 }} /><col style={{ width: 208 }} /><col style={{ width: '27%' }} /><col style={{ width: 96 }} /><col /><col style={{ width: 116 }} /></colgroup><thead><tr><th>Time</th><th>Who</th><th>What</th><th>Item</th><th>Details</th><th>Seal</th></tr></thead>
        <tbody>{rows.slice(0, 300).map((r) => <tr key={r.id} onClick={() => setOpen(r.id)}><td className="nw">{time(r.at)}</td><td>{r.who}</td><td><button className="lk">{r.what}</button></td><td>{r.item}</td><td>{r.more}</td><td className="hash">{r.hash.slice(0, 10)}</td></tr>)}</tbody></table></div>{row && <LogBox r={row} before={data.rows[data.rows.indexOf(row) + 1]?.hash ?? ''} item={state.items.find((i) => i.ref === row.item)} close={() => setOpen(0)} />}</>
  );
}
/** One line of the log with everything that belongs to it. */
function LogBox({ r, before, item, close }: { r: AuditRow; before: string; item?: Item; close: () => void }) {
  return <Box close={close}><h1>{r.what}</h1><p className="so">{r.who}, {new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</p>
    <dl className="kv">{r.more && <><dt>Details</dt><dd>{r.more}</dd></>}{item ? <><dt>Item</dt><dd>{item.ref}, {item.party}{item.amount ? `, ${inr(item.amount)}` : ''}</dd><dt>Why it is here</dt><dd>{item.reason}</dd>{item.headline && <><dt>Result</dt><dd>{item.headline}</dd></>}</> : r.item && <><dt>About</dt><dd>{r.item}</dd></>}<dt>Seal of this line</dt><dd className="hash">{r.hash}</dd><dt>Seal of the line before</dt><dd className="hash">{before || 'This is the first line'}</dd></dl>
    <div className="ac">{item && <a className="b p" href={href(item.id)}>Open the case</a>}<button className="b" onClick={close}>Close</button></div></Box>;
}

export function Results() {
  const { items, job } = useApp();
  const [actions, setActions] = useState<(Action & { item: string })[]>([]);
  const load = useCallback(() => { get<typeof actions>('/api/actions').then(setActions).catch(() => {}); }, []);
  useEffect(load, [load]);
  useChanges(load);
  const ids = new Set(items.map((i) => i.id)), checked = items.filter((i) => !['new', 'working'].includes(i.status)), alone = checked.filter((i) => i.status === 'done' && i.decided_by === 'Agent');
  const sum = (kind: Action['kind'], status?: string) => actions.filter((a) => ids.has(a.item) && a.kind === kind && a.status !== 'skipped' && (!status || a.status === status)).reduce((t, a) => t + a.amount, 0);
  const avg = (l: Item[]) => (l.length ? `${Math.round(l.reduce((t, i) => t + i.seconds, 0) / l.length)} s` : '');
  if (!checked.length) return <div className="empty"><h1>No results yet.</h1><p>Start the agent on the Overview page. The numbers fill in as they work.</p></div>;
  const biggest = items.filter((i) => needs(i) || (i.status === 'done' && i.decided_by !== 'Agent')).sort((a, b) => b.amount - a.amount).slice(0, 6);
  return (
    <><div className="hd"><div><h1>Results, {JOBS[job].name}</h1><p>Counted from this demo run on sample data. Not a promise for your numbers.</p></div></div>
      <div className="fig card"><div><b>{alone.length} of {checked.length}</b><span>Finished without a person</span></div><div><b>{avg(checked)}</b><span>Average for one {JOBS[job].one}</span></div><div><b>{inr(sum('claim_money'))}</b><span>Money to ask back</span></div><div><b>{inr(sum('claim_money', 'done'))}</b><span>Of this, approved</span></div>{sum('reject_bill') > 0 && <div><b>{inr(sum('reject_bill'))}</b><span>Duplicate bills stopped</span></div>}</div>
      <h2>Largest items that needed a person</h2><ItemTable items={biggest} empty="None yet." /></>
  );
}
