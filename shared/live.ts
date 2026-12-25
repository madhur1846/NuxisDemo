// The parts of the flow on the Live agent page, and to which part a logged step belongs.
import type { WStep } from './purchase.ts';
export const ACTS = ['orders', 'email', 'line', 'ask', 'ways', 'check', 'decide', 'send', 'goods'] as const;
export type Act = (typeof ACTS)[number];
/** The Ordering agent has added a plan or an order list up again. */
export const isCheck = (text: string) => /^(Added everything up again|Checked every line|Found a mistake in the plan|Found something in the order list)/.test(text);
/** The part of the flow a logged step belongs to. */
export function actOf(s: WStep, before: WStep[]): Act {
  const t = s.text;
  if (isCheck(t)) return 'check';
  if (s.who === 'Person' || / for approval$/.test(t)) return 'decide';
  if (/^Production plan changed|^Order .* sent to|^The ERP has taken|accepted PO/.test(t)) return 'send';
  if (/^I watch|\bleft\b.*\(|arrived|^Quality /.test(t)) return 'goods';
  if (/runs out|^The ERP (shows|does not show)/.test(t)) return 'line';
  if (s.who === 'Follow-up agent') return before.some((x) => /runs out/.test(x.text)) ? 'ask' : 'email';
  return 'ways';
}
