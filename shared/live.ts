// The parts of the flow on the Live agent page, and to which part a logged step belongs.
import type { WStep } from './purchase.ts';
export const ACTS = ['orders', 'email', 'line', 'ask', 'ways', 'check', 'decide', 'send', 'goods'] as const;
export type Act = (typeof ACTS)[number];
/** The part of the flow a logged step belongs to. */
export function actOf(s: WStep, before: WStep[]): Act {
  const t = s.text;
  if (s.who === 'Order check agent') return 'check';
  if (s.who === 'Person' || / for approval$/.test(t)) return 'decide';
  if (/^Order .* sent to|^The ERP has taken|accepted PO/.test(t)) return 'send';
  if (/^I watch|\bleft\b.*\(|arrived|^Quality /.test(t)) return 'goods';
  if (/runs out|^The ERP shows/.test(t)) return 'line';
  if (s.who === 'Follow-up agent') return before.some((x) => /runs out/.test(x.text)) ? 'ask' : 'email';
  return 'ways';
}
