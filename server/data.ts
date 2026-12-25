// Reads the data folder. Files are read again every time, so an edit shows up at the next check.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import type { Job, Person, Row } from '../shared/types.ts';

export const TABLES = {
  vendors: 'erp/vendors.csv',
  purchase_orders: 'erp/purchase_orders.csv',
  goods_receipts: 'erp/goods_receipts.csv',
  vendor_invoices: 'erp/vendor_invoices.csv',
  credit_notes: 'erp/credit_notes.csv',
  price_lists: 'erp/price_lists.csv',
  material_plan: 'erp/material_plan.csv',
  purchases_this_year: 'erp/purchases_this_year.csv',
  vendor_ledger: 'erp/vendor_ledger.csv',
  vendor_balances: 'erp/vendor_balances.csv',
  paid_bill_checks: 'erp/paid_bill_checks.csv',
  customer_payments: 'erp/customer_payments.csv',
  customer_invoices: 'erp/customer_invoices.csv',
  bank_payments_sent: 'bank/payments_sent.csv',
  gst_2b_november: 'gst/gstr2b_2026-11.csv',
  gst_ims_december: 'gst/ims_2026-12.csv',
} as const;
export type TableName = keyof typeof TABLES;
export const TABLE_NAMES = Object.keys(TABLES) as [TableName, ...TableName[]];

export function parseCsv(text: string): Row[] {
  const lines: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); lines.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); lines.push(row); }
  const head = lines.shift() ?? [];
  return lines.filter((l) => l.some(Boolean)).map((l) => Object.fromEntries(head.map((h, i) => [h, l[i] ?? ''])));
}

/** Turns a path from the browser or the agent into a real path, and refuses anything outside the data folder. */
export function safePath(rel: string) {
  const full = path.resolve(config.dataDir, rel);
  if (full !== config.dataDir && !full.startsWith(config.dataDir + path.sep)) throw new Error('That path is outside the data folder.');
  return full;
}

export const table = (name: TableName) => parseCsv(readFileSync(path.join(config.dataDir, TABLES[name]), 'utf8'));

export function findRecords(name: TableName, search: string): Row[] {
  // PO-1 must not find PO-10, so a number has to end where the search ends.
  const words = search.trim().split(/\s*\|\s*/).filter(Boolean).map((w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (/\d$/.test(w) ? '(?!\\d)' : ''), 'i'));
  return table(name).filter((r) => !words.length || words.some((w) => w.test(Object.values(r).join(' '))));
}

export interface FileInfo { path: string; name: string; size: number; changed: number }
export function listFiles(dir = ''): FileInfo[] {
  const full = safePath(dir);
  if (!existsSync(full)) return [];
  return readdirSync(full, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith('.')) return [];
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) return listFiles(rel);
    const s = statSync(path.join(full, e.name));
    return [{ path: rel, name: e.name, size: s.size, changed: s.mtimeMs }];
  });
}

export const kindOf = (file: string) =>
  /\.(jpe?g|png|webp|gif)$/i.test(file) ? 'image' : /\.pdf$/i.test(file) ? 'pdf' : /\.csv$/i.test(file) ? 'csv' : /\.eml$/i.test(file) ? 'mail' : 'text';
export const readText = (file: string) => readFileSync(safePath(file), 'utf8');

// Folders the agent may search for papers. The ERP exports have their own tool.
const PAPER_FOLDERS = ['inbox', 'mailbox', 'quality', 'stores', 'contracts', 'planning', 'statements', 'customer-files'];
export function searchPapers(query: string): { path: string; about: string }[] {
  const words = query.toLowerCase().split(/[\s,|]+/).filter((w) => w.length > 1);
  return PAPER_FOLDERS.flatMap((d) => listFiles(d))
    .map((f) => {
      const text = ['mail', 'text'].includes(kindOf(f.path)) ? readText(f.path) : '';
      const all = (f.path + ' ' + text).toLowerCase();
      return { f, text, hits: words.filter((w) => all.includes(w)).length };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 15)
    .map(({ f, text }) => ({ path: f.path, about: text ? text.split('\n').slice(0, 4).join(' | ') : f.name.replace(/\.\w+$/, '') }));
}

interface Company {
  name: string; note: string; today: string; version?: number;
  plants: Record<string, { name: string; entity: string; gstin: string }>;
  people: Record<string, Omit<Person, 'id'>>;
  teams: Record<string, string>;
}
export const company = (): Company => JSON.parse(readText('company.json'));
export const people = (): Person[] => Object.entries(company().people).map(([id, p]) => ({ id, ...p, decides: p.decides as Job[] }));
export const today = () => company().today;

export const demoOrder = (): string[] => (existsSync(safePath('demo_order.json')) ? JSON.parse(readText('demo_order.json')).order : []);

export interface Reply { from: string; text: string; confirms_count?: boolean; receipt?: { receipt: string; received: number; accepted: number } }
export const simulatedReplies = (): { after_seconds: number; replies: Record<string, Reply> } =>
  existsSync(safePath('simulated_replies.json')) ? JSON.parse(readText('simulated_replies.json')) : { after_seconds: 20, replies: {} };
