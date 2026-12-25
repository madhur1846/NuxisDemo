// The same weeks without the agent, for comparison: the ERP plans with its own dates, buys by its own list, and nobody asks anybody.
import type { World } from '../shared/purchase.ts';
import { addWork } from '../server/purchase/calendar.ts';
import { dispatch, makeToday, morning } from '../server/purchase/day.ts';
import { horizon, needs, partOf, place } from '../server/purchase/engine.ts';
import { mainSource } from '../server/purchase/buying.ts';
import { events } from '../server/purchase/people.ts';

export function withoutAgent(start: World, until: string): { stops: { day: string; text: string; lost: number }[]; lost: number } {
  const w = structuredClone(start), stops: { day: string; text: string; lost: number }[] = []; let n = 900;
  while (w.day < until) {
    const days = horizon(w);
    for (const [k, need] of needs(w)) {
      const [part, pl] = k.split('|'), plant = Number(pl), s = mainSource(w, part, plant), p = partOf(w, part); if (!s) continue;
      let b = w.stock.filter((x) => x.part === part && x.plant === plant).reduce((a, x) => a + x.qty, 0); const at = place(days, addWork(w.day, s.lead_days, w.closed_days)), safety = (need.reduce((a, x) => a + x, 0) / Math.max(1, days.length)) * p.safety_days;
      const bal = days.map((d, i) => (b += w.deliveries.filter((x) => x.part === part && x.plant === plant && place(days, x.due) === i).reduce((a, x) => a + x.qty, 0) - need[i]));
      if (!(bal[at] < safety)) continue;
      const least = Math.min(...bal.slice(at, at + p.cover_days + 1)), qty = Math.max(s.moq, Math.ceil((safety - least) / s.pack) * s.pack);
      w.deliveries.push({ id: `D-E${++n}`, po: `PO-E${n}`, kind: 'order', part, plant, supplier: s.supplier, qty, rate: s.rate, due: addWork(w.day, s.lead_days, w.closed_days), leaves: '', told_on: '', sent: '', arrives: '', special: false, confirmed: true });
    }
    for (const x of [...makeToday(w), ...dispatch(w)]) if (x.kind === 'stop') stops.push({ day: w.day, text: x.text, lost: x.lost ?? 0 });
    w.day = addWork(w.day, 1, w.closed_days); morning(w);
    for (const e of events().filter((x) => x.date === w.day)) {
      if (e.type === 'count') { const s = w.stock.find((x) => x.part === e.part && x.plant === Number(e.plant) && x.state === 'usable'); if (s) s.qty = Math.max(0, s.qty + Number(e.qty)); }
      if (e.type === 'demand') for (const r of w.plan.filter((x) => x.product === e.product && x.date > w.day)) r.qty = Math.round(r.qty * (1 + Number(e.qty) / 100));
    }
  }
  return { stops, lost: stops.reduce((a, s) => a + s.lost, 0) };
}
