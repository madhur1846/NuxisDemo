// GST IMS (Invoice Management System): what to answer the GST portal for each bill on hold. A suggestion for the tax team, never sent by the agent.
import { company, table } from './data.ts';
import { allActions, getItem, listItems } from './db.ts';
import { inr, matchBill, toBill } from './rules.ts';
import { rules } from './permissions.ts';
import type { ActionKind, ImsAnswer, ImsRow, Item } from '../shared/types.ts';

type Planned = { kind: ActionKind; title: string; amount: number; to?: string };
const inIms = (item: Pick<Item, 'ref'>) => table('gst_ims_december').find((r) => r.invoice === item.ref);

/** The answer for one checked bill. It follows from the match and from what the agent proposes, so it needs no AI. */
export function imsAnswer(item: Item, actions: Planned[]): { say: ImsAnswer; why: string } | null {
  if (item.kind !== 'bill' || !inIms(item)) return null;
  const bill = toBill(getItem(item.id)!.record), plants = company().plants, own = plants[String(item.plant)];
  const m = matchBill(bill, rules(), { ownGstin: own?.gstin }), claim = actions.find((a) => a.kind === 'claim_money'), ask = actions.find((a) => a.kind === 'ask_colleague');
  if (m.code === 'DUPLICATE') return { say: 'Reject', why: `Same bill as ${m.twin!.invoice}. Its GST credit can be taken only once.` };
  if (m.code === 'WRONG_GSTIN') return { say: 'Reject', why: `The bill is on the GSTIN of ${Object.values(plants).find((p) => p.gstin === bill.buyer_gstin)?.name ?? 'another company'}. The corrected bill comes on the GSTIN of ${own!.name}.` };
  if (m.code === 'GST_RATE') return { say: 'Keep pending', why: `${bill.gst_pct}% GST billed, ${m.order!.gst_pct}% on the order. Wait for the corrected bill.` };
  if (claim) return { say: 'Keep pending', why: `${inr(claim.amount)} is in dispute. Wait for the supplier's credit note.` };
  if (ask) return { say: 'Keep pending', why: `${m.receipts.length && m.code !== 'SHORT' ? m.text : m.code === 'SHORT' ? 'The quantity is not confirmed yet.' : 'It is not clear yet if the goods arrived.'} Wait for the answer${ask.to ? ` from ${ask.to.split(/[,(@]/)[0].trim()}` : ''}.` };
  if (actions.some((a) => a.kind === 'rematch' || a.kind === 'change_record')) return { say: 'Accept', why: item.headline || 'The bill is right.' };
  return { say: 'Keep pending', why: 'Wait for the reply before the credit is taken.' };
}

/** The line for the tax team's list. Not when the only step is a question to a colleague: the bill is checked again after the answer. */
export function imsAction(item: Item, actions: Planned[]): Planned | null {
  if (actions.every((a) => a.kind === 'ask_colleague') || actions.some((a) => a.kind === 'ims_list')) return null;
  const a = imsAnswer(item, actions);
  return a && { kind: 'ims_list', title: `Put ${item.ref} on the GST IMS list as ${a.say}`, amount: 0 };
}

/** Every bill on hold, for the GST IMS page. */
export function imsRows(): ImsRow[] {
  const all = allActions();
  return listItems().filter((i) => i.kind === 'bill').flatMap((i): ImsRow[] => {
    const bill = getItem(i.id)!.record, gst = Math.round(Number(bill.total) - Number(bill.qty) * Number(bill.rate));
    const mine = all.filter((a) => a.item === i.id && a.status !== 'skipped').map((a) => ({ ...(a as unknown as Planned & { status: string }), to: String(a.recipient) })), listed = mine.find((a) => a.kind === 'ims_list' && a.status === 'done');
    if (!inIms(i)) return [{ id: i.id, date: bill.invoice_date, gst, say: 'Not in IMS', why: 'The supplier has not reported this bill. Ask them to report it. The credit waits until then.', listed: false }];
    if (['new', 'working', 'failed'].includes(i.status)) return [{ id: i.id, date: bill.invoice_date, gst, say: '', why: '', listed: false }];
    return [{ id: i.id, date: bill.invoice_date, gst, ...imsAnswer(i, mine)!, listed: !!listed }];
  });
}
