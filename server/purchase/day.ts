// One working day of the two plants: goods come in, are checked, used up, and new goods leave the suppliers.
// The agent does not see this file's inside knowledge. It sees only stock, deliveries and what people tell it.
import type { Delivery, World } from '../../shared/purchase.ts';
import { addWork, workBetween } from './calendar.ts';
import { keyOf, partOf, plantOf, round, trust } from './engine.ts';
import { truthOf } from './people.ts';

export interface DayNews { kind: 'good' | 'bad' | 'plain' | 'stop'; text: string; delivery?: string; part?: string; plant?: number; rejected?: number; /** Quality has looked at this order: how much of it is good. */ passed?: number; po?: string; arrived?: number; supplier?: string; lost?: number }
const pretty = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 1 });
/** A small, fixed difference per order, so the same day always plays the same way. */
const pick = (id: string, n: number) => (n ? [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) % n : 0);

/** The day it really leaves the supplier. Empty while it will not leave at all. */
export function reallyLeaves(w: World, d: Delivery): string {
  const truth = truthOf(d.supplier, d.po, d.part), s = w.suppliers.find((x) => x.name === d.supplier), t = trust(w, d.supplier);
  if (d.kind !== 'order') return d.leaves;
  if (d.leaves) return d.leaves === d.told_on ? d.leaves : addWork(d.leaves, d.special ? 0 : truth?.lots.length ? 0 : truth?.slip ?? 0, w.closed_days);
  if (truth?.lots.length) return truth.payment ? '' : truth.lots[truth.lots.length - 1].date;
  const plan = addWork(d.due, pick(d.id, t.safe + 1), w.closed_days);
  let day = plan; for (let i = 0; i < (s?.transit_days ?? 1); ) { const x = new Date(`${day}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); day = x.toISOString().slice(0, 10); if (x.getUTCDay() !== 0) i++; }
  return day;
}

/** Makes what is planned for today. Material that is not there stops the line. */
export function makeToday(w: World): DayNews[] {
  const news: DayNews[] = [];
  for (const r of w.plan.filter((x) => x.date === w.day)) {
    const plant = plantOf(w, r.line), need = w.bom.filter((b) => b.product === r.product).map((b) => ({ part: b.part, qty: (r.qty * b.per) / (1 - b.scrap_pct / 100) }));
    const have = (part: string) => w.stock.filter((s) => s.part === part && s.plant === plant && s.state === 'usable').reduce((a, s) => a + s.qty, 0);
    const least = need.map((n) => ({ ...n, share: Math.min(1, (have(n.part) + 0.01) / n.qty) })).sort((a, b) => a.share - b.share)[0], share = least?.share ?? 1;
    for (const n of need) { let take = n.qty * share; for (const s of w.stock.filter((x) => x.part === n.part && x.plant === plant && x.state === 'usable')) { const q = Math.min(s.qty, take); s.qty = round(s.qty - q); take -= q; } }
    if (share < 0.999) { const p = w.products.find((x) => x.code === r.product)!, lost = Math.ceil(r.qty * (1 - share)); news.push({ kind: 'stop', part: least.part, plant, lost: lost * p.price, text: `${w.lines.find((l) => l.id === r.line)!.name} stopped: ${partOf(w, least.part).name} ran out. ${pretty(lost)} pieces of ${p.name} were not made.` }); }
  }
  w.stock = w.stock.filter((s) => s.qty > 0.001);
  return news;
}

/** What leaves the suppliers on this day. */
export function dispatch(w: World): DayNews[] {
  const news: DayNews[] = [];
  for (const d of w.deliveries.filter((x) => !x.sent)) {
    const go = reallyLeaves(w, d); if (!go || go > w.day || (d.ack && d.ack !== 'accepted')) continue;
    const s = w.suppliers.find((x) => x.name === d.supplier);
    d.sent = w.day; d.arrives = addWork(w.day, d.kind === 'transfer' ? 1 : d.special ? s!.special_days : s?.transit_days ?? 1, w.closed_days);
    news.push({ kind: 'plain', delivery: d.id, part: d.part, plant: d.plant, text: `${pretty(d.qty)} ${partOf(w, d.part).unit} of ${partOf(w, d.part).name} left ${d.kind === 'transfer' ? `Plant ${d.plant === 1 ? 2 : 1}` : d.supplier} (${d.po}).` });
  }
  return news;
}

/** The morning: goods arrive, and lots that were checked can be used. */
export function morning(w: World): DayNews[] {
  const news: DayNews[] = []; let n = w.stock.length;
  const add = (d: Delivery, state: 'usable' | 'checking') => w.stock.push({ id: `S-${w.day}-${++n}`, part: d.part, plant: d.plant, place: state === 'usable' ? 'Main store' : 'Incoming check', state, qty: d.qty, since: w.day, lot: d.po });
  for (const d of w.deliveries.filter((x) => x.sent && x.arrives <= w.day)) {
    const p = partOf(w, d.part), free = d.kind === 'transfer' || p.check_days === 0;
    add(d, free ? 'usable' : 'checking');
    if (d.kind === 'order') w.past.push({ supplier: d.supplier, part: d.part, promised: d.due, arrived: w.day, qty: d.qty, accepted: d.qty });
    const late = d.kind === 'order' ? workBetween(d.due, w.day, w.closed_days) : 0;
    news.push({ kind: 'good', delivery: d.id, po: d.po, arrived: d.qty, part: d.part, plant: d.plant, text: `${pretty(d.qty)} ${p.unit} of ${p.name} arrived in Plant ${d.plant} (${d.po})${late ? `, ${late} day${late > 1 ? 's' : ''} after the date` : ''}.` });
  }
  w.deliveries = w.deliveries.filter((x) => !(x.sent && x.arrives <= w.day));
  for (const s of w.stock.filter((x) => x.state === 'checking')) {
    const p = partOf(w, s.part), normal = addWork(s.since, p.check_days, w.closed_days);
    if (s.ready ? s.ready > w.day : normal > w.day || (s.place === 'Incoming check' && s.lot.startsWith('AT-'))) continue;
    const past = [...w.past].reverse().find((x) => x.part === s.part && x.arrived === s.since && x.qty === s.qty), truth = past ? truthOf(past.supplier, s.lot, s.part) : null;
    const bad = truth?.reject ? Math.round((s.qty * truth.reject) / 100) : 0;
    if (past) news.push({ kind: 'plain', part: s.part, plant: s.plant, po: s.lot, passed: s.qty - bad, supplier: past.supplier, text: `Quality passed ${pretty(s.qty - bad)} ${p.unit} of ${p.name} from ${past.supplier} (${s.lot}).` });
    s.state = 'usable'; s.place = 'Main store'; delete s.ready; s.since = w.day;
    if (bad) { s.qty -= bad; past!.accepted -= bad; news.push({ kind: 'bad', part: s.part, plant: s.plant, rejected: bad, supplier: past!.supplier, text: `Quality rejected ${pretty(bad)} ${p.unit} of ${p.name} from ${past!.supplier}.` }); }
  }
  // The same material in the same store is one pile.
  const pile = new Map<string, (typeof w.stock)[number]>();
  w.stock = w.stock.filter((s) => { if (s.state !== 'usable') return true; const k = keyOf(s.part, s.plant), a = pile.get(k); if (!a) { pile.set(k, s); return true; } a.qty = round(a.qty + s.qty); return false; });
  return news;
}
