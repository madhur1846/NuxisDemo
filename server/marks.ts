// The places on the papers that the agent points at, and where they are.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { TABLES, kindOf, parseCsv, readText, safePath, type TableName } from './data.ts';
import { inr, matchBill, qty, toBill, type Match } from './rules.ts';
import { rules } from './permissions.ts';
import { MARKS } from './practice/marks.ts';
import { CASES } from './practice/cases.ts';
import { LINKS } from './practice/links.ts';
import { detailOf } from './practice/details.ts';
import { toneOf } from '../shared/lines.ts';
import { boxOf, cellsOf, spanOf, type Word } from '../shared/marks.ts';
import type { Finding, ItemDetail, Line, Mark, Row } from '../shared/types.ts';

// Every word on the sample pictures with its place, read once with OCR. The key is the content of the picture, so a copy in another folder is found too.
let known: Record<string, Word[]> | undefined;
const index = () => (known ??= JSON.parse(readFileSync(new URL('./words.json', import.meta.url), 'utf8')) as Record<string, Word[]>);
const seen = new Map<string, Word[]>();
export function wordsOf(file: string): Word[] {
  const full = safePath(file), key = `${full} ${statSync(full).mtimeMs}`;
  if (!seen.has(key)) seen.set(key, index()[createHash('sha1').update(readFileSync(full)).digest('hex')] ?? []);
  return seen.get(key)!;
}

/** Fills in the place of each mark. A text that is not on the paper stays as a note above it, so nothing gets lost. */
export function place(marks: Mark[]): Mark[] {
  return marks.map((m) => ({ ...m, file: TABLES[m.file as TableName] ?? m.file })).flatMap((m): Mark[] => {
    try {
      if (!existsSync(safePath(m.file)) || !statSync(safePath(m.file)).isFile()) return [];
      if (!m.on) return [m];
      const kind = kindOf(m.file);
      if (kind === 'image') {
        const words = wordsOf(m.file), box = boxOf(words, m.on, m.near) ?? boxOf(words, m.on) ?? m.on.split(/\s+/).filter((w) => /\d{2}/.test(w)).map((w) => boxOf(words, w, m.near)).find(Boolean);
        return [box ? { ...m, box } : { ...m, on: '' }];
      }
      const found = kind === 'csv' ? parseCsv(readText(m.file)).some((r) => cellsOf(r, m).length) : kind !== 'pdf' && !!spanOf(readText(m.file).replace(/\r/g, ''), m.on);
      return [found ? m : { ...m, on: '' }];
    } catch { return []; }
  });
}

/** Where the GST stands on a bill: one IGST line, or CGST and SGST with half each. */
function gstOn(file: string, pct: string, gst = ''): string {
  if (kindOf(file) !== 'image') return `@${pct}% ${gst}`.trim();
  const words = wordsOf(file), half = gst && (Number(gst.replace(/,/g, '')) / 2).toLocaleString('en-IN', { minimumFractionDigits: 2 });
  return [`IGST ${pct}% ${gst}`, `CGST ${Number(pct) / 2}% ${half}`, `@${pct}% ${gst}`].map((t) => t.trim()).find((t) => boxOf(words, t)) ?? gst;
}

/** Marks for a bill that the fixed rules compared with its order and receipt. */
export function billMarks(r: Row, file: string, m: Match): Mark[] {
  if (!file) return [];
  const n = (v: string) => Number(v || 0), rate = n(r.rate).toLocaleString('en-IN', { minimumFractionDigits: 2 }), unit = r.unit ?? '';
  const gst = Math.round(n(r.total) - n(r.qty) * n(r.rate)).toLocaleString('en-IN', { minimumFractionDigits: 2 });
  const billed = { file, on: qty(n(r.qty)), near: rate }, gap = n(r.qty) - m.accepted;
  const receipts = (tone: Mark['tone'], title: string, why: string): Mark[] => m.receipts.map((x) => ({ file: 'goods_receipts', on: x.accepted, near: x.receipt, tone, title, why }));
  switch (m.code) {
    case 'SHORT': return [{ ...billed, tone: 'problem', title: `${qty(gap)} ${unit} more than we received`, why: `The bill asks for ${qty(n(r.qty))} ${unit}. Stores counted ${qty(m.accepted)}. The difference is ${inr(m.difference)} with GST.` }, ...receipts('proof', 'What Stores counted', `${qty(m.accepted)} ${unit} came in on order ${r.po}.`)];
    case 'REJECTED': return [{ ...billed, tone: 'problem', title: `${qty(gap)} ${unit} were not accepted`, why: `The bill asks for ${qty(n(r.qty))} ${unit}. Stores accepted ${qty(m.accepted)} and set aside ${qty(m.setAside)}. The difference is ${inr(m.difference)} with GST.` }, ...receipts('proof', 'What Stores accepted', `Accepted ${qty(m.accepted)}, set aside ${qty(m.setAside)}.`)];
    case 'SMALL_DIFFERENCE': return [{ ...billed, tone: 'proof', title: `${qty(gap)} ${unit} difference, that is fine`, why: `Stores counted ${qty(m.accepted)}. The small weighing difference is inside your limit.` }];
    case 'NO_RECEIPT': return [{ ...billed, tone: 'problem', title: 'No goods receipt for this quantity', why: `The bill asks for ${qty(n(r.qty))} ${unit}, but Stores has not entered any receipt for order ${r.po}.` }];
    case 'PRICE': return [{ file, on: rate, near: qty(n(r.qty)), tone: 'problem', title: `₹${r.rate}, but the order says ₹${m.expected_rate}`, why: `On ${qty(n(r.qty))} ${unit} that is ${inr(m.difference)} more, with GST.` }, { file: 'purchase_orders', on: String(m.expected_rate), near: r.po, tone: 'proof', title: 'The rate on our order', why: `Order ${r.po} is at ₹${m.expected_rate}.` }];
    case 'GST_RATE': return [{ file, on: gstOn(file, r.gst_pct, gst), tone: 'problem', title: `GST of ${r.gst_pct}%, but the order says ${m.order?.gst_pct}%`, why: 'Quantity and rate are fine. The supplier has to send a corrected bill, because a wrong GST rate can block the credit.' }, { file: 'purchase_orders', on: m.order?.gst_pct ?? '', near: r.po, tone: 'proof', title: 'GST rate on our order', why: `Order ${r.po} has ${m.order?.gst_pct}%.` }];
    case 'DUPLICATE': return [{ file, on: r.invoice, tone: 'problem', title: 'This bill was sent before', why: `${m.twin?.invoice} is already ${m.twin?.status.toLowerCase()} for the same order and total.` }, { file: 'vendor_invoices', on: m.twin?.invoice ?? '', near: r.po, tone: 'proof', title: 'The first copy', why: `${m.twin?.status}${m.twin?.voucher ? `, voucher ${m.twin.voucher}` : ''}.` }];
    case 'WRONG_GSTIN': return [{ file, on: r.buyer_gstin, near: 'Buyer', tone: 'problem', title: 'GSTIN of the wrong company', why: m.text }];
    case 'NOT_IN_GST_LIST': return [{ file, on: gst, tone: 'problem', title: 'The supplier has not reported this GST', why: 'The bill is not in GSTR-2B for November, so the credit has to wait.' }];
    default: return [];
  }
}

/** The marks of a finished item, with their places. */
export function marksOf(item: ItemDetail): Mark[] {
  if (!item.finding) return [];
  let marks = item.finding.marks ?? [];
  if (!marks.length && item.by === 'practice') marks = MARKS[item.kind === 'statement' ? item.party : item.ref] ?? [];
  // A live model may leave them out. For a bill with a record, the fixed rules know the place.
  if (!marks.length && (item.by === 'ai' || item.by === 'qwen') && item.job === 'bills' && item.record.po && item.record.rate) marks = billMarks(item.record, item.file, matchBill(toBill(item.record), rules()));
  return place(marks);
}

/** Where a line that agrees stands on the paper or in the ERP. It is shown only while a person looks at that line. */
function quietMarks(item: ItemDetail, line: Line): Mark[] {
  const r = item.record, what = line.what.toLowerCase(), rate = Number(r.rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
  const mark = (file: string, on: string, near = ''): Mark => ({ file, on, near, tone: 'proof', title: `${line.what}: ${line.result}`, why: line.record === line.found ? `Both sides say ${line.record}.` : `${line.record}. ${line.found}.`, quiet: true });
  if (item.job === 'payments') return [mark('customer_payments', r.received ?? '', item.ref)];
  if (item.job === 'statements') return [mark('vendor_balances', r.supplier_says ?? '', item.party)];
  if (item.job === 'orders') return [mark('purchase_orders', /rate/.test(what) ? r.rate : /quantity/.test(what) ? r.qty : item.ref, /rate|quantity/.test(what) ? item.ref : '')];
  if (!item.file) return [mark('purchase_orders', item.ref)];
  const number = /[\d,]*\d(\.\d+)?/.exec(line.found)?.[0] ?? '', money = number && !/\./.test(number) ? `${number}.00` : number;
  if (r.rate) return [...(/quantity/.test(what) ? [mark(item.file, qty(Number(r.qty)), rate)] : []), ...(/rate/.test(what) ? [mark(item.file, rate, qty(Number(r.qty)))] : []), ...(/gst/.test(what) ? [mark(item.file, gstOn(item.file, r.gst_pct))] : [])];
  return [mark(item.file, /₹/.test(line.found) ? money : number)];
}

const numbers = (s: string): string[] => s.replace(/(\d),(?=\d)/g, '$1').match(/\d{3,}/g) ?? [];
/** A finished item as the screen shows it: each line knows its places on the papers and what the agent does about it. */
export function shown(item: ItemDetail): Finding | null {
  if (!item.finding) return null;
  const key = item.kind === 'statement' ? item.party : item.ref, saved = item.by === 'practice', marks = marksOf(item), has = new Set(marks.map((m) => m.title));
  const wrong = item.finding.lines.filter((l) => toneOf(l.result) !== 'ok'), quiet: Mark[] = [];
  const lines = item.finding.lines.map((l): Line => {
    const link = saved ? LINKS[key]?.[l.what] : undefined, own = [...new Set(numbers(`${l.what} ${l.record} ${l.found} ${l.amount || ''}`))];
    let at = link ? link[0].filter((t) => has.has(t)) : [];
    if (!link && toneOf(l.result) !== 'ok') at = (wrong.length === 1 ? marks : marks.filter((m) => numbers(`${m.on} ${m.near ?? ''} ${m.title}`).some((n) => own.includes(n)))).map((m) => m.title);
    if (!at.length) { const q = place(quietMarks(item, l)).filter((m) => m.on); quiet.push(...q); at = q.map((m) => m.title); }
    const main = item.actions.filter((a) => a.kind !== 'ims_list');
    const names = (a: { title: string; body: string }) => numbers(l.what).some((n) => numbers(`${a.title} ${a.body}`).includes(n));
    const does = link ? CASES[key]?.finish.actions[link[1] ?? -1]?.title : toneOf(l.result) === 'ok' ? undefined : (main.length === 1 ? main[0] : main.find((a) => l.amount > 0 && a.amount === l.amount && names(a)) ?? main.find((a) => l.amount > 0 && a.amount === l.amount) ?? main.find(names))?.title;
    return { ...l, at: [...new Set(at)], does: item.actions.some((a) => a.title === does) ? does : undefined, prove: link?.[2], more: detailOf(item, key, l) };
  });
  return { ...item.finding, lines, marks: [...marks, ...quiet] };
}
