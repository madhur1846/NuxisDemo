// What the agent is doing, stage by stage: each stage shows what it found. A click shows every step.
import { useEffect, useRef, useState } from 'react';
import type { ItemDetail, Step } from '../../shared/types.ts';
import { stagesOf, type StageKey } from '../../shared/flow.ts';
import { SYSTEMS, reading, systemOf } from '../../shared/systems.ts';
import { fileName, inr, statusOf, useApp, useFetching, type Row } from './api.ts';
import { Icon } from './ui.tsx';

interface Fact { id: number; label: string; value: string; file: string; sum?: string }
const n = (v?: string) => Number(v || 0), qty = (v?: string) => n(v).toLocaleString('en-IN');
const many = (rows: Row[], one: string) => `${rows.length} ${one}${rows.length === 1 ? '' : 's'}`;

/** The rows of a table in a few words. */
const TABLES: Record<string, { name: string; say: (r: Row[]) => string }> = {
  'erp/purchase_orders.csv': { name: 'Order', say: (r) => (r.length === 1 ? `${r[0].po}: ${qty(r[0].qty)} ${r[0].unit} at ₹${r[0].rate}` : `${r.map((x) => x.po).slice(0, 4).join(', ')} at ${[...new Set(r.map((x) => `₹${qty(x.rate)}`))].slice(0, 3).join(', ')}`) },
  'erp/goods_receipts.csv': { name: 'Receipt', say: (r) => `${r[0].receipt}: ${qty(r[0].accepted)} accepted for ${r[0].po}` },
  'erp/vendor_invoices.csv': { name: 'Bills', say: (r) => `${many(r, 'bill')}, ${inr(r.reduce((a, x) => a + n(x.total), 0))} in total` },
  'erp/credit_notes.csv': { name: 'Credit notes', say: (r) => r.map((x) => `${x.credit_note}: ${inr(n(x.amount_before_gst))} already given back`).join(', ') },
  'erp/price_lists.csv': { name: 'Price list', say: (r) => `${r[0].ref}: ₹${r[0].rate} for one ${r[0].unit.replace(/s$/, '')}` },
  'erp/material_plan.csv': { name: 'Plan', say: (r) => { const o = r.find((x) => x.type === 'To order'); return o ? `${qty(o.qty)} ${o.unit} to order` : many(r, 'line'); } },
  'erp/customer_invoices.csv': { name: 'Our bills', say: (r) => (r.length === 1 ? `${r[0].invoice}, sent on ${r[0].dispatched.split('-').reverse().join('-')}` : `${many(r, 'bill')}, ${qty(String(r.reduce((a, x) => a + n(x.qty), 0)))} pieces`) },
  'erp/customer_payments.csv': { name: 'Payment', say: (r) => inr(n(r[0].received)) },
  'erp/vendor_ledger.csv': { name: 'Our ledger', say: (r) => many(r, 'entry').replace('entrys', 'entries') },
  'erp/vendor_balances.csv': { name: 'Balances', say: (r) => `${inr(n(r[0].supplier_says))} against ${inr(n(r[0].our_ledger))}` },
  'erp/vendors.csv': { name: 'Supplier record', say: (r) => `Pays in ${r[0].payment_terms_days} days${r[0].msme && r[0].msme !== 'No' ? `, ${r[0].msme.toLowerCase()} enterprise` : ', no small-enterprise status'}` },
  'erp/purchases_this_year.csv': { name: 'This year', say: (r) => `${inr(n(r[0].purchases_before_gst))} bought before GST` },
  'gst/gstr2b_2026-11.csv': { name: 'GST record', say: (r) => `${many(r, 'bill')} reported: ${r.map((x) => x.invoice).slice(0, 4).join(', ')}` },
  'gst/ims_2026-12.csv': { name: 'GST IMS', say: (r) => `${many(r, 'bill')} waiting for an answer, GST ${inr(r.reduce((a, x) => a + n(x.gst), 0))}` },
  'bank/payments_sent.csv': { name: 'Bank', say: (r) => `${many(r, 'payment')}, ${inr(r.reduce((a, x) => a + n(x.amount), 0))}` },
};

function factOf(s: Step, item: ItemDetail): Fact {
  const base = { id: s.id, file: s.file };
  if (s.tool === 'calculate') { const at = s.detail.lastIndexOf(' = '); return { ...base, label: s.text.replace(/^(Working out|Adding up|Checking that) (the )?/, '').replace(/\.$/, '').replace(/^./, (c) => c.toUpperCase()), value: s.detail.slice(at + 3), sum: s.detail.slice(0, at).replace(/\*/g, '×') }; }
  if (s.by === 'person') return { ...base, label: 'Reply', value: s.text };
  if (s.tool === 'search_papers') return { ...base, label: 'Search', value: s.detail };
  const table = TABLES[s.file];
  // The live AI reports row counts and file names. The rows and the proof say more.
  if (table) return { ...base, label: /^(match_|compare_)/.test(s.tool) ? 'Result' : table.name, value: /^(\d+|No) rows? in /.test(s.detail) ? (s.rows.length ? table.say(s.rows) : 'Nothing there') : s.detail };
  const says = item.finding?.evidence.find((e) => e.file === s.file)?.says;
  const own = s.file === item.file, label = own ? { bills: 'Bill', payments: 'Payment advice', statements: 'Statement', orders: 'Paper' }[item.job] : fileName(s.file).replace(/^\d{4}-\d\d-\d\d | \d\d-\d\d-\d{4}$/g, '');
  return { ...base, label, value: /^Read /.test(s.detail) ? says ?? s.text : s.detail };
}

/** What a stage found. A thing already shown does not come back, and a search only counts when it is all there is. */
function factsOf(steps: Step[], item: ItemDetail, before: Step[]): Fact[] {
  const had = new Set(before.map((s) => factOf(s, item).value));
  const all = steps.map((s) => factOf(s, item)).filter((f) => !had.has(f.value) || f.sum).filter((f, i, l) => f.value && l.findIndex((x) => x.value === f.value && (x.label === f.label || f.label === 'Result')) === i);
  const real = all.filter((f) => f.label !== 'Search');
  return real.length ? real : all;
}

const SHOW = 3;
export function Flow({ item, paused = false, openFile }: { item: ItemDetail; paused?: boolean; openFile: (f: string) => void }) {
  const { state } = useApp();
  const [open, setOpen] = useState<StageKey[]>([]);
  const busy = item.status === 'working', last = item.steps.at(-1), fetching = useFetching(last?.id, busy) && !!last && systemOf(last) !== null;
  const all = stagesOf(item, item.steps), at = busy ? Math.max(0, all.findIndex((s) => s.steps.includes(last!))) : all.length;
  const hit = busy && item.caught && item.caught.now !== null ? item.caught.marks[item.caught.now] : undefined;
  const here = useRef<HTMLLIElement>(null);
  useEffect(() => { if (busy) here.current?.scrollIntoView({ block: 'nearest' }); }, [busy, last?.id]);
  const list = busy ? all : all.filter((s) => s.steps.length);
  // Where the comparison did not agree, the stage gets a gold mark instead of a green one.
  const more = all.some((s) => (s.key === 'reason' || s.key === 'sum') && s.steps.length), off = (s: Step) => /The order is for|The order says ₹|^No price list|not in the plan/.test(s.detail);
  const odd = (key: StageKey, steps: Step[]) => (item.job === 'orders' ? (key === 'read' || key === 'match') && steps.some(off) : key === 'match' && item.kind !== 'paid_check' && (more || ['needs_you', 'waiting'].includes(item.status)));
  const boss = state.people.find((p) => p.id === item.approver), result = statusOf(item);
  return (
    <ol className="flow">
      {list.map((s) => {
        const i = all.indexOf(s), now = i === at, facts = factsOf(now && fetching ? s.steps.slice(0, -1) : s.steps, item, all.slice(0, i).flatMap((x) => x.steps)), shown = open.includes(s.key);
        const room = facts.length === SHOW + 1 ? facts.length : SHOW, rows = now ? facts.slice(-room) : facts.slice(0, room), rest = facts.length - rows.length;
        const flag = !now && s.steps.length > 0 && odd(s.key, s.steps), toggle = () => setOpen(shown ? open.filter((x) => x !== s.key) : [...open, s.key]);
        return <li key={s.key} ref={now ? here : undefined} className={now ? `cur${hit ? ' hit' : ''}` : s.steps.length ? (flag ? 'odd' : 'ok') : 'later'}>
          <i className="nd">{now ? (hit ? '!' : paused ? <Icon name="dot" /> : <i className="sp1" />) : flag ? '!' : s.steps.length ? <Icon name="check" size={14} /> : i + 1}</i>
          <div className="bd">
            <button className="hdg" disabled={!s.steps.length} aria-expanded={shown} onClick={toggle}><b>{s.name}</b>{s.steps.length > 0 && <span>{s.steps.length} step{s.steps.length === 1 ? '' : 's'}<Icon name="down" size={16} /></span>}</button>
            {!s.steps.length && <p className="so">{s.what}</p>}
            {now && hit && <p className="doing"><b>Problem found:</b> {hit.title}</p>}
            {now && !hit && <p className="doing">{paused ? 'Paused. It goes on when you press Go on.' : last ? (fetching ? `Getting ${reading(last)} from ${SYSTEMS[systemOf(last)!].name}` : last.text) : 'Starting'}</p>}
            {!shown && rows.length > 0 && <dl className={s.key === 'sum' ? 'sums' : ''}>{rows.map((f) => <div key={f.id} className={now ? 'in' : ''}><dt title={f.label}>{f.label}{f.sum && <small>{f.sum}</small>}</dt><dd>{f.file ? <button onClick={() => openFile(f.file)}>{f.value}</button> : f.value}</dd></div>)}</dl>}
            {!shown && rest > 0 && <button className="lk mr" onClick={toggle}>{now ? `${rest} earlier` : `${rest} more`}</button>}
            {shown && <Steps steps={s.steps} item={item} openFile={openFile} waiting={now && fetching} />}
          </div>
        </li>;
      })}
      <li className={busy ? 'later' : result.cls === 'fin' ? 'ok' : 'odd'}>
        <i className="nd">{busy ? all.length + 1 : result.cls === 'fin' ? <Icon name="check" size={14} /> : '!'}</i>
        <div className="bd"><div className="hdg"><b>Deciding</b></div>{busy ? <p className="so">Finishes it alone, or asks a person to approve</p> : <p className="end"><b>{item.headline || item.finding?.headline}</b><span>{result.text}{item.status === 'needs_you' && boss ? `, from ${boss.name}` : ''}</span></p>}</div>
      </li>
    </ol>
  );
}

function Steps({ steps, item, waiting, openFile }: { steps: Step[]; item: ItemDetail; waiting: boolean; openFile: (f: string) => void }) {
  return (
    <ol className="fs">{steps.map((s, i) => {
      const sys = systemOf(s), wait = waiting && i === steps.length - 1, f = factOf(s, item);
      const inner = <><span>{s.text}</span>{!wait && f.value !== s.text && <b>{f.sum ? `${f.sum} = ${f.value}` : f.value}</b>}{sys && <small><Icon name={sys} size={14} />{SYSTEMS[sys].name}, {reading(s)}</small>}</>;
      return <li key={s.id}>{s.file ? <button onClick={() => openFile(s.file)}>{inner}</button> : <div>{inner}</div>}</li>;
    })}</ol>
  );
}
