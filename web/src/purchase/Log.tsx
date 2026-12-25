// The audit log. Right: every line, newest first. Left: the line that was clicked, with the exact email, count or order,
// what it was based on, what it changed, and why it was allowed.
import { useCallback, useEffect, useState } from 'react';
import type { PState, WStep, Work } from '../../../shared/purchase.ts';
import { isCheck } from '../../../shared/live.ts';
import type { AuditRow } from '../../../shared/types.ts';
import { get, inr, useChanges } from '../api.ts';
import { Icon, Tabs } from '../ui.tsx';
import { caseHref, d1, dayName, num, unitOf, useP, wd } from './kit.tsx';
import { StepView } from './Steps.tsx';
import { member } from './Team.tsx';

type Row = AuditRow & { before: string };
interface Line { r: Row; day: string; at: string; w?: Work; s?: WStep; n: number; kind: 'agent' | 'person' | 'demo' }
const read = (p: PState, r: Row): Line => {
  const [, id, n, ...rest] = r.ref!.split(':'), [day, at] = rest.join(':').split(' '), w = p.work.find((x) => x.id === id), s = n ? w?.steps[Number(n)] : undefined;
  return { r, day, at, w, s, n: n ? Number(n) : -1, kind: r.who === 'Demo control' ? 'demo' : member(r.who) || r.who === 'AI Purchase Executive' ? 'agent' : 'person' };
};

/** What the line was based on, what it changed outside, and why it was allowed. Read from the case, never guessed. */
function facts(p: PState, l: Line): [string, string][] {
  const { w, s, r } = l, t = r.what, yes = w?.steps.find((x) => x.who === 'Person' && /^Approved/.test(x.text)), way = w?.ways[w.pick], nothing = 'Nothing. It only read and calculated', po = t.match(/PO-\d+/)?.[0];
  const by = (used: string, changed: string, why: string): [string, string][] => [['Based on', used], ['What it changed', changed], ['Why it was allowed', why]];
  if (l.kind === 'demo') return [['What this is', 'Not part of the product. In the demo it lets in what suppliers, the ERP or the next day would bring']];
  if (!w) return l.kind === 'person' ? [['Who may do this', `${r.who} has the right in “What it may do”`]] : [];
  if (l.kind === 'person') {
    const checks = w.checks?.list;
    if (/^Approved$/.test(t)) return [...(way ? [['Extra cost', inr(way.cost)], ['Sales at risk without it', inr(w.before?.heldUp ?? 0)]] as [string, string][] : []), ...(checks ? [['Checked before', `${checks.filter((c) => c.ok).length} of ${checks.length} points right, by the Ordering agent`]] as [string, string][] : []), ['Why this person', `${r.who} is the one who decides this case`]];
    return [['What it changed', /^Told/.test(t) ? 'Nothing yet. The agent first shows what would change' : /^Did not/.test(t) ? 'Nothing. The old plan stays' : 'The plan was calculated again with it'], ...(way && /^Approved/.test(t) ? [['The plan now', `${way.chosen.map((c) => `${c.title}${c.qty ? `, ${num(c.qty)} ${unitOf(p, w.part)}` : ''}`).join('. ')}. Extra cost ${inr(way.cost)}`]] as [string, string][] : [])];
  }
  if (/^Order .* sent to/.test(t)) return by(yes ? `The plan ${w.approved_by} approved` : 'The approved plan', `One new order: ${r.more.replace(/\. Not accepted yet\.$/, '')}`, yes ? `${w.approved_by} said yes on ${d1(yes.day)}, ${yes.at}. Without a yes the server refuses an order` : 'Only after a yes');
  if (/^The ERP has taken/.test(t)) return by('The answer of the ERP, simulated', r.more.split('. ')[0], `${po} was approved and sent before`);
  if (/^Changed the date/.test(t)) return by('The day the supplier promised', `The delivery date: ${r.more}`, 'It may put the promised day into the ERP by itself');
  if (/^(Email|WhatsApp) to|^Called|^No reply yet/.test(t)) { const m = p.messages.find((x) => x.work === w.id && x.side === 'us' && x.day === l.day && x.at === l.at); return by(m && m.with !== w.supplier && w.kind === 'rescue' ? `The shortage of ${w.title.toLowerCase()}` : w.kind !== 'replace' && w.po ? `Open order ${w.po}` : w.title, `One ${m ? { phone: 'call', email: 'email', whatsapp: 'WhatsApp message', inside: 'message' }[m.how] : 'message'} to the supplier, simulated`, 'It may write to suppliers and call them by itself'); }
  if (/^Asked /.test(t)) return by(w.title, 'One question inside the company, simulated', 'It may ask colleagues by itself');
  if (/ answered$| accepted PO/.test(t)) return by('The words of the supplier, shown above', / accepted /.test(t) ? `${po} is now accepted` : `What the case knows: ${r.more}`, 'It may read answers. Only a clear amount and day count');
  if (/runs out|^The ERP (shows|does not show)/.test(t)) return by('Production plan, stock, open orders and what the suppliers wrote', nothing, 'It may read these records');
  if (/^Compared/.test(t)) return by(`${w.options.length} ways, with stock, prices and the promises of the suppliers`, nothing, 'It may make a plan. It may not order');
  if (isCheck(t)) return by(w.kind === 'orders' ? 'Every line of the order list' : 'The plan of the Shortage agent, added up again from the start', 'Nothing. It only checked', 'It must check before it may ask for a yes');
  if (/for approval$/.test(t)) return by('The plan that was checked', 'The case waits for a person', way ? `An order needs a yes, whatever it costs` : 'A person has to decide');
  if (/\bleft\b|arrived|^Quality /.test(t)) return by('The report of the day, simulated', /^Quality passed/.test(t) ? 'The goods count as stock now' : /arrived in/.test(t) ? 'The goods are here, but Quality has to test them' : 'Where the goods are', 'It follows open orders by itself');
  if (/Told Accounts/.test(t)) return by(`${num(w.orders[0]?.qty ?? 0)} ${unitOf(p, w.part)} that Quality rejected`, `${inr(w.orders[0]?.amount ?? 0)} are held back`, 'It may ask Accounts to hold an amount. It never pays');
  if (/booked|plan changed|first in line/.test(t)) return by('The approved plan', r.more, w.approved_by ? `${w.approved_by} approved the plan` : 'Within the limit it may use alone');
  if (/^I watch/.test(t)) return by('The order that went out', nothing, 'It follows open orders by itself');
  if (/^Made a new plan|^Found another way/.test(t)) return by('What the person wrote', 'The plan of this case', 'Only after the person said yes to it');
  if (/^Said what|^Asked back/.test(t)) return [['Answer to the person', r.more], ['What it changed', 'Nothing. The person decides first']];
  if (/^Confirmed/.test(t)) return by('The answer of the supplier', 'The case is closed', 'The amount and the day are clear');
  if (/were rejected/.test(t)) return by('The report of Quality', 'A new case was opened', 'It looks for rejected goods by itself');
  return by('The records of this case', nothing, 'It may read these records');
}

export function Log() {
  const p = useP(), [data, setData] = useState<{ rows: Row[]; check: { ok: boolean; rows: number; brokenAt: number } } | null>(null), [q, setQ] = useState(''), [tab, setTab] = useState<'all' | 'person' | 'demo'>('all'), [open, setOpen] = useState(0);
  const load = useCallback(() => { get<NonNullable<typeof data>>('/api/p/audit').then(setData).catch(() => {}); }, []);
  useEffect(load, [load]); useChanges((what) => { if (!what || what === 'purchase') load(); });
  if (!data) return null;
  const all = data.rows.map((r) => read(p, r)), of = { all: all.filter((l) => l.kind !== 'demo'), person: all.filter((l) => l.kind === 'person'), demo: all.filter((l) => l.kind === 'demo') };
  const list = of[tab].filter(({ r }) => `${r.who} ${r.what} ${r.item} ${r.more}`.toLowerCase().includes(q.trim().toLowerCase())), days = [...new Set(list.map((l) => l.day))].sort().reverse(), now = list.find((l) => l.r.id === open) ?? list[0], m = now && member(now.r.who);
  return <div className="lx lx-log">
    <header><h1>Audit log</h1><span className="so">Everything an agent or a person did.</span><div className="ac"><span className={`s ${data.check.ok ? 'fin' : 'failed'}`} title="Each line carries the seal of the line before it. If somebody changes a line later, the seals do not fit any more.">{data.check.ok ? 'No line was changed' : `Line ${data.check.brokenAt} was changed`}</span></div></header>
    <div className="lx-l"><div className="lx-s still" key={now?.r.id}>{!now ? <p className="px-big">Nothing found.</p> : <>
      <div className="lx-who"><i className={now.kind === 'person' ? 'you' : ''}><Icon name={m?.icon ?? (now.kind === 'person' ? 'people' : 'live')} size={18} /></i><div><b>{now.r.who}</b><small>{now.kind === 'agent' ? 'Agent' : now.kind === 'person' ? 'Person' : 'Demo'}</small></div></div>
      {now.w && now.s && now.kind === 'agent' ? <StepView w={now.w} s={now.s} /> : <div className="lx-h"><small>{wd(now.day)}, {d1(now.day)}, {now.at}. {now.r.item}</small><p className="px-big">{now.r.what}</p>{now.r.more && <p className="px-sub">{/changed plan$|differently$/.test(now.r.what) ? `“${now.r.more}”` : now.r.more}</p>}</div>}
      <section className="lx-rec"><h2>About this line</h2><dl>{facts(p, now).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        {now.w && <div><dt>Case</dt><dd><a href={caseHref(now.w.id)}>{now.w.title}</a></dd></div>}
        <div><dt>Line in the log</dt><dd>{now.r.id}</dd></div><div><dt>Seal</dt><dd className="hash">{now.r.hash.slice(0, 24)}<small>The line before: {now.r.before ? now.r.before.slice(0, 24) : 'none, this is the first'}</small></dd></div></dl></section></>}</div></div>
    <aside className="lx-r"><Tabs value={tab} onChange={setTab} tabs={[['all', 'All', of.all.length], ['person', 'People', of.person.length], ['demo', 'Demo control', of.demo.length]]} />
      <input type="search" placeholder="Find an order, supplier or agent" aria-label="Find in the log" value={q} onChange={(e) => setQ(e.target.value)} />
      {days.map((d) => <section key={d}><h3>{dayName(d)}, {d1(d)}</h3><ol className="lx-steps">{list.filter((l) => l.day === d).map((l) => <li key={l.r.id}><button aria-pressed={l === now} onClick={() => setOpen(l.r.id)}><small>{l.at}</small><span>{l.r.what.replace(/\.$/, '')}<small>{l.r.who}{l.r.item && l.kind !== 'demo' ? `, ${l.r.item.toLowerCase()}` : ''}</small></span></button></li>)}</ol></section>)}</aside>
  </div>;
}
