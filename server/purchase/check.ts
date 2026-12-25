// How the Ordering agent checks a plan or an order. It does not use the sums of the Shortage agent: it goes through the days of the changed plan itself.
import type { NewOrder, Way, Work, World } from '../../shared/purchase.ts';
import type { Check } from '../../shared/team.ts';
import { inr } from '../rules.ts';
import { comingOf, partOf, trust } from './engine.ts';
import { addWork, workBetween } from './calendar.ts';
import { num, short } from './people.ts';
import { applyWay } from './rescue.ts';

/** What is left of one material at the end of each day, counted by hand: stock, plus what becomes usable, minus what the lines take. */
function count(w: World, part: string, plant: number, days: string[]): number[] {
  const p = partOf(w, part), lines = new Set(w.lines.filter((l) => l.plant === plant).map((l) => l.id)), in_: Record<string, number> = {};
  let left = 0;
  for (const s of w.stock) if (s.part === part && s.plant === plant) {
    if (s.state === 'usable') left += s.qty;
    if (s.state === 'checking') { const normal = addWork(s.since, p.check_days, w.closed_days), day = s.ready || (normal < w.day ? '' : normal); if (day) in_[day < days[0] ? days[0] : day] = (in_[day < days[0] ? days[0] : day] ?? 0) + s.qty; }
  }
  for (const d of w.deliveries) if (d.part === part && d.plant === plant) { const c = comingOf(w, d, trust(w, d.supplier), days), day = c.usable < days[0] ? days[0] : c.usable; in_[day] = (in_[day] ?? 0) + c.good; }
  let at = '';
  return days.map((day) => {
    for (const [k, q] of Object.entries(in_)) if (k > at && k <= day) left += q;
    at = day;
    for (const r of w.plan) if (r.date === day && lines.has(r.line)) for (const b of w.bom) if (b.product === r.product && b.part === part) left -= (r.qty * b.per) / (1 - b.scrap_pct / 100);
    return left;
  });
}
const firstRed = (l: number[]) => { const i = l.findIndex((x) => x < -0.5); return i < 0 ? 999 : i; };

export function checkPlan(w: World, work: Work, way: Way): Check[] {
  const next = applyWay(w, work, way.chosen, () => 'PO-check').world, days = work.before!.days, unit = partOf(w, work.part).unit, out: Check[] = [];
  const all = [...new Set(w.plan.map((r) => r.date))].filter((d) => d >= w.day).sort(), mine = count(next, work.part, work.plant, days), low = Math.min(...mine), red = firstRed(mine);
  const lost = Math.max(0, -low), same = way.covers ? red === 999 : Math.abs(lost - way.left) < 1;
  out.push({ ok: same, text: way.covers ? 'The line keeps running' : `${num(way.left)} ${unit} stay missing, as the plan says`, detail: red === 999 ? `Added up again for ${days.length} days. The lowest day is ${short(days[mine.indexOf(low)])} with ${num(low)} ${unit} left.` : `By my count ${num(lost)} ${unit} are missing, first on ${short(days[red])}.` });
  const keys = [...new Set(w.stock.map((s) => `${s.part}|${s.plant}`))].filter((k) => k !== `${work.part}|${work.plant}`);
  const hurt = keys.find((k) => { const [part, plant] = k.split('|'), n = Number(plant); return firstRed(count(next, part, n, all)) < firstRed(count(w, part, n, all)); });
  out.push({ ok: !hurt, text: 'No other line loses its material', detail: hurt ? `${partOf(w, hurt.split('|')[0]).name} in Plant ${hurt.split('|')[1]} would run out earlier.` : `${keys.length} other materials counted again.` });
  const buys = way.chosen.filter((c) => c.kind === 'other_source'), names = [...new Set(buys.map((c) => c.supplier))], src = (s: string) => w.sources.find((x) => x.part === work.part && x.supplier === s);
  if (names.length) {
    const bad = names.find((s) => src(s)?.approved !== 'Yes');
    out.push({ ok: !bad, text: 'Only approved suppliers', detail: bad ? `${bad} is not approved for this material.` : `${names.join(' and ')} may supply this material.` });
    const wrong = names.find((s) => { const x = src(s)!, q = buys.filter((c) => c.supplier === s).reduce((a, c) => a + c.qty, 0); return !x || q < x.moq - 0.01; });
    out.push({ ok: !wrong, text: 'The amounts can be ordered', detail: wrong ? `${wrong} sells at least ${num(src(wrong)?.moq ?? 0)} ${unit}.` : `Not below the smallest order: ${names.map((s) => `${num(src(s)!.moq)} ${unit} at ${s}`).join(', ')}.` });
  }
  if (names.length) {
    const said = (s: string) => work.asks.filter((a) => a.what === 'source' && a.to === s && a.answered).reduce((n, a) => n + (a.answer?.lots ?? []).reduce((m, l) => m + l.qty, 0), 0), take = (s: string) => buys.filter((c) => c.supplier === s).reduce((a, c) => a + c.qty, 0), over = names.find((s) => take(s) > said(s) + 0.01);
    out.push({ ok: !over, text: 'Only what a supplier promised is counted', detail: over ? `${over} promised ${num(said(over))} ${unit}, the plan takes ${num(take(over))}.` : `${names.map((s) => `${s} promised ${num(said(s))} ${unit}, the plan takes ${num(take(s))}`).join('. ')}.` });
  }
  const sum = way.chosen.reduce((a, c) => a + c.cost, 0), buy = buys.reduce((a, c) => a + Math.round(c.qty * (src(c.supplier)?.rate ?? 0)), 0);
  out.push({ ok: Math.abs(sum - way.cost) <= 1 && Math.abs(buy - way.buy) <= 1, text: 'The cost is added up right', detail: `${inr(sum)} extra${buy ? `, orders of ${inr(buy)}` : ''}.` });
  if (way.chosen.some((c) => c.kind === 'swap')) { const late = (x: World) => x.plan.filter((r) => r.ship_by && r.date > r.ship_by).length; out.push({ ok: late(next) <= late(w), text: 'Customers still get their goods in time', detail: 'Every changed production day against the delivery day of the customer.' }); }
  const later = way.chosen.find((c) => c.kind === 'later');
  if (later) {
    const allowed = work.wish?.late ?? 0, days = (r: { ship_by: string; date: string }) => workBetween(r.ship_by, r.date, w.closed_days), late = next.plan.filter((r) => r.date > r.ship_by && days(r) > days(w.plan.find((x) => x.id === r.id)!)), worst = Math.max(0, ...late.map(days)), wrong = late.find((r) => !w.bom.some((b) => b.product === r.product && b.part === work.part));
    out.push({ ok: worst <= allowed && !wrong, text: 'Goods are late only as much as you allowed', detail: wrong ? `Goods for ${w.products.find((p) => p.code === wrong.product)!.customer} would be late too.` : worst ? `At most ${worst} working day${worst > 1 ? 's' : ''} late, you allowed ${allowed}. No other customer gets the goods later.` : 'No customer gets the goods later than promised.' });
    const twice = next.plan.some((r, i) => next.plan.some((x, j) => j > i && x.line === r.line && x.date === r.date)); out.push({ ok: !twice, text: 'Every line makes one product a day', detail: twice ? 'Two products are planned for the same day.' : 'Counted again for the changed production plan.' });
  }
  return out;
}

/** The daily order list, line by line. */
export function checkList(w: World, orders: NewOrder[]): Check[] {
  const l = orders.filter((o) => !o.skip), buy = l.filter((o) => o.kind === 'order'), src = (o: NewOrder) => w.sources.find((s) => s.part === o.part && s.supplier === o.supplier), name = (o: NewOrder) => partOf(w, o.part).name, unit = (o: NewOrder) => partOf(w, o.part).unit;
  const one = (text: string, fine: string, wrong: (o: NewOrder) => string, of = buy): Check[] => { if (!of.length) return []; const bad = of.map((o) => wrong(o)).filter(Boolean); return [{ text, ok: !bad.length, detail: bad.length ? bad.join(' ') : fine }]; };
  return [
    ...one('Every supplier is approved', `${buy.length} lines against the list of approved sources.`, (o) => (src(o)?.approved === 'Yes' ? '' : `${o.supplier} is not approved for ${name(o)}.`)),
    ...one('Every price is the contract price', 'Price and amount of each line added up again.', (o) => (src(o) && Math.abs(src(o)!.rate - o.rate) < 0.001 && Math.abs(o.qty * o.rate - o.amount) <= 1 ? '' : `The price of ${name(o)} is not the one in the contract, ₹${src(o)?.rate}.`)),
    ...one('Smallest order and packs are kept', 'No supplier has to send the order back.', (o) => { const s = src(o); return s && (o.qty < s.moq - 0.01 || Math.abs(o.qty / s.pack - Math.round(o.qty / s.pack)) > 0.001) ? `${o.supplier} sells ${name(o)} from ${num(s.moq)} ${unit(o)} in packs of ${num(s.pack)}.` : ''; }),
    ...one('The supplier can make the date', 'Every date against the lead time.', (o) => { const s = src(o), first = s ? addWork(w.day, s.lead_days, w.closed_days) : ''; return o.date < first ? `${o.supplier} needs until ${short(first)} for ${name(o)}.` : ''; }),
    ...one('Nothing is ordered twice', 'Every line against the open orders.', (o) => { const x = w.deliveries.find((y) => y.kind === 'order' && y.part === o.part && y.plant === o.plant && y.supplier === o.supplier && Math.abs(y.qty - o.qty) < 0.01 && y.due === o.date); return x ? `${name(o)} for ${short(o.date)} is already ordered with ${x.po}.` : ''; }),
    ...one('Moving orders later stops no line', 'Counted again without these goods until the new day.', (o) => { const days = [...new Set(w.plan.map((r) => r.date))].filter((x) => x >= w.day).sort(), next = structuredClone(w), x = next.deliveries.find((y) => y.id === o.delivery); if (x) { x.due = o.date; x.leaves = ''; } return firstRed(count(next, o.part, o.plant, days)) < firstRed(count(w, o.part, o.plant, days)) ? `Without ${o.po} the ${name(o)} runs out.` : ''; }, l.filter((o) => o.kind === 'later')),
  ];
}
