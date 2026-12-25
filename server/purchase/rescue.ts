// One shortage, from the numbers to a plan. Every option comes from an answer somebody gave, never from an assumption.
import type { Answer, Chosen, Delivery, Ledger, Option, Way, Work, World } from '../../shared/purchase.ts';
import { addWork } from './calendar.ts';
import { comingOf, firstDays, horizon, keyOf, ledgers, partOf, place, trust } from './engine.ts';
import { mainSource, normalDay } from './buying.ts';
import { harmless, laterOptions, planWith, spareOf, swapOptions, waysFor } from './solve.ts';
import { num, short } from './people.ts';
import { is } from './wish.ts';

export const FAR = '2099-12-31';
export const TRANSFER_COST = 4800; // one small vehicle between the two plants
export const placeName = (plant: number) => `Plant ${plant}`;

/** A part of an order for which nobody has named a day. It is in no calculation until somebody does. */
export const noDay = (d: Delivery) => d.kind === 'order' && !d.sent && !d.confirmed && d.leaves === FAR;
/** Writes a supplier's promise into the plan. One order can become several parts with their own days. What has no day does not count, and the agent asks again. */
export function writePromise(w: World, id: string, a: Answer) {
  const d = w.deliveries.find((x) => x.id === id); if (!d) return;
  if (!a.lots.length && !a.no && !a.unclear) return;
  const known = a.lots.reduce((s, l) => s + l.qty, 0), left = Math.round((d.qty - known) * 100) / 100, lots = left > 0.01 ? [...a.lots, { qty: left, date: a.no ? FAR : '' }] : a.lots;
  const rows: Delivery[] = lots.map((l, i) => ({ ...d, id: i ? `${d.id}${String.fromCharCode(97 + i)}` : d.id, qty: l.qty, leaves: l.date || FAR, told_on: w.day, confirmed: !!l.date }));
  w.deliveries = w.deliveries.flatMap((x) => (x.id === id ? rows : [x]));
}

export function optionsFor(w: World, work: Work, l: Ledger): Option[] {
  const out: Option[] = [], days = horizon(w), p = partOf(w, work.part), main = mainSource(w, work.part, work.plant), last = l.days.length;
  const base = { supplier: '', until: 9999, moq: 0, pack: 1, whole: false, unitCost: 0, fixedCost: 0, no: '', ref: '' };
  const late = (from: number) => (from >= last || (l.stop >= 0 && l.balance.slice(from).every((b) => b >= -0.005)) ? `Can be used from ${from < days.length ? short(days[from]) : 'after the plan'}, which is too late` : '');
  for (const a of work.asks.filter((x) => x.answered && x.answer)) {
    const ans = a.answer!;
    if (a.what === 'lot') {
      const s = w.stock.find((x) => x.id === a.ref); if (!s || s.state !== 'checking') continue;
      const lot = ans.lots[0], from = lot ? place(days, lot.date) : 9999;
      out.push({ ...base, id: `lot-${s.id}`, kind: 'check_lot', title: `Release lot ${s.lot} from quality`, detail: lot ? `${num(lot.qty)} ${p.unit}, usable from ${short(lot.date)}` : 'No date from Quality', from, most: lot?.qty ?? 0, whole: true, no: lot ? late(from) : 'Quality has not given a date', ref: s.id });
    }
    if (a.what === 'spare') {
      const got = ans.lots[0], from = place(days, addWork(got && got.date > w.day ? got.date : w.day, 1, w.closed_days));
      out.push({ ...base, id: `spare-${work.plant}`, kind: 'transfer', title: `Bring stock from ${placeName(work.plant === 1 ? 2 : 1)}`, detail: got ? `Up to ${num(got.qty)} ${p.unit}, more would leave them short` : 'Nothing to spare there', from, most: got?.qty ?? 0, fixedCost: TRANSFER_COST, no: got && got.qty > 0 ? late(from) : 'That plant needs its own stock', ref: '' });
    }
    if (a.what === 'supply') {
      for (const d of w.deliveries.filter((x) => (x.id === a.ref || x.id.startsWith(a.ref) && /^[a-z]*$/.test(x.id.slice(a.ref.length))) && !x.sent && !x.special && x.leaves && x.leaves !== FAR && x.confirmed)) {
        const s = w.suppliers.find((x) => x.name === d.supplier)!, t = trust(w, s.name), own = comingOf(w, d, t, days), fast = comingOf(w, { ...d, special: true }, t, days);
        if (fast.at >= own.at) continue;
        out.push({ ...base, id: `fast-${d.id}`, kind: 'special', supplier: s.name, title: `Collect ${num(d.qty)} ${p.unit} from ${s.name} with our own vehicle`, detail: `Leaves ${short(d.leaves)}, usable from ${short(fast.usable)} instead of ${short(own.usable)}`, from: fast.at, until: own.at, most: fast.good, whole: true, fixedCost: s.special_cost, no: late(fast.at), ref: d.id });
      }
    }
    if (a.what === 'payment') out.push({ ...base, id: `pay-${a.to}`, kind: 'payment', supplier: a.ref, title: `Pay the old bill of ${a.ref}`, detail: ans.lots[0] ? `Accounts pays on ${short(ans.lots[0].date)}` : 'Accounts gave no day', from: 9999, most: 0, no: 'The agent never pays. It planned with the day Accounts gave', ref: '' });
    if (a.what === 'source') {
      const s = w.sources.find((x) => x.part === work.part && x.supplier === a.to)!, sup = w.suppliers.find((x) => x.name === a.to)!, t = trust(w, a.to);
      if (ans.no || !ans.lots.length) { out.push({ ...base, id: `src-${a.to}`, kind: 'other_source', supplier: a.to, title: `Buy from ${a.to}`, detail: ans.no ? 'They have none' : 'No clear answer', from: 9999, most: 0, no: ans.no ? 'They cannot supply it now' : 'No clear answer from them', ref: '' }); continue; }
      // Only what they said themselves: what lies ready, and what they make new. The amount they did not name is not in the plan.
      const extra = Math.round((s.rate - (main?.rate ?? s.rate)) * 100) / 100, normal = addWork(w.day, Math.max(0, s.lead_days - sup.transit_days), w.closed_days);
      const offers = ans.lots.map((lot) => ({ qty: Math.floor(lot.qty / s.pack) * s.pack, date: lot.date, text: lot.date < normal ? `${num(lot.qty)} ${p.unit} ready` : `Promised: ${num(lot.qty)} ${p.unit}, leaves ${short(lot.date)}` })).filter((o) => o.qty > 0);
      for (const lot of offers) {
        const from = place(days, addWork(addWork(lot.date, sup.transit_days + t.usual, w.closed_days), p.check_days, w.closed_days));
        out.push({ ...base, id: `src-${a.to}-${lot.date}`, kind: 'other_source', supplier: a.to, title: `Buy from ${a.to}`, detail: `${lot.text}, ₹${s.rate} per ${p.unit}, ₹${extra} more than usual. Usable from ${from < days.length ? short(days[from]) : 'after the plan'}`, from, most: lot.qty, moq: Math.min(s.moq, lot.qty), pack: s.pack, unitCost: Math.max(0, extra), no: late(from), ref: lot.date });
      }
    }
  }
  for (const s of w.sources.filter((x) => x.part === work.part && x.approved === 'No')) out.push({ ...base, id: `no-${s.supplier}`, kind: 'other_source', supplier: s.supplier, title: `Buy from ${s.supplier}`, detail: `₹${s.rate} per ${p.unit}, ${s.lead_days} working days`, from: 9999, most: 0, no: s.note, ref: '' });
  for (const s of w.sources.filter((x) => x.part === work.part && x.approved === 'Yes' && x.supplier === main?.supplier)) out.push({ ...base, id: 'normal', kind: 'new_order', supplier: s.supplier, title: 'Place a normal order', detail: `${s.supplier}, ${s.lead_days} working days`, from: 9999, most: 0, no: last < days.length ? `Can be used from ${short(days[last])}, which is too late` : 'Too late', ref: '' });
  return out.map((o) => (!o.no && work.refused.some((r) => is(o, r)) ? { ...o, no: 'You did not want this' } : o));
}

/** The amount a person gave for a supplier, spread over what is ready first and what is made new. */
function keepAmounts(options: Option[], work: Work): Option[] {
  const out = options.map((o) => ({ ...o }));
  for (const [supplier, w] of Object.entries(work.wish?.qty ?? {})) {
    let left = w.qty;
    for (const o of out.filter((x) => x.kind === 'other_source' && x.supplier === supplier && !x.no).sort((a, b) => a.from - b.from)) {
      const q = Math.min(o.most, left); left -= q;
      if (q <= 0) o.no = 'Not needed with the amount you gave'; else Object.assign(o, { most: q, moq: Math.min(o.moq, q), pack: Math.min(o.pack, q), whole: !w.upto });
    }
  }
  return out;
}

/** The plan as it would be after this way. Nothing real changes until a person says yes, or the agent may do it alone. */
export function applyWay(w0: World, work: Work, chosen: Chosen[], poNumber: () => string): { world: World; made: Delivery[] } {
  const w: World = structuredClone(w0), made: Delivery[] = [], numbers = new Map<string, string>(); // one order per supplier, also when it comes in two parts
  for (const c of chosen) {
    if (c.kind === 'check_lot') { const s = w.stock.find((x) => x.id === c.ref), a = work.asks.find((x) => x.what === 'lot' && x.ref === c.ref); if (s && a?.answer?.lots[0]) s.ready = a.answer.lots[0].date; }
    if (c.kind === 'transfer') {
      const other = work.plant === 1 ? 2 : 1; let left = c.qty;
      for (const s of w.stock.filter((x) => x.part === work.part && x.plant === other && x.state === 'usable')) { const q = Math.min(s.qty, left); s.qty = Math.round((s.qty - q) * 100) / 100; left -= q; }
      made.push({ id: `T-${work.id}-${w.day}`, po: `TR-${work.id.replace(/\D/g, '')}`, kind: 'transfer', part: work.part, plant: work.plant, supplier: placeName(other), qty: c.qty, rate: 0, due: addWork(w.day, 1, w.closed_days), leaves: w.day, told_on: w.day, sent: '', arrives: '', special: false, confirmed: true });
    }
    if (c.kind === 'special') { const d = w.deliveries.find((x) => x.id === c.ref); if (d) d.special = true; }
    if (c.kind === 'other_source') {
      const s = w.sources.find((x) => x.part === work.part && x.supplier === c.supplier)!, sup = w.suppliers.find((x) => x.name === c.supplier)!, po = numbers.get(c.supplier) ?? poNumber();
      numbers.set(c.supplier, po);
      made.push({ id: `D-${po}${made.some((m) => m.po === po) ? 'b' : ''}`, po, kind: 'order', part: work.part, plant: work.plant, supplier: c.supplier, qty: c.qty, rate: s.rate, due: addWork(c.ref, sup.transit_days, w.closed_days), leaves: c.ref, told_on: w.day, sent: '', arrives: '', special: false, confirmed: false });
    }
    if (c.swap || c.moves) w.plan = planWith(w.plan, c);
  }
  w.deliveries.push(...made);
  return { world: w, made };
}

/** Every extra step is work for somebody and can go wrong, so it counts like ₹1,000. */
const weight = (x: Way) => x.cost + x.chosen.length * 1000;

export interface Solved { ledger: Ledger; full: Ledger; options: Option[]; ways: Way[]; swaps: Option[] }
/** Finds the ways, then tries each one on the whole plan: it must close this shortage and open no other. */
export function solve(w: World, work: Work): Solved {
  const before = ledgers(w), full = before.find((x) => x.key === keyOf(work.part, work.plant))!, n = normalDay(w, work.part, work.plant, full.days), l = firstDays(w, full, Math.max(1, n));
  const options = keepAmounts(optionsFor(w, work, l), work), wish = work.wish;
  const swaps = [...(wish?.late ? laterOptions(w, l, wish.late) : []), ...swapOptions(w, l).filter((s) => s.until < l.days.length)].filter((s) => !work.refused.some((r) => is(s, r)));
  const must = Object.entries(wish?.qty ?? {}).filter(([, q]) => !q.upto).flatMap(([s]) => options.filter((o) => o.kind === 'other_source' && o.supplier === s && !o.no).map((o) => o.id));
  const kept = (x: Way) => !wish || (wish.use.every((u) => x.chosen.some((c) => is(c, u))) && must.every((m) => x.chosen.some((c) => c.id === m)) && (wish.budget === null || x.cost <= wish.budget));
  const good: Way[] = [], seen = new Set<string>();
  for (const way of waysFor(w, l, [...options, ...swaps])) {
    if (!kept(way)) continue;
    const kinds = [...new Set(way.chosen.map((c) => (c.kind === 'swap' || c.kind === 'later' ? c.kind : c.supplier ? `${c.kind} ${c.supplier}` : c.id)))].sort().join('+'); if (seen.has(kinds)) continue;
    const look = (chosen: Chosen[]) => { const all = ledgers(applyWay(w, work, chosen, () => 'PO-new').world); return { after: all, mine: firstDays(w, all.find((x) => x.key === full.key)!, l.days.length) }; };
    let { after, mine } = look(way.chosen);
    // A few pieces of a new order are usually rejected. When exactly those are missing, a little more is ordered.
    const more = way.covers && mine.short > 0.005 ? way.chosen.find((c) => { const o = options.find((x) => x.id === c.id); return c.kind === 'other_source' && o && !o.whole && c.qty + Math.ceil((mine.short * 1.05) / o.pack) * o.pack <= o.most; }) : undefined;
    if (more) { const o = options.find((x) => x.id === more.id)!, add = Math.ceil((mine.short * 1.05) / o.pack) * o.pack, chosen = way.chosen.map((c) => (c === more ? { ...c, qty: c.qty + add, cost: Math.round(o.fixedCost + o.unitCost * (c.qty + add)) } : c)), next = look(chosen); if (next.mine.short < mine.short) { way.cost += chosen.find((c) => c.id === more.id)!.cost - more.cost; way.chosen = chosen; ({ after, mine } = next); } }
    if (!harmless(before, after, full.key)) continue;
    seen.add(kinds);
    good.push({ ...way, chosen: way.chosen.map((c) => ({ ...c, buy: c.kind === 'other_source' ? Math.round(c.qty * w.sources.find((s) => s.part === work.part && s.supplier === c.supplier)!.rate) : 0 })), covers: mine.short <= 0.005, left: mine.short, balance: mine.balance });
    if (good.length >= 40) break;
  }
  for (const g of good) g.buy = g.chosen.reduce((a, c) => a + c.buy, 0);
  good.sort((a, b) => Number(b.covers) - Number(a.covers) || (a.covers ? 0 : a.left - b.left) || weight(a) - weight(b));
  const full_ = good.filter((g) => g.covers), first = good[0], bought = first?.chosen.find((c) => c.kind === 'other_source'), rate = (s: string) => w.sources.find((x) => x.part === work.part && x.supplier === s)?.rate ?? 0;
  for (const o of options) if (!o.no && first && !first.chosen.some((c) => c.id === o.id)) {
    const less = o.kind === 'other_source' && bought && rate(o.supplier) < rate(bought.supplier) ? `₹${num((rate(bought.supplier) - rate(o.supplier)) * bought.qty)} cheaper, but ` : '';
    o.why = l.stop >= 0 && o.from > l.stop ? `${less}usable only from ${short(l.days[o.from])}. ${num(-l.balance[l.stop])} ${partOf(w, work.part).unit} are missing on ${short(l.days[l.stop])} already`.replace(/^u/, 'U') : 'Possible, but dearer or not needed';
  }
  return { ledger: l, full, swaps, options: [...options, ...swaps.filter((s) => good[0]?.chosen.some((c) => c.id === s.id))], ways: (full_.length ? full_ : good).slice(0, 3) };
}
export const spareQty = (w: World, part: string, plant: number) => { const l = ledgers(w).find((x) => x.part === part && x.plant === plant); if (!l) return 0; return Math.min(spareOf(firstDays(w, l, Math.max(1, normalDay(w, part, plant, l.days)))), Math.floor(w.stock.filter((s) => s.part === part && s.plant === plant && s.state === 'usable').reduce((a, s) => a + s.qty, 0))); };
