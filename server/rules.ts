// Fixed matching rules. No AI here: the same bill always gives the same answer.
import { table } from './data.ts';
import type { Row, Rules } from '../shared/types.ts';

export type Code =
  | 'MATCH' | 'LATE_RECEIPT' | 'SMALL_DIFFERENCE' | 'SHORT' | 'REJECTED' | 'NO_RECEIPT' | 'PRICE' | 'GST_RATE'
  | 'DUPLICATE' | 'NO_ORDER' | 'WRONG_GSTIN' | 'NOT_IN_GST_LIST';

export interface BillInput { invoice: string; po: string; qty: number; rate: number; gst_pct: number; total: number; vendor?: string; irn?: string; buyer_gstin?: string; held_on?: string; plant?: number; invoice_date?: string }
export interface Match {
  code: Code; text: string; order?: Row; receipts: Row[]; twin?: Row;
  accepted: number; setAside: number; payable: number; difference: number; expected_rate: number;
}

const n = (v: string | number | undefined) => Number(v || 0);
export const inr = (v: number) => (v < 0 ? '−' : '') + '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');
export const qty = (v: number) => v.toLocaleString('en-IN');
const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/([A-Z])0+(?=\d)/g, '$1');

export function matchBill(b: BillInput, rules: Rules, opts: { confirmedCount?: boolean; extraReceipts?: Row[]; ownGstin?: string } = {}): Match {
  const order = table('purchase_orders').find((o) => o.po === b.po);
  const receipts = [...table('goods_receipts').filter((r) => r.po === b.po), ...(opts.extraReceipts ?? [])];
  const accepted = receipts.reduce((s, r) => s + n(r.accepted), 0);
  const setAside = receipts.reduce((s, r) => s + n(r.set_aside), 0);
  const unit = order?.unit ?? '';
  const orderRate = n(order?.rate), orderGst = n(order?.gst_pct);
  const payable = order ? Math.round(Math.min(b.qty, accepted) * Math.min(b.rate, orderRate) * (1 + orderGst / 100)) : 0;
  const base = { order, receipts, accepted, setAside, payable, difference: b.total - payable, expected_rate: orderRate };
  const out = (code: Code, text: string, extra: Partial<Match> = {}): Match => ({ code, text, ...base, ...extra });

  const twin = table('vendor_invoices').find((x) => x.invoice !== b.invoice && (x.status === 'Paid' || x.status === 'Posted') && ((!!b.irn && x.irn === b.irn) || (x.po === b.po && n(x.total) === b.total && norm(x.invoice) === norm(b.invoice))));
  if (twin) return out('DUPLICATE', `${twin.invoice} is already ${twin.status.toLowerCase()} for the same order, quantity and total.`, { twin, payable: 0, difference: b.total });
  if (!order) return out('NO_ORDER', `Order ${b.po || '(blank)'} is not in the ERP.`);
  if (b.buyer_gstin && opts.ownGstin && b.buyer_gstin !== opts.ownGstin) return out('WRONG_GSTIN', `The bill carries GSTIN ${b.buyer_gstin}. This plant is ${opts.ownGstin}.`);
  if (!receipts.length) return out('NO_RECEIPT', `There is no goods receipt for ${b.po}.`);

  const gap = b.qty - accepted, allowed = (b.qty * rules.qtyPct) / 100;
  if (gap > allowed && setAside > 0) return out('REJECTED', `Stores accepted ${qty(accepted)} ${unit} and set aside ${qty(setAside)}. The bill asks for ${qty(b.qty)}.`);
  if (gap > allowed) return out('SHORT', opts.confirmedCount ? `Stores confirmed ${qty(accepted)} ${unit}. The bill asks for ${qty(b.qty)}.` : `The bill asks for ${qty(b.qty)} ${unit}. Stores counted ${qty(accepted)}.`);
  if (b.rate > orderRate && b.total - payable > rules.roundOff) return out('PRICE', `The bill rate is ₹${b.rate}. The order rate is ₹${orderRate}.`);
  if (b.gst_pct !== orderGst) return out('GST_RATE', `The bill charges ${b.gst_pct}% GST. The order says ${orderGst}%.`);

  // GSTR-2B for November is loaded, so November bills must be on it.
  if (b.invoice_date?.startsWith('2026-11') && !table('gst_2b_november').some((g) => norm(g.invoice) === norm(b.invoice)))
    return out('NOT_IN_GST_LIST', 'Order, receipt and bill agree, but the supplier has not reported this bill in GSTR-2B for November.', { payable: b.total, difference: 0 });
  if (gap > 0) return out('SMALL_DIFFERENCE', `${qty(gap)} ${unit} less than billed, inside your ${rules.qtyPct}% limit.`, { payable: b.total, difference: 0 });
  const late = b.held_on ? receipts.find((r) => r.entered > b.held_on!) : undefined;
  if (late) return out('LATE_RECEIPT', `${late.receipt} was entered on ${late.entered.split('-').reverse().join('-')}, after the bill was put on hold. All ${qty(accepted)} ${unit} are in now.`);
  return out('MATCH', 'Order, receipt and bill agree.');
}

export const toBill = (r: Row): BillInput => ({
  invoice: r.invoice, po: r.po, vendor: r.vendor, qty: n(r.qty), rate: n(r.rate), gst_pct: n(r.gst_pct), total: n(r.total),
  irn: r.irn, buyer_gstin: r.buyer_gstin, held_on: r.held_on, plant: n(r.plant), invoice_date: r.invoice_date,
});
