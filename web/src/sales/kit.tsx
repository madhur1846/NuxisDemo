// Small pieces that the pages of the AI Sales Executive share.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { SCase, SState } from '../../../shared/sales.ts';
import { stateOfPlace, totals } from '../../../shared/sales.ts';
import { get, inr, useApp, useChanges } from '../api.ts';

export function useSales() {
  const [state, set] = useState<SState | null>(null), [error, setError] = useState('');
  const load = useCallback(() => { get<SState>('/api/s/state').then((s) => { set(s); setError(''); }).catch((e: Error) => setError(e.message)); }, []);
  useEffect(load, [load]); useChanges((what) => { if (!what || what === 'sales') load(); });
  return { state, error };
}
export const SContext = createContext<SState>(null!);
export const useS = () => useContext(SContext);
export const LIVE = 'E-201';
export const sHref = (id: string) => (id === LIVE ? '#/s/live' : `#/s/case/${id}`);
export const inr2 = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const sumsOf = (s: SState, c: SCase) => { const sku = s.skus.find((x) => x.code === c.quote!.code)!; return { sku, t: totals(c.quote!, sku, stateOfPlace(String(c.fields!.place!.v)) !== s.company.state) }; };
export const Sim = () => <span className="px-sim" title="Real sums on sample data. No email leaves this computer.">Demo: customers and emails are simulated</span>;

/** Where an enquiry stands. Every page takes it from here. */
export function standOf(s: SState, c: SCase): { what: string; waits: string; next: string; text: string; cls: string } {
  const who = s.people.find((p) => p.id === c.approver)?.name ?? '', q = c.quote, d = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), need = { text: 'Approval required', cls: 'needs', waits: who };
  const r = c.plan.find((x) => !x.sent);
  switch (c.phase) {
    case 'new': return { what: 'A new enquiry has arrived', waits: 'The agent', next: 'Start the agent', text: 'New', cls: 'new' };
    case 'ask': return { what: 'Details are missing', next: 'Send the questions', ...need };
    case 'wait': return { what: 'Questions sent', waits: c.customer, next: 'Read the answer', text: 'Waiting for reply', cls: 'wait' };
    case 'engineer': return { what: 'The use may not be safe', next: 'Allow a castor, or say no', ...need };
    case 'quote': return { what: `Quotation ready, ${inr(sumsOf(s, c).t.total)}`, next: `Send ${q!.no}`, ...need };
    case 'sent': return { what: `${q!.no} sent, ${inr(sumsOf(s, c).t.total)}`, waits: c.customer, next: r ? `Reminder on ${d(r.day)}` : 'Read the answer', text: 'Waiting for reply', cls: 'wait' };
    case 'heard': return { what: c.heard!.means, next: 'Send the answer', ...need };
    case 'stock': return { what: `Order accepted, ${c.stock!.short} castors short`, next: 'Send the message to production', ...need };
    case 'call': return { what: 'No answer to three reminders', next: 'Call the customer', ...need };
    case 'later': return { what: 'They need it later', waits: 'The day', next: `Ask again on ${d(c.remind)}`, text: 'On hold', cls: 'off' };
    case 'won': return { what: `Order received, ${inr(sumsOf(s, c).t.total)}`, waits: 'Nobody', next: 'Dispatch has it', text: 'Order won', cls: 'fin' };
    default: return { what: c.steps.at(-1)?.text ?? '', waits: 'Nobody', next: 'Closed', text: 'Closed', cls: 'off' };
  }
}
/** The person whose turn it is sees the buttons, everybody else sees who decides. */
export function Turn({ c, children }: { c: SCase; children: React.ReactNode }) {
  const s = useS(), { me, setMe } = useApp(), who = s.people.find((p) => p.id === c.approver);
  if (!who || me.id === who.id || (me.id === 'vikram' && who.id === 'neha')) return <div className="ac">{children}</div>;
  return <p className="sx-turn">{who.name}, {who.role}, decides this. <button className="b" onClick={() => setMe(who.id)}>Look as {who.name.split(' ')[0]}</button></p>;
}
