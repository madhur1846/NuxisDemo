// The work of each agent as a few clear stages, instead of one long list of steps.
import type { Item, Step } from './types.ts';

export type StageKey = 'read' | 'match' | 'reason' | 'sum' | 'again';
export interface Stage { key: StageKey; name: string; what: string }
type Flow = 'bills' | 'paid' | 'payments' | 'statements' | 'orders';

const FLOWS: Record<Flow, Stage[]> = {
  bills: [
    { key: 'read', name: 'Extracting the bill', what: 'The bill, its order and the GST record' },
    { key: 'match', name: 'Matching with order and receipt', what: 'Quantity, rate, tax and duplicates' },
    { key: 'reason', name: 'Finding the reason', what: 'Emails, approvals and quality reports' },
    { key: 'sum', name: 'Calculating the amount', what: 'What to pay, and what to ask back' },
  ],
  paid: [
    { key: 'read', name: 'Extracting the agreed price', what: 'Emails and contracts of the supplier' },
    { key: 'match', name: 'Matching with paid bills', what: 'The order, the bills and the credit notes' },
    { key: 'sum', name: 'Calculating the money to get back', what: 'What was paid too much' },
  ],
  payments: [
    { key: 'read', name: 'Extracting the payment', what: 'The money received and our open bills' },
    { key: 'match', name: 'Matching with our bills', what: 'Billed against received' },
    { key: 'reason', name: 'Checking each deduction', what: 'Their reason against the papers' },
    { key: 'sum', name: 'Calculating what to claim', what: 'What is right, what is wrong, what has no proof' },
  ],
  statements: [
    { key: 'read', name: 'Extracting the statement', what: 'The balance the supplier shows' },
    { key: 'match', name: 'Matching with our ledger', what: 'Their balance against ours' },
    { key: 'reason', name: 'Explaining the difference', what: 'Bills, payments and credit notes, one by one' },
    { key: 'sum', name: 'Calculating the balance', what: 'Every rupee has to be explained' },
  ],
  orders: [
    { key: 'read', name: 'Checking the price', what: 'The order against the price list' },
    { key: 'match', name: 'Checking the quantity', what: 'The order against the material plan' },
    { key: 'reason', name: 'Reading emails and contracts', what: 'Anything that says something else' },
    { key: 'sum', name: 'Calculating the difference', what: 'What the order should cost' },
  ],
};
const AGAIN: Stage = { key: 'again', name: 'Checking again after the reply', what: '' };
const ORDER: StageKey[] = ['read', 'match', 'reason', 'sum', 'again'];

type Some = Pick<Item, 'job' | 'kind' | 'file'>;
const flowOf = (item: Some): Flow => (item.kind === 'paid_check' ? 'paid' : item.job);

/** The stages of one item with their steps. Every step is in exactly one stage, and reading a paper twice does not go back. */
export function stagesOf(item: Some, steps: Step[]): (Stage & { steps: Step[] })[] {
  const flow = flowOf(item), firstPaper = steps.findIndex((s) => s.tool === 'open_paper');
  let at: StageKey = 'read', compared = false, replied = false;
  const natural = (s: Step, i: number): StageKey => {
    if (flow === 'paid') return firstPaper < 0 || i <= firstPaper ? 'read' : 'match';
    if (flow === 'orders') return s.file === 'erp/price_lists.csv' ? 'read' : s.file === 'erp/material_plan.csv' ? 'match' : 'reason';
    if (/^(match_|compare_)/.test(s.tool)) return 'match';
    if (flow === 'bills') return s.file === item.file || (s.tool === 'find_records' && !compared) ? 'read' : 'reason';
    return s.tool === 'supplier_balance' || (s.by === 'rules' && !compared) ? 'read' : 'reason';
  };
  const place = steps.map((s, i): StageKey => {
    replied ||= s.by === 'person';
    if (replied) return 'again';
    if (s.tool === 'calculate') return 'sum';
    const k = natural(s, i);
    compared ||= k === 'match';
    if (ORDER.indexOf(k) > ORDER.indexOf(at)) at = k;
    return at;
  });
  return [...FLOWS[flow], ...(replied ? [AGAIN] : [])].map((x) => ({ ...x, steps: steps.filter((_, i) => place[i] === x.key) }));
}

const DONE_AT: Record<StageKey, [number, number]> = { read: [0, 0.4], match: [0.4, 0.7], reason: [0.7, 0.88], sum: [0.88, 0.97], again: [0.97, 0.99] };
/** How far the agent is with one item, from 0 to 1. It follows the stage, grows with every step and never goes back. Only a finished item is 1. */
export function progressOf(item: Some, steps: Step[]): number {
  const stage = stagesOf(item, steps).filter((s) => s.steps.length).at(-1);
  if (!stage) return 0;
  const [from, to] = DONE_AT[stage.key];
  return from + (to - from) * (1 - 1 / (stage.steps.length + 1));
}
