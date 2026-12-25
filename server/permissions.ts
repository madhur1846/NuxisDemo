// What the agent may do alone, what needs a person, and what it can never do.
import { getSetting, setSetting } from './db.ts';
import type { ActionKind, Mode, Permission, Rules } from '../shared/types.ts';

const LIST: Permission[] = [
  { key: 'read', label: 'Read documents, emails and ERP exports', help: 'It has to read to do anything. It cannot change what it reads.', mode: 'auto', locked: true },
  { key: 'confirm', label: 'Pass on what agrees fully', help: 'Bills, receipts, balances and orders with no open question go to your normal approval or payment run.', mode: 'auto' },
  { key: 'reject', label: 'Stop a duplicate bill', help: 'Only when the same bill is already paid or posted.', mode: 'auto' },
  { key: 'ask', label: 'Ask a colleague for missing proof', help: 'One short question to Stores, Quality, Purchase and others.', mode: 'auto' },
  { key: 'ims', label: 'Prepare the GST IMS list for the tax team', help: 'Accept, reject or keep pending, bill by bill. The tax team does it on the GST portal.', mode: 'auto' },
  { key: 'message', label: 'Send a message to a supplier or customer', help: 'Corrected bills, reminders and questions.', mode: 'ask' },
  { key: 'money', label: 'Pay a lower amount, claim money or dispute a deduction', help: 'Anything that changes what you pay or collect.', mode: 'ask' },
  { key: 'change', label: 'Change an order, a price list or a supplier record', help: 'Written to the ERP only after a yes.', mode: 'ask' },
  { key: 'pay', label: 'Send money from the bank', help: 'Not possible. The agent has no bank login.', mode: 'off', locked: true },
];

export const KIND: Record<ActionKind, { label: string; permission: string }> = {
  rematch: { label: 'Match again and pass to the payment run', permission: 'confirm' },
  confirm_order: { label: 'Pass the order to normal approval', permission: 'confirm' },
  confirm_balance: { label: 'Confirm the balance', permission: 'confirm' },
  book_receipt: { label: 'Match the receipt to the bills', permission: 'confirm' },
  reject_bill: { label: 'Reject the duplicate', permission: 'reject' },
  ask_colleague: { label: 'Ask a colleague', permission: 'ask' },
  message: { label: 'Send a message', permission: 'message' },
  pay_part: { label: 'Pay the accepted amount', permission: 'money' },
  claim_money: { label: 'Claim money back', permission: 'money' },
  change_record: { label: 'Change a record', permission: 'change' },
  cfo_approval: { label: 'Send to the CFO', permission: 'cfo' },
  ims_list: { label: 'Add to the GST IMS list', permission: 'ims' },
  hold: { label: 'Keep on hold', permission: 'confirm' },
};

export function permissions(): Permission[] {
  const saved = getSetting<Record<string, Mode>>('permissions', {});
  return LIST.map((p) => (p.locked ? p : { ...p, mode: saved[p.key] ?? p.mode }));
}
export function setPermission(key: string, mode: Mode) {
  const p = LIST.find((x) => x.key === key);
  if (!p || p.locked) throw new Error('This permission cannot be changed.');
  setSetting('permissions', { ...getSetting('permissions', {}), [key]: mode });
  return p;
}

export const DEFAULT_RULES: Rules = { qtyPct: 0.2, roundOff: 10, autoLimit: 500000, msmeDays: 45 };
export const rules = (): Rules => ({ ...DEFAULT_RULES, ...getSetting<Partial<Rules>>('rules', {}) });

/** The one place that decides whether the agent may act alone. */
export function modeFor(kind: ActionKind, amount: number): Mode {
  if (kind === 'cfo_approval') return 'ask';
  const mode = permissions().find((p) => p.key === KIND[kind].permission)?.mode ?? 'ask';
  return mode === 'auto' && amount > rules().autoLimit ? 'ask' : mode;
}
