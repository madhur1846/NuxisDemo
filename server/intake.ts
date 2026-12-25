// Finds work in the data folder and puts it on the list.
import { addItem, audit, hasItem } from './db.ts';
import { demoOrder, kindOf, listFiles, table } from './data.ts';
import { AGENTS } from '../shared/systems.ts';
import type { Item, Row } from '../shared/types.ts';

const n = (v: string) => Number(v || 0);

export function intake(first = false) {
  const order = demoOrder();
  let count = 0;
  const add = (item: Omit<Partial<Item>, 'ord'> & { id: string; ref: string }, record: Row, key = item.ref) => {
    if (hasItem(item.id)) return;
    const at = order.indexOf(key);
    addItem({ ...item, ord: at >= 0 ? at : first ? 500 + count : -1 }, record);
    count++;
  };
  const invoices = table('vendor_invoices');
  for (const r of invoices.filter((x) => x.status === 'On hold'))
    add({ id: `bill-${r.invoice}`, job: 'bills', kind: 'bill', ref: r.invoice, party: r.vendor, plant: n(r.plant), amount: n(r.total), due: r.due, reason: r.hold_reason, file: r.file }, r);
  for (const r of table('paid_bill_checks'))
    add({ id: `paid-${r.check}`, job: 'bills', kind: 'paid_check', ref: r.check, party: r.vendor, plant: n(r.plant), amount: invoices.filter((i) => i.po === r.po && i.status === 'Paid').reduce((s, i) => s + n(i.total), 0), reason: r.reason }, r);
  for (const r of table('customer_payments'))
    add({ id: `pay-${r.payment}`, job: 'payments', kind: 'payment', ref: r.payment, party: r.customer, plant: n(r.plant), amount: n(r.billed) - n(r.received), reason: n(r.billed) === n(r.received) ? 'Paid in full' : 'Paid less than billed', file: r.advice_file }, r, r.customer === 'Apex Motors Ltd' ? r.customer : r.payment);
  for (const r of table('vendor_balances'))
    add({ id: `stmt-${r.vendor}`, job: 'statements', kind: 'statement', ref: `Statement ${r.statement_date}`, party: r.vendor, plant: n(r.plant), amount: Math.abs(n(r.supplier_says) - n(r.our_ledger)), reason: 'Month-end statement', file: r.statement_file }, r, r.vendor);
  for (const r of table('purchase_orders').filter((x) => x.status === 'Waiting for approval'))
    add({ id: `po-${r.po}`, job: 'orders', kind: 'order', ref: r.po, party: r.vendor, plant: n(r.plant), amount: Math.round(n(r.qty) * n(r.rate)), reason: 'New order, before approval' }, r);
  // Any new file dropped into the inbox that no record points to.
  const known = new Set([...invoices.map((i) => i.file), ...table('customer_payments').map((p) => p.advice_file), ...table('vendor_balances').map((v) => v.statement_file)]);
  for (const f of listFiles('inbox')) {
    if (known.has(f.path) || !['image', 'pdf'].includes(kindOf(f.path)) || hasItem(`file-${f.path}`)) continue;
    add({ id: `file-${f.path}`, job: 'bills', kind: 'new_bill', ref: f.name.replace(/\.\w+$/, ''), party: 'New file', plant: 1, amount: 0, reason: 'New file in the inbox', file: f.path }, { file: f.path });
    if (!first) audit(AGENTS.bills, 'Picked up a new file', f.name, f.path);
  }
  return count;
}
