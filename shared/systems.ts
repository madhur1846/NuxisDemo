// Which business system a step reads from. In this demo each system is a folder with sample files.
import type { Job, Step } from './types.ts';

export type SystemId = 'd365' | 'tally' | 'gst' | 'bank' | 'mail' | 'papers';
export const SYSTEMS: Record<SystemId, { name: string; what: string }> = {
  d365: { name: 'Dynamics 365', what: 'Orders, receipts, bills, ledger' },
  tally: { name: 'Tally', what: 'The supplier’s own ledger' },
  gst: { name: 'GST portal', what: 'GSTR-2B and IMS' },
  bank: { name: 'Bank', what: 'Payments sent' },
  mail: { name: 'Mailboxes', what: 'Purchase and accounts' },
  papers: { name: 'Papers', what: 'Bills, contracts, signed receipts' },
};
/** The systems shown for each agent, in the order it usually reads them. */
export const JOB_SYSTEMS: Record<Job, SystemId[]> = {
  bills: ['d365', 'papers', 'gst', 'mail', 'bank'],
  payments: ['d365', 'papers', 'mail', 'bank'],
  statements: ['tally', 'd365', 'bank', 'gst', 'mail', 'papers'],
  orders: ['d365', 'papers', 'mail', 'gst'],
};

export function systemOf(s: Pick<Step, 'tool' | 'file' | 'by'>): SystemId | null {
  if (s.by === 'person' || s.tool === 'calculate') return null;
  if (s.tool === 'supplier_balance' || /^(inbox\/)?statements\//.test(s.file)) return 'tally';
  if (s.file.startsWith('erp/') || s.tool === 'compare_balance') return 'd365';
  if (s.file.startsWith('gst/')) return 'gst';
  if (s.file.startsWith('bank/')) return 'bank';
  if (s.file.startsWith('mailbox/') || s.tool === 'search_papers') return 'mail';
  return s.file ? 'papers' : null;
}

const NAMES: Record<string, string> = { 'gst/gstr2b_2026-11.csv': 'GSTR-2B for November', 'gst/ims_2026-12.csv': 'the GST IMS list', 'bank/payments_sent.csv': 'the payments sent', 'erp/vendor_balances.csv': 'the balance', 'erp/vendors.csv': 'the supplier record', 'erp/purchases_this_year.csv': 'purchases of this year' };
/** What is being read, in words: “goods receipts”, “the bill”. */
export function reading(s: Pick<Step, 'tool' | 'file'>): string {
  if (s.tool === 'search_papers') return 'emails and shared folders';
  if (NAMES[s.file]) return NAMES[s.file];
  const name = s.file.split('/').at(-1)!.replace(/\.\w+$/, '');
  return s.file.endsWith('.csv') ? name.replace(/_/g, ' ') : name.replace(/^\d{4}-\d\d-\d\d /, '');
}

/** The name of each agent, as it stands in the audit log and in the files it writes. */
export const AGENTS: Record<Job, string> = { bills: 'Supplier bills agent', payments: 'Customer payments agent', statements: 'Supplier statements agent', orders: 'Order checks agent' };
