// The arithmetic of material. No AI here: the same data always gives the same answer.
// Need of a part on a day = pieces planned × quantity per piece ÷ (1 − process scrap).
// Balance of a day = usable stock + everything usable by then − everything needed by then.
import type { Coming, Delivery, Ledger, Part, Past, PlanRow, Trust, World } from '../../shared/purchase.ts';
import { addWork, workBetween, workDays } from './calendar.ts';

export const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
export const keyOf = (part: string, plant: number) => `${part}|${plant}`;
export const horizon = (w: World) => workDays(w.day, w.plan.reduce((a, r) => (r.date > a ? r.date : a), w.day), w.closed_days);
/** The first working day of the plan that is not before this date. After the plan it is the number of days. */
export const place = (days: string[], iso: string) => { const i = days.findIndex((d) => d >= iso); return i < 0 ? days.length : i; };
export const partOf = (w: World, code: string): Part => w.parts.find((p) => p.code === code)!;
export const plantOf = (w: World, line: string) => w.lines.find((l) => l.id === line)!.plant;

/** Need per part and plant for every day of the plan. */
export function needs(w: World, plan: PlanRow[] = w.plan): Map<string, number[]> {
  const days = horizon(w), out = new Map<string, number[]>();
  for (const r of plan) {
    const at = days.indexOf(r.date);
    if (at < 0) continue;
    for (const b of w.bom.filter((x) => x.product === r.product)) {
      const k = keyOf(b.part, plantOf(w, r.line)), l = out.get(k) ?? days.map(() => 0);
      l[at] += (r.qty * b.per) / (1 - b.scrap_pct / 100);
      out.set(k, l);
    }
  }
  return out;
}

/** The same material, only for the first days. */
export function firstDays(w: World, l: Ledger, n: number): Ledger {
  const balance = l.balance.slice(0, n), pieces = new Map<string, number>();
  let worst = 0;
  balance.forEach((b, i) => {
    const more = Math.max(0, -b - worst); worst = Math.max(worst, -b);
    if (more > 0.005 && l.need[i] > 0) for (const r of w.plan.filter((x) => x.date === l.days[i] && plantOf(w, x.line) === l.plant)) if (w.bom.some((x) => x.product === r.product && x.part === l.part)) pieces.set(r.product, (pieces.get(r.product) ?? 0) + Math.ceil(Math.min(1, more / l.need[i]) * r.qty));
  });
  const list = [...pieces].map(([product, qty]) => ({ product, qty })), stop = balance.findIndex((b) => b < -0.005);
  return { ...l, days: l.days.slice(0, n), need: l.need.slice(0, n), into: l.into.slice(0, n), paper: l.paper.slice(0, n), balance, stop, paperStop: l.paperStop < n ? l.paperStop : -1, short: round(Math.max(0, -Math.min(...balance))), pieces: list, heldUp: Math.round(list.reduce((a, x) => a + x.qty * w.products.find((q) => q.code === x.product)!.price, 0)), state: stop >= 0 ? 'stop' : l.state === 'stop' ? 'ok' : l.state, cover: stop >= 0 ? stop : n };
}

/** What the last deliveries say about a supplier: usual delay (the middle one) and safe delay (4 of 5 deliveries were not later than this). */
export function trust(w: World, supplier: string): Trust {
  const l = w.past.filter((p) => p.supplier === supplier).sort((a, b) => a.promised.localeCompare(b.promised)).slice(-12);
  const late = l.map((p) => workBetween(p.promised, p.arrived, w.closed_days)).sort((a, b) => a - b);
  const at = (share: number) => (late.length ? late[Math.max(0, Math.ceil(share * late.length) - 1)] : 0);
  const sum = (k: 'qty' | 'accepted') => l.reduce((a, p: Past) => a + p[k], 0);
  return { supplier, deliveries: l.length, onTime: l.length ? late.filter((x) => x === 0).length / l.length : 1, usual: at(0.5), safe: at(0.8), good: l.length >= 5 ? round(sum('accepted') / sum('qty'), 4) : 1 };
}

/** When a delivery can really be used. The reason is written down, so a person can check it. */
export function comingOf(w: World, d: Delivery, t: Trust, days: string[]): Coming {
  const s = w.suppliers.find((x) => x.name === d.supplier), part = partOf(w, d.part), c = w.closed_days;
  let arrive: string, why: string;
  if (d.sent) { arrive = d.arrives; why = d.kind === 'transfer' ? 'On the road from the other plant' : 'Already on the road'; }
  else if (d.leaves) {
    const from = d.leaves < w.day ? w.day : d.leaves, go = d.special ? s?.special_days ?? 1 : s?.transit_days ?? 1;
    const slip = d.special || d.kind === 'transfer' ? 0 : t.usual;
    arrive = addWork(addWork(from, go, c), slip, c);
    why = d.special ? 'Our own vehicle collects it' : `Promised${slip ? `, plus the usual ${slip} day${slip > 1 ? 's' : ''} of delay` : ''}`;
  } else {
    const from = d.due < w.day ? w.day : d.due;
    arrive = addWork(from, t.safe, c);
    why = d.due < w.day ? `Overdue since ${d.due}` : t.safe ? `4 of 5 deliveries of ${d.supplier} come within ${t.safe} day${t.safe > 1 ? 's' : ''} after the date` : `${d.supplier} is usually on time`;
  }
  const usable = addWork(arrive, d.kind === 'transfer' ? 0 : part.check_days, c);
  return { id: d.id, po: d.po, from: d.supplier, qty: d.qty, good: round(d.qty * (d.kind === 'transfer' ? 1 : t.good)), due: d.due, arrive, usable, at: place(days, usable), why };
}

const running = (days: string[], start: number, into: number[], need: number[]) => { let b = start; return days.map((_, i) => (b = round(b + into[i] - need[i]))); };

export function ledger(w: World, part: string, plant: number, need: number[], trusts: Map<string, Trust>): Ledger {
  const days = horizon(w), p = partOf(w, part), stock = w.stock.filter((s) => s.part === part && s.plant === plant), sum = (st: string) => round(stock.filter((s) => s.state === st).reduce((a, s) => a + s.qty, 0));
  const into = days.map(() => 0), onPaper = days.map(() => 0);
  const coming = w.deliveries.filter((d) => d.part === part && d.plant === plant).map((d) => comingOf(w, d, trusts.get(d.supplier) ?? trust(w, d.supplier), days)).sort((a, b) => a.usable.localeCompare(b.usable));
  for (const c of coming) {
    if (c.at < days.length) into[c.at] = round(into[c.at] + c.good);
    const at = place(days, c.due); if (at < days.length) onPaper[at] += c.qty;
  }
  // A lot in quality counts after its normal checking time. One that is already late counts only when Quality has given a day.
  for (const s of stock.filter((x) => x.state === 'checking')) {
    const normal = addWork(s.since, p.check_days, w.closed_days), ready = s.ready || (normal < w.day ? '' : normal), at = ready ? place(days, ready) : days.length;
    if (at < days.length) into[at] = round(into[at] + s.qty);
    onPaper[0] += s.qty;
  }
  const usable = sum('usable'), balance = running(days, usable, into, need), paper = running(days, usable, onPaper, need);
  const daily = need.reduce((a, b) => a + b, 0) / Math.max(1, days.length), safety = round(daily * p.safety_days, 0);
  const stop = balance.findIndex((b) => b < -0.005), short = round(Math.max(0, -Math.min(...balance)));
  // Which pieces cannot be made: every new shortage is charged to the products planned that day.
  let worst = 0; const pieces = new Map<string, number>();
  balance.forEach((b, i) => {
    const more = Math.max(0, -b - worst); worst = Math.max(worst, -b);
    if (more > 0.005 && need[i] > 0) for (const r of w.plan.filter((x) => x.date === days[i] && plantOf(w, x.line) === plant)) {
      const bom = w.bom.find((x) => x.product === r.product && x.part === part);
      if (bom) pieces.set(r.product, (pieces.get(r.product) ?? 0) + Math.ceil(Math.min(1, more / need[i]) * r.qty));
    }
  });
  const list = [...pieces].map(([product, qty]) => ({ product, qty }));
  const thin = balance.findIndex((b, i) => b < safety && i < days.length - p.safety_days);
  return {
    key: keyOf(part, plant), part, plant, days, need: need.map((x) => round(x)), into, balance, paper, usable, checking: sum('checking'), safety, coming, stop, paperStop: paper.findIndex((b) => b < -0.005), short,
    heldUp: Math.round(list.reduce((a, x) => a + x.qty * w.products.find((q) => q.code === x.product)!.price, 0)), pieces: list,
    state: stop >= 0 ? 'stop' : thin >= 0 ? 'thin' : 'ok', cover: stop >= 0 ? stop : days.length,
  };
}

export function ledgers(w: World, plan?: PlanRow[]): Ledger[] {
  const t = new Map(w.suppliers.map((s) => [s.name, trust(w, s.name)]));
  return [...needs(w, plan)].map(([k, need]) => { const [part, plant] = k.split('|'); return ledger(w, part, Number(plant), need, t); });
}
