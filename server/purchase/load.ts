// Reads data/purchase. The column names are plain, so an export from Dynamics 365 or Excel can take the place of each file.
import { existsSync } from 'node:fs';
import { company, parseCsv, readText, safePath } from '../data.ts';
import type { Buyer, World } from '../../shared/purchase.ts';
import { calendarDays, works } from './calendar.ts';

/** The columns every file must have. Files in MAY_BE_EMPTY may have no rows, but they must be there: "no open orders" and "no file" are not the same. */
const COLUMNS: Record<string, string> = {
  production_plan: 'id,date,line,product,qty,ship_by', closed_days: 'date', parts: 'code,name,unit,group,check_days,safety_days,cost,cover_days', bom: 'product,part,per,scrap_pct', products: 'code,name,customer,price', lines: 'id,plant,name,change_cost',
  stock: 'id,part,plant,place,state,qty,since,lot', suppliers: 'name,city,transit_days,special_days,special_cost,contact,phone,boss,how,language', approved_sources: 'part,supplier,rate,moq,pack,lead_days,approved,main,note', past_deliveries: 'supplier,part,promised,arrived,qty,accepted', open_orders: 'po,part,plant,supplier,qty,rate,due,confirmed',
};
const MAY_BE_EMPTY = ['closed_days', 'open_orders', 'past_deliveries'];
/** Missing data is never read as zero. The agents do not start on it, and the screen says which file it is. */
export class DataMissing extends Error {}
function read(name: string) {
  const file = `purchase/${name}.csv`; if (!existsSync(safePath(file))) throw new DataMissing(`${name}.csv is missing. The agents do not work without it, because missing data is not the same as zero. Put the file back into data/purchase.`);
  const text = readText(file), have = (text.replace(/^\uFEFF/, '').split(/\r?\n/)[0] ?? '').split(',').map((x) => x.trim()), lost = COLUMNS[name].split(',').filter((c) => !have.includes(c)), rows = parseCsv(text);
  if (lost.length) throw new DataMissing(`${name}.csv has no column "${lost.join('", "')}". The agents do not work without it.`);
  if (!rows.length && !MAY_BE_EMPTY.includes(name)) throw new DataMissing(`${name}.csv is empty. The agents do not work without it, because missing data is not the same as zero.`);
  return rows;
}
/** The company of this sample. With a "today" the days before it have already been worked through, so the list is not empty at the start. */
export function buyer(): Buyer & { today?: string; story?: boolean } { return existsSync(safePath('purchase/company.json')) ? JSON.parse(readText('purchase/company.json')) : company(); }
const n = (v: string) => { const x = Number(String(v).replace(/,/g, '')); if (!String(v).trim() || !Number.isFinite(x)) throw new Error(`"${v}" is not a number.`); return x; };

export function loadWorld(): World {
  const plan = read('production_plan').map((r) => ({ id: r.id, date: r.date, line: r.line, product: r.product, qty: n(r.qty), ship_by: r.ship_by }));
  const closed_days = read('closed_days').map((r) => r.date);
  let day = plan.reduce((a, r) => (r.date < a ? r.date : a), '9999');
  while (!works(day, closed_days)) day = calendarDays(day, 1);
  const w: World = {
    day, plan, closed_days,
    parts: read('parts').map((r) => ({ code: r.code, name: r.name, unit: r.unit, group: r.group, check_days: n(r.check_days), safety_days: n(r.safety_days), cost: n(r.cost), cover_days: n(r.cover_days) })),
    bom: read('bom').map((r) => ({ product: r.product, part: r.part, per: n(r.per), scrap_pct: n(r.scrap_pct) })),
    products: read('products').map((r) => ({ code: r.code, name: r.name, customer: r.customer, price: n(r.price) })),
    lines: read('lines').map((r) => ({ id: r.id, plant: n(r.plant), name: r.name, change_cost: n(r.change_cost) })),
    stock: read('stock').map((r) => ({ id: r.id, part: r.part, plant: n(r.plant), place: r.place, state: r.state as 'usable', qty: n(r.qty), since: r.since, lot: r.lot })),
    suppliers: read('suppliers').map((r) => ({ name: r.name, city: r.city, transit_days: n(r.transit_days), special_days: n(r.special_days), special_cost: n(r.special_cost), contact: r.contact, phone: r.phone, boss: r.boss, how: r.how as 'email', language: r.language as 'Hindi' })),
    sources: read('approved_sources').map((r) => ({ part: r.part, supplier: r.supplier, rate: n(r.rate), moq: n(r.moq), pack: n(r.pack), lead_days: n(r.lead_days), approved: r.approved === 'Yes' ? 'Yes' : 'No', main: r.main === 'Yes', note: r.note })),
    past: read('past_deliveries').map((r) => ({ supplier: r.supplier, part: r.part, promised: r.promised, arrived: r.arrived, qty: n(r.qty), accepted: n(r.accepted) })),
    deliveries: read('open_orders').map((r, i) => ({ id: `D-${i + 1}`, po: r.po, kind: 'order', part: r.part, plant: n(r.plant), supplier: r.supplier, qty: n(r.qty), rate: n(r.rate), due: r.due, leaves: '', told_on: '', sent: '', arrives: '', special: false, confirmed: r.confirmed === 'Yes' })),
  };
  check(w);
  return w;
}

/** A wrong name in one file would give a wrong answer without a word. So it stops here and says where. */
function check(w: World) {
  const bad: string[] = [], parts = new Set(w.parts.map((p) => p.code)), sup = new Set(w.suppliers.map((s) => s.name)), prod = new Set(w.products.map((p) => p.code)), lines = new Set(w.lines.map((l) => l.id));
  const need = (ok: boolean, text: string) => { if (!ok) bad.push(text); };
  for (const b of w.bom) { need(parts.has(b.part), `bom.csv: part ${b.part} is not in parts.csv`); need(prod.has(b.product), `bom.csv: product ${b.product} is not in products.csv`); need(b.scrap_pct < 100, `bom.csv: scrap of ${b.part}`); }
  for (const r of w.plan) { need(prod.has(r.product), `production_plan.csv ${r.id}: product ${r.product}`); need(lines.has(r.line), `production_plan.csv ${r.id}: line ${r.line}`); }
  for (const s of w.stock) { need(parts.has(s.part), `stock.csv ${s.id}: part ${s.part}`); need(['usable', 'checking', 'blocked'].includes(s.state), `stock.csv ${s.id}: state "${s.state}"`); }
  for (const d of [...w.deliveries, ...w.sources]) { need(parts.has(d.part), `part ${d.part} is not in parts.csv`); need(sup.has(d.supplier), `supplier ${d.supplier} is not in suppliers.csv`); }
  if (bad.length) throw new Error(`The purchase data does not fit together. ${[...new Set(bad)].slice(0, 5).join('. ')}.`);
}
