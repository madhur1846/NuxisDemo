// Finds the cheapest way to keep a line running. It tries every combination of options, and for each one the amounts, also where pack sizes differ.
import type { Chosen, Ledger, Option, PlanRow, Way, World } from '../../shared/purchase.ts';
import { keyOf, ledgers, needs, plantOf, round } from './engine.ts';

const up = (q: number, o: Option) => Math.min(Math.max(Math.ceil(q / o.pack - 1e-9) * o.pack, o.moq), Math.max(o.most, o.moq));

/** For one set of options: how much of each is needed at least. Null when the set does not cover every day. */
function amounts(set: Option[], balance: number[]): { q: number[]; bal: number[] } {
  const bal = [...balance], q = set.map(() => 0);
  set.forEach((o, k) => { if (o.whole) { q[k] = o.most; for (let i = o.from; i < Math.min(bal.length, o.until); i++) bal[i] = round(bal[i] + o.most); } });
  // Day by day, a shortage is filled from the cheapest option that is there by then.
  const free = set.map((o, k) => ({ o, k })).filter((x) => !x.o.whole).sort((a, b) => a.o.unitCost - b.o.unitCost || a.o.from - b.o.from);
  for (let i = 0; i < bal.length; i++) for (const { o, k } of free) {
    if (bal[i] >= -0.005) break;
    if (o.from > i) continue;
    const next = up(q[k] - bal[i], o), more = next - q[k];
    if (more <= 0) continue;
    q[k] = next;
    for (let j = o.from; j < bal.length; j++) bal[j] = round(bal[j] + more);
  }
  return better(set, balance, q) ?? { q, bal };
}

/** Filling up day by day can miss a cheaper split when packs differ: 1,100 pieces are cheaper as 1,000 + 100 than as 2,000. This tries the splits that can still win, and drops the rest early. */
function better(set: Option[], balance: number[], q0: number[]): { q: number[]; bal: number[] } | null {
  const add = (bal: number[], o: Option, q: number) => (q ? bal.map((b, i) => (i >= o.from && i < (o.whole ? o.until : Infinity) ? round(b + q) : b)) : bal), used = q0.filter(Boolean).length;
  const free = set.map((o, k) => ({ o, k })).filter((x) => !x.o.whole); if (free.length < 2) return null;
  const covered = set.reduce((b, o, k) => add(b, o, q0[k]), balance); if (leftOf(covered) > 0.005) return null;
  const start = set.reduce((b, o, k) => (o.whole ? add(b, o, q0[k]) : b), balance), price = (o: Option, q: number) => o.fixedCost + o.unitCost * q;
  // Every step counts like ₹1,000, so an extra supplier has to be worth it.
  let best = free.reduce((a, x) => a + (q0[x.k] ? price(x.o, q0[x.k]) : 0), 0) - (set.length - used) * 1000 - 0.5, found: number[] | null = null, tries = 0;
  const go = (n: number, bal: number[], cost: number, q: number[]) => {
    if (tries++ > 4000) return;
    const lack = leftOf(bal), rest = free.slice(n), cheap = Math.min(...rest.map((x) => x.o.unitCost));
    if (rest.length ? cost + lack * cheap + rest.reduce((a, x) => a + x.o.fixedCost, 0) >= best : cost >= best) return;
    if (!rest.length) { if (lack <= 0.005) { best = cost; found = q; } return; }
    const { o, k } = rest[0], least = Math.max(o.moq, o.pack), most = Math.min(o.most, up(Math.max(lack, least), o)), set_ = (x: number) => q.map((y, i) => (i === k ? x : y));
    if (rest.length === 1) { const x = up(Math.max(lack, least), o); if (x <= o.most + 0.005) go(n + 1, add(bal, o, x), cost + price(o, x), set_(x)); return; }
    for (let x = most; x >= least - 0.005 && tries <= 4000; x = round(x - o.pack)) go(n + 1, add(bal, o, x), cost + price(o, x), set_(x));
  };
  go(0, start, 0, q0.map((x, k) => (set[k].whole ? x : 0)));
  return found ? { q: found, bal: set.reduce((b, o, k) => add(b, o, found![k]), balance) } : null;
}

const costOf = (o: Option, q: number) => (q > 0 ? Math.round(o.fixedCost + o.unitCost * q) : 0);
const leftOf = (bal: number[]) => round(Math.max(0, -Math.min(...bal)));

/** All ways for one shortage, the best first. */
export function waysFor(w: World, target: Ledger, options: Option[]): Way[] {
  const good = options.filter((o) => !o.no), swaps = good.filter((o) => o.kind === 'swap'), rest = good.filter((o) => o.kind !== 'swap').slice(0, 11);
  const plans: { swap: Option | null; balance: number[] }[] = [{ swap: null, balance: target.balance }, ...swaps.map((s) => ({ swap: s, balance: afterSwap(w, target, s) }))];
  const out: Way[] = [];
  for (const p of plans) for (let bits = 0; bits < 1 << rest.length; bits++) {
    const set = rest.filter((_, i) => bits & (1 << i));
    if (!set.length && !p.swap) continue;
    const { q, bal } = amounts(set, p.balance);
    if (set.some((_, i) => !q[i])) continue; // something in the set was not needed, a smaller set says the same
    const chosen: Chosen[] = set.map((o, i) => ({ id: o.id, kind: o.kind, title: o.title, detail: o.detail, qty: q[i], cost: costOf(o, q[i]), supplier: o.supplier, ref: o.ref, from: o.from, until: o.until, buy: 0 }));
    if (p.swap) chosen.push({ id: p.swap.id, kind: 'swap', title: p.swap.title, detail: p.swap.detail, qty: 0, cost: p.swap.fixedCost, supplier: '', ref: p.swap.ref, swap: p.swap.swap, from: p.swap.from, until: p.swap.until, buy: 0 });
    const left = leftOf(bal);
    out.push({ chosen, cost: chosen.reduce((a, c) => a + c.cost, 0), buy: 0, covers: left <= 0.005, left, balance: bal });
  }
  out.sort((a, b) => Number(b.covers) - Number(a.covers) || a.left - b.left || a.cost + a.chosen.length * 1000 - b.cost - b.chosen.length * 1000);
  return out;
}

export const swapped = (plan: PlanRow[], pairs: [string, string][]): PlanRow[] => {
  let out = plan;
  for (const [a, b] of pairs) { const x = out.find((r) => r.id === a)!, y = out.find((r) => r.id === b)!; out = out.map((r) => (r.id === a ? { ...r, date: y.date } : r.id === b ? { ...r, date: x.date } : r)); }
  return out;
};
function afterSwap(w: World, t: Ledger, s: Option): number[] {
  const need = needs(w, swapped(w.plan, s.swap!)).get(t.key) ?? t.need.map(() => 0);
  let b = t.usable;
  return t.days.map((_, i) => (b = round(b + t.into[i] - need[i])));
}

/** Two days of one line may change places when both customers still get their goods in time and the other product needs less of the part. */
export function swapOptions(w: World, t: Ledger): Option[] {
  const out: Option[] = [], per = (product: string) => { const b = w.bom.find((x) => x.product === product && x.part === t.part); return b ? b.per / (1 - b.scrap_pct / 100) : 0; };
  const rows = w.plan.filter((r) => plantOf(w, r.line) === t.plant && r.date >= w.day), name = (c: string) => w.products.find((p) => p.code === c)!.name;
  const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const one: { a: PlanRow; b: PlanRow; o: Option }[] = [];
  // Today and tomorrow stay as they are: the tools are already on the machines.
  for (const a of rows.filter((r) => per(r.product) > 0 && t.days.indexOf(r.date) >= 2)) for (const b of rows) {
    if (b.line !== a.line || b.date <= a.date || b.product === a.product || per(b.product) * b.qty >= per(a.product) * a.qty) continue;
    if (a.ship_by < b.date) continue; // the customer would get it too late
    one.push({ a, b, o: { id: `swap-${a.id}-${b.id}`, kind: 'swap', title: `Make ${name(b.product)} on ${short(a.date)} and ${name(a.product)} on ${short(b.date)}`, detail: `Both customers still get their goods in time`, supplier: '', from: t.days.indexOf(a.date), until: t.days.indexOf(b.date), most: 0, moq: 0, pack: 1, whole: true, unitCost: 0, fixedCost: w.lines.find((l) => l.id === a.line)!.change_cost, no: '', ref: a.line, swap: [[a.id, b.id]] } });
  }
  out.push(...one.map((x) => x.o));
  for (let i = 0; i < one.length; i++) for (let j = i + 1; j < one.length; j++) {
    const ids = [one[i].a.id, one[i].b.id, one[j].a.id, one[j].b.id];
    if (new Set(ids).size < 4) continue;
    out.push({ ...one[i].o, id: `${one[i].o.id}+${one[j].o.id}`, title: `${one[i].o.title}. ${one[j].o.title}`, fixedCost: one[i].o.fixedCost + one[j].o.fixedCost, swap: [...one[i].o.swap!, ...one[j].o.swap!] });
  }
  return out.slice(0, 60);
}

/** Material the other plant can give away: the lowest point of its own balance, less its safety stock. */
export const spareOf = (l: Ledger) => Math.max(0, Math.floor(Math.min(...l.balance) - l.safety));

/** True when a way does not bring a new shortage to any other part. */
export function harmless(before: Ledger[], after: Ledger[], target: string): boolean {
  return after.every((a) => a.key === target || a.short <= (before.find((b) => b.key === a.key)?.short ?? 0) + 0.005);
}
export { keyOf, ledgers };
