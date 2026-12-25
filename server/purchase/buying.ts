// The daily buying list: what must be ordered today so that it is here in time, how much, and which open orders can wait.
import type { Ledger, NewOrder, Source, World } from '../../shared/purchase.ts';
import { addWork, workBetween } from './calendar.ts';
import { comingOf, ledger, partOf, place, round, trust, trust as trustOf } from './engine.ts';

export const mainSource = (w: World, part: string, plant: number): Source | undefined => { const l = w.sources.filter((s) => s.part === part && s.approved === 'Yes'); return l.find((s) => s.note === `Plant ${plant}`) ?? l.find((s) => s.main) ?? l[0]; };
/** The first day a normal order, placed today, can be used: lead time, usual lateness of this supplier, and checking. */
export function normalDay(w: World, part: string, plant: number, days: string[]): number {
  const s = mainSource(w, part, plant); if (!s) return days.length;
  const check = partOf(w, part).check_days, go = (w.suppliers.find((x) => x.name === s.supplier)?.transit_days ?? 1) + trust(w, s.supplier).usual + check;
  // A supplier who is late with an older order cannot be earlier with a new one.
  const old = w.deliveries.filter((d) => d.supplier === s.supplier && d.part === part && !d.sent && d.told_on && d.leaves > d.due && d.leaves < '2099').map((d) => addWork(d.leaves, go, w.closed_days)).sort().at(-1) ?? '';
  const normal = addWork(w.day, s.lead_days + trust(w, s.supplier).safe + check, w.closed_days);
  return place(days, old > normal ? old : normal);
}
const nice = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function toOrder(w: World, all: Ledger[]): NewOrder[] {
  const out: NewOrder[] = [];
  for (const l of all) {
    const s = mainSource(w, l.part, l.plant), p = partOf(w, l.part); if (!s) continue;
    const lead = normalDay(w, l.part, l.plant, l.days), low = l.balance.findIndex((b, i) => i >= lead && b < l.safety - 0.005);
    // What happens before a normal order can be here is a rescue, not a normal order. One day of air, because the list is made every day.
    if (low < 0 || low > lead + 1) continue;
    const end = Math.min(l.days.length - 1, lead + p.cover_days), least = Math.min(...l.balance.slice(lead, end + 1)), need = l.safety - least;
    if (need <= 0) continue;
    const qty = Math.max(s.moq, Math.ceil(need / s.pack - 1e-9) * s.pack), out_ = l.stop >= lead ? `runs out on ${nice(l.days[l.stop])}` : `goes below ${p.safety_days} days of safety stock on ${nice(l.days[low])}`;
    out.push({ id: `N-${l.key}`, kind: 'order', po: '', part: l.part, plant: l.plant, supplier: s.supplier, qty, rate: s.rate, amount: Math.round(qty * s.rate), date: addWork(w.day, s.lead_days, w.closed_days), needed: l.days[low], was: '', delivery: '', skip: false,
      why: `With everything on order it ${out_}. ${s.supplier} needs ${s.lead_days} working days${trustOf(w, s.supplier).safe ? ` and can be ${trustOf(w, s.supplier).safe} late` : ''}, checking takes ${p.check_days}. ${need > s.moq ? `Need for ${p.cover_days} more days, rounded up to packs of ${s.pack}` : `Smallest order is ${s.moq.toLocaleString('en-IN')}`}.` });
  }
  return out.sort((a, b) => a.needed.localeCompare(b.needed) || b.amount - a.amount);
}

/** Open orders that come long before they are needed. Moving them later frees money and changes nothing in the plant. */
export function canWait(w: World, all: Ledger[]): NewOrder[] {
  const out: NewOrder[] = [];
  for (const d of w.deliveries.filter((x) => x.kind === 'order' && !x.sent && !x.moved)) {
    const l = all.find((x) => x.part === d.part && x.plant === d.plant), amount = Math.round(d.qty * d.rate); if (!l || amount < 25000 || l.stop >= 0) continue;
    const t = new Map(w.suppliers.map((s) => [s.name, trust(w, s.name)])), days = l.days;
    let best = '';
    for (const day of days) { if (workBetween(d.due, day, w.closed_days) < 6) continue; const moved = { ...w, deliveries: w.deliveries.map((x) => (x.id === d.id ? { ...x, due: day, leaves: '' } : x)) }; const m = ledger(moved, l.part, l.plant, l.need, t); if (m.balance.some((b, i) => b < l.safety - 0.005 && b < l.balance[i] - 0.005)) break; best = day; }
    if (!best) continue;
    const now = comingOf(w, d, t.get(d.supplier)!, days);
    out.push({ id: `L-${d.id}`, kind: 'later', po: d.po, part: d.part, plant: d.plant, supplier: d.supplier, qty: d.qty, rate: d.rate, amount, date: best, needed: '', was: d.due, delivery: d.id, skip: false, why: `Stock lasts ${l.stop < 0 && l.balance[now.at] !== undefined ? 'without it' : ''} past ${nice(best)}. On ${nice(d.due)} it would only lie in the store and tie up ₹${amount.toLocaleString('en-IN')}.`.replace('  ', ' ') });
  }
  return out.sort((a, b) => b.amount - a.amount);
}
export { round };
