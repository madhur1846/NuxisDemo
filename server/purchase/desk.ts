// The AI Purchase Executive at work. It looks at the whole plan, opens a piece of work for everything that needs attention,
// and moves each piece one step at a time, so several run side by side while others wait for a reply.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TEAM, type Hand, type Now, type Right, type Role as Agent } from '../../shared/team.ts';
import type { Answer, Ask, AskWhat, Chosen, Delivery, Happened, Hit, Ledger, Msg, NewOrder, Proof, PState, Role, Way, Work, World } from '../../shared/purchase.ts';
import { config } from '../config.ts';
import { audit as writeAudit, getSetting, setSetting } from '../db.ts';
import { company, people } from '../data.ts';
import { changed } from '../events.ts';
import { inr } from '../rules.ts';
import { NotAllowed } from '../actions.ts';
import { addWork, workBetween } from './calendar.ts';
import { dispatch, makeToday, morning } from './day.ts';
import { comingOf, firstDays, keyOf, ledgers, partOf, trust } from './engine.ts';
import { canWait, normalDay, toOrder } from './buying.ts';
import { noDay, FAR, applyWay, placeName, solve, spareQty, writePromise } from './rescue.ts';
import { isMove } from './solve.ts';
import { askText, colleague, events, num, readBack, short, supplierHas, supplierSays, truthOf, type How } from './people.ts';
import { isReal, readReply, together } from './replies.ts';
import { buyer, loadWorld } from './load.ts';
import { baseId } from './wish.ts';
import { checkList, checkPlan } from './check.ts';
import { outsideOf } from './outside.ts';
import { canGoLive, engine, explain, liveModel, readReplyLive } from '../agent/live.ts';

export const ME = 'AI Purchase Executive';
const VERSION = 7;
export interface Desk {
  version: number; world: World; first: string; tick: number; clock: number; on: boolean; play: boolean; started: boolean; limit: number;
  work: Work[]; messages: Msg[]; news: Happened[]; saved: number; spent: number; next: { work: number; po: number; msg: number }; checked: string; bought: string;
  /** The last simulation, and what it started. */ hit?: Hit | null;
  hands: Hand[]; /** The last thing every agent did. */ last: Partial<Record<Agent, { tick: number; text: string; work: string }>>; /** Who has had a turn in this moment. */ turn: Partial<Record<Agent, number>>;
  /** ERP and suppliers answer an order by themselves. Otherwise a person lets each answer in. */ auto: boolean; /** The days before the demo: nothing is written to the outbox. */ quiet: boolean; /** Emails that have been read. The same one never counts twice. */ read: string[]; /** Which run of the demo this is. The audit log keeps the older runs. */ run?: number;
}
let desk: Desk | null = null;
const blank = (world: World, po: number): Desk => ({ version: VERSION, world, first: world.day, tick: 0, clock: 9 * 60, on: false, play: false, started: false, limit: 5000, work: [], messages: [], news: [], saved: 0, spent: 0, next: { work: 1, po, msg: 1 }, checked: '', bought: '', hands: [], last: {}, turn: {}, auto: true, quiet: false, read: [] });
/** Works through the days before today with the same rules, so that every case in the list has really happened. */
function fresh(): Desk {
  const b = buyer(), d = blank(loadWorld(), b.story ? 2501 : 401); if (!b.today || b.today <= d.world.day) return d;
  silent = true; Object.assign(d, { quiet: true, on: true, started: true });
  const settle = () => { for (let i = 0; i < 400 && busy(d); i++) tick(d); };
  while (d.world.day < b.today) { settle(); for (const w of d.work.filter((x) => x.status === 'needs_you')) agree(d, w, personOf(w.approver)); settle(); passDay(d); }
  settle(); silent = false; return Object.assign(d, { quiet: false, auto: !b.story, first: d.world.day });
}
export function theDesk(): Desk { if (!desk) { const old = getSetting<Desk | null>('purchase', null); desk = old && old.version === VERSION ? old : fresh(); openLog(desk); } return desk; }
export const keep = () => { setSetting('purchase', desk); changed('purchase'); };
export function resetDesk() { desk = fresh(); openLog(desk); keep(); }
/** For tests: starts from a given world. */
export function useWorld(world: World) { desk = blank(world, 401); return desk; }

/** While the days before the demo are worked through, nothing is logged one by one. openLog writes them down afterwards. */
let silent = false;
const refOf = (d: Desk, w?: Work, n?: number, s = n === undefined ? undefined : w?.steps[n]) => `p${d.run ?? 0}:${w?.id ?? ''}:${n ?? ''}:${s?.day ?? d.world.day} ${s?.at ?? clock(d)}`;
/** What a person or an agent did outside the steps of a case. With a case, the line points to its last step. */
export const audit = (who: string, what: string, item = '', more = '', w?: Work, own = false) => { if (!silent && desk) writeAudit(who, what, item, more, refOf(desk, w, w && own ? w.steps.length - 1 : undefined)); };
/** Every step of an agent is a line in the log. What a person does is logged with the person's name, where it happens. */
function logStep(d: Desk, w: Work, n: number) { const s = w.steps[n]; if (s.who !== 'Person') writeAudit(s.who, s.text, w.title, s.detail, refOf(d, w, n)); }
/** Starts the log of a new run with everything that has happened in it so far, in the order in which it happened. */
function openLog(d: Desk) {
  if (d.run) return; d.run = getSetting('purchase_run', 0) + 1; setSetting('purchase_run', d.run);
  const all = d.work.flatMap((w) => w.steps.map((s, n) => ({ w, s, n }))).sort((a, b) => a.s.day.localeCompare(b.s.day) || a.s.at.localeCompare(b.s.at));
  for (const { w, s, n } of all) if (s.who === 'Person') { const way = w.ways[w.pick]; writeAudit(w.approved_by || 'Person', /^Approved/.test(s.text) ? 'Approved' : s.text, w.title, way ? `${wayText(w, way, unitOf(d, w.part))}. Extra cost ${inr(way.cost)}` : '', refOf(d, w, n)); } else logStep(d, w, n);
}
const clock = (d: Desk) => `${String(Math.floor(d.clock / 60) % 24).padStart(2, '0')}:${String(d.clock % 60).padStart(2, '0')}`;
const team = (t: string) => company().teams[t] ?? t;
export const step = (d: Desk, w: Work, who: Role, text: string, detail = '') => { w.steps.push({ who, text, detail, day: d.world.day, at: clock(d) }); if (!silent && d === desk && d.run) logStep(d, w, w.steps.length - 1); if (who !== 'Person') d.last[who] = { tick: d.tick, text, work: w.id }; };
/** The work goes to the next one in the team. */
export const hand = (d: Desk, w: Work, from: string, to: string, what: string) => { d.hands.push({ from, to, what, work: w.id, title: w.title, day: d.world.day, at: clock(d) }); if (d.hands.length > 400) d.hands.splice(0, 100); };
/** Every agent has its own rights. A step that is not its job is refused here, not only left out on the screen. */
export function may(who: Agent, right: Right) { if (!TEAM.find((m) => m.role === who)!.rights.includes(right)) throw new NotAllowed(`The ${who} may not do this: ${right}.`); }
export const tell = (d: Desk, kind: Happened['kind'], text: string, work = '') => { d.news.push({ day: d.world.day, at: clock(d), kind, text, work }); };
export const say = (d: Desk, m: Omit<Msg, 'id' | 'day' | 'at' | 'understood'> & { understood?: string }) => { const x: Msg = { id: d.next.msg++, day: d.world.day, at: clock(d), understood: '', ...m }; d.messages.push(x); return x; };
export const unitOf = (d: Desk, part: string) => partOf(d.world, part).unit;
export const nameOf = (d: Desk, part: string) => partOf(d.world, part).name;
const open = (w: Work) => w.status !== 'done';
const cell = (v: string | number) => { let s = String(v); if (/^[=+\-@]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const FILE = { transfers: 'move stock', vehicles: 'book vehicle', plan_changes: 'change plan', date_changes: 'change dates', purchase_orders: 'place orders', claims: 'hold payment' } as const satisfies Record<string, Right>;
/** What would go into the ERP is written to a file. Nothing leaves this computer. */
function erp(d: Desk, who: Agent, name: keyof typeof FILE, head: string, row: (string | number)[]) {
  may(who, FILE[name]);
  if (d.quiet) return;
  const dir = path.join(config.outboxDir, 'purchase'); mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.csv`); if (!existsSync(file)) writeFileSync(file, `${head}\n`);
  appendFileSync(file, `${row.map(cell).join(',')}\n`);
}

export function newWork(d: Desk, w: Pick<Work, 'kind' | 'title'> & Partial<Work>): Work {
  const x: Work = { id: `W-${d.next.work++}`, part: '', plant: 0, supplier: '', delivery: '', status: 'new', phase: 'found', opened: d.world.day, closed: '', headline: '', steps: [], asks: [], before: null, options: [], ways: [], pick: 0, refused: [], orders: [], follows: [], po: '', trail: [], approver: '', approved_by: '', saved: 0, cost: 0, again: 0, note: '', ...w };
  d.work.push(x);
  return x;
}
export const addAsk = (w: Work, what: AskWhat, to: string, person: string, ref: string, qty: number) => { w.asks.push({ id: `${w.id}-${w.asks.length + 1}`, what, to, person, ref, qty, sent: false, answered: false, due: 0, tries: 0, answer: null }); };

/* ---------- finding work ---------- */

export const windowOf = (w: World, l: Ledger) => firstDays(w, l, Math.max(1, normalDay(w, l.part, l.plant, l.days)));

/** Looks at every part in both plants and at every open order. Opens work only for what is not in hand yet. */
export function lookAround(d: Desk) {
  const w = d.world;
  for (const full of ledgers(w)) {
    if (full.stop < 0) continue;
    const l = windowOf(w, full); if (l.stop < 0) continue;
    const old = d.work.find((x) => x.kind === 'rescue' && open(x) && x.part === l.part && x.plant === l.plant);
    if (old) {
      // Pieces a person already accepted as lost do not open it again.
      if (old.status !== 'watching' || l.short <= (old.ways[old.pick]?.left ?? 0) + 0.5) continue;
      Object.assign(old, { status: 'working', phase: 'found', again: old.again + 1, before: l, options: [], ways: [], pick: 0, refused: [], wish: undefined, pre: null, asked: null, asks: [], approved_by: '' });
      hand(d, old, 'Follow-up agent', 'Shortage agent', 'Something changed, please count again');
      step(d, old, 'Shortage agent', 'Something changed, so I opened this again', `Without a new step ${nameOf(d, l.part)} runs out on ${short(l.days[l.stop])}.`);
      continue;
    }
    newWork(d, { kind: 'rescue', part: l.part, plant: l.plant, title: nameOf(d, l.part), before: l, headline: `Runs out on ${short(l.days[l.stop])}` });
  }
  for (const x of w.deliveries.filter((y) => y.kind === 'order' && !y.sent && (!y.ack || y.ack === 'accepted'))) {
    const missed = !!x.leaves && x.leaves < w.day && x.leaves !== FAR, soon = workBetween(w.day, x.due, w.closed_days) <= 3 || x.due < w.day || noDay(x);
    if (!(missed || (!x.confirmed && soon))) continue;
    if (d.work.some((y) => open(y) && ((y.kind === 'confirm' && baseId(y.delivery) === baseId(x.id)) || (y.kind === 'rescue' && y.part === x.part && y.plant === x.plant && y.status !== 'watching')))) continue;
    const y = newWork(d, { kind: 'confirm', part: x.part, plant: x.plant, supplier: x.supplier, delivery: x.id, po: x.po, title: nameOf(d, x.part), headline: missed ? `Did not leave on ${short(x.leaves)}` : `Due ${short(x.due)}, not confirmed yet` });
    if (missed) y.note = 'missed';
  }
  findRejected(d);
  d.checked = w.day;
}

const rejectedKey = (supplier: string, part: string, arrived: string) => `rejected|${supplier}|${part}|${arrived}`;
/** How often a supplier sends bad goods, from the last deliveries of this material. */
export function rejects(w: World, supplier: string, part: string) { const l = w.past.filter((p) => p.supplier === supplier && p.part === part).slice(-12), qty = l.reduce((a, p) => a + p.qty, 0); return { n: l.length, share: qty ? 1 - l.reduce((a, p) => a + p.accepted, 0) / qty : 0 }; }
/** Goes through the deliveries of the last week. Rejected goods that nobody has claimed yet, and that are worth a letter, become a case. */
function findRejected(d: Desk) {
  const w = d.world;
  for (const p of w.past.filter((x) => x.accepted < x.qty && x.arrived < w.day && workBetween(x.arrived, w.day, w.closed_days) <= 6)) {
    const key = rejectedKey(p.supplier, p.part, p.arrived), src = w.sources.find((s) => s.part === p.part && s.supplier === p.supplier), qty = p.qty - p.accepted, amount = Math.round(qty * (src?.rate ?? 0));
    if (src?.approved !== 'Yes' || amount < 2500 || d.work.some((x) => x.delivery === key)) continue;
    claim(d, p.part, w.stock.find((s) => s.part === p.part)?.plant ?? 1, p.supplier, qty, key);
  }
}
function claim(d: Desk, part: string, plant: number, supplier: string, qty: number, key: string) {
  const p = partOf(d.world, part), src = d.world.sources.find((s) => s.part === part && s.supplier === supplier), rate = src?.rate ?? p.cost, h = rejects(d.world, supplier, part), often = h.n >= 3 && h.share >= 0.02;
  const x = newWork(d, { kind: 'replace', part, plant, supplier, delivery: key, title: `Rejected ${p.name[0].toLowerCase()}${p.name.slice(1)}`, note: `${num(qty)} ${p.unit} of ${p.name} (${p.code}) from your last delivery were rejected by our quality team.${often ? ` Over your last ${h.n} deliveries it was ${(h.share * 100).toFixed(1)}%. Please also send us the cause and what you change, in writing.` : ''}`, headline: `${num(qty)} ${p.unit} rejected by quality`, orders: [{ id: 'R', kind: 'order', po: `RET-${d.next.work}`, part, plant, supplier, qty, rate, amount: Math.round(qty * rate), date: '', needed: '', why: '', was: '', delivery: '', skip: false }] });
  step(d, x, 'Rejected goods agent', `${num(qty)} ${p.unit} from ${supplier} were rejected, nobody has claimed them`, `Worth ${inr(Math.round(qty * rate))}. ${often ? `It happens often: ${(h.share * 100).toFixed(1)}% over the last ${h.n} deliveries, so I also ask for the cause.` : 'It does not happen often with this supplier.'}`);
}

/* ---------- questions and answers ---------- */

export const supplierOf = (d: Desk, name: string) => d.world.suppliers.find((s) => s.name === name)!;
/** First the usual way, then a reminder, then a call, then the boss. */
export const howFor = (d: Desk, a: Ask): How => { const s = supplierOf(d, a.to); return a.what === 'replace' && a.tries <= 2 ? 'email' : a.tries <= 1 ? s.how : a.tries === 2 && s.how !== 'phone' ? s.how : 'phone'; };
const outside = (a: Ask) => ['supply', 'source', 'replace'].includes(a.what);

/** Whose question it is. */
export const askerOf = (a: Ask): Agent => (a.what === 'replace' ? 'Rejected goods agent' : outside(a) || a.what === 'payment' ? 'Follow-up agent' : 'Shortage agent');

export function send(d: Desk, w: Work, a: Ask) {
  may(askerOf(a), outside(a) ? 'write to suppliers' : 'ask inside');
  a.sent = true; a.tries++; a.due = d.tick + 2;
  if (a.what === 'supply' && w.kind === 'confirm') a.held = !!truthOf(a.to, d.world.deliveries.find((x) => x.id === a.ref)?.po ?? '', w.part)?.waits;
  const p = partOf(d.world, w.part), who = a.to;
  if (!outside(a)) {
    const lot = d.world.stock.find((s) => s.id === a.ref);
    const text = a.what === 'lot' ? `${a.person}, ${num(a.qty)} ${p.unit} of ${p.name} (lot ${lot?.lot}) wait in quality since ${short(lot?.since ?? d.world.day)}. The line needs it by ${short(w.before!.days[Math.max(0, w.before!.stop)])}. When can it be used?`
      : a.what === 'spare' ? `${a.person}, ${placeName(w.plant)} runs short of ${p.name}. By my numbers ${placeName(w.plant === 1 ? 2 : 1)} can give ${num(a.qty)} ${p.unit} and still keep its safety stock. Is it on the shelf?`
      : a.what === 'payment' ? `${a.person}, ${a.ref} holds our material until the old bill is paid. Which day is it in the payment run?`
      : `${a.person}, to keep the line running I suggest: ${a.ref}. Can the line do this?`;
    say(d, { work: w.id, with: who, person: a.person, side: 'us', how: 'inside', text, english: '' });
    return step(d, w, askerOf(a), `Asked ${a.person}, ${who}`, a.what === 'lot' ? 'When can the waiting lot be used?' : a.what === 'spare' ? `Can the other plant give ${num(a.qty)} ${p.unit}?` : a.what === 'payment' ? `When will ${a.ref} be paid?` : a.ref);
  }
  const s = supplierOf(d, a.to), how = howFor(d, a), x = d.world.deliveries.find((y) => y.id === a.ref), stop = w.kind === 'rescue' && w.before && w.before.stop >= 0 ? short(w.before.days[w.before.stop]) : '';
  const m = askText(d.world, s, { ...a, ref: a.what === 'supply' ? a.ref : keyOf(w.part, w.plant) }, x, how, stop, w.note);
  const remind = a.tries === 2 && how !== 'phone';
  say(d, { work: w.id, with: s.name, person: s.contact, side: 'us', how, text: remind ? (s.language === 'Hindi' && how === 'whatsapp' ? `${s.contact.split(' ')[0]} ji, ek baar check karke bata dijiye. Production ruk sakta hai.` : `Hello ${s.contact.split(' ')[0]}, a short reminder. Please tell us the quantity and the day.`) : m.text, english: remind ? (s.language === 'Hindi' ? `${s.contact.split(' ')[0]}, please check and tell us. Production can stop.` : '') : m.english });
  step(d, w, askerOf(a), remind ? `No reply yet, reminded ${s.contact}` : `${how === 'phone' ? 'Called' : how === 'whatsapp' ? 'WhatsApp to' : 'Email to'} ${s.contact}, ${s.name}`, a.what === 'supply' ? `How much of ${x?.po ?? 'the order'} is ready, and which day does it leave?` : a.what === 'source' ? `Can you supply ${num(a.qty)} ${p.unit} quickly?` : `Asked for ${num(a.qty)} ${p.unit} as a replacement`);
}

/** What was understood, in plain words. */
function inWords(d: Desk, a: Ask, ans: Answer, unit: string) {
  if (ans.payment && !ans.lots.length) return 'Ready, but they wait for our payment';
  if (ans.no) return 'They cannot supply it';
  if (ans.unclear && !ans.lots.length) return ans.unclear;
  const all = ans.lots.length === 1 && ans.lots[0].qty >= a.qty - 0.01, today = d.world.day, when = (iso: string) => (iso <= today ? 'today' : `on ${short(iso)}`);
  return (all ? `All ${num(a.qty)} ${unit}, ${a.what === 'lot' ? 'usable' : 'leaves'} ${when(ans.lots[0].date)}` : ans.lots.map((l) => `${num(l.qty)} ${unit} ${when(l.date)}`).join(', ')) + (ans.unclear ? `. ${ans.unclear}` : '');
}

const namesFor = (d: Desk, w: Work, a: Ask) => `${nameOf(d, w.part)} ${a.to} ${a.person} ${buyer().name}`;
/** The reply text is read. This is the only way an answer gets into the plan, also when a person plays the supplier. */
export function hear(d: Desk, w: Work, a: Ask, text: string, english: string, how: Msg['how'], ready?: Answer): Answer {
  const s = outside(a) ? supplierOf(d, a.to) : null, unit = unitOf(d, w.part);
  const ans = ready ?? readReply(text, { today: d.world.day, ordered: a.qty, closed: d.world.closed_days, open: a.what === 'source', names: namesFor(d, w, a) });
  const words = a.what === 'payment' ? (ans.lots[0] ? `Accounts pays on ${short(ans.lots[0].date)}` : 'No day given') : a.what === 'plan' ? (ans.no ? 'Planning does not agree' : 'Planning agrees') : inWords(d, a, ans, unit);
  say(d, { work: w.id, with: a.to, person: a.person, side: 'them', how, text, english, understood: words });
  if (how === 'phone' && s) { const back = readBack(d.world, s, unit, ans.lots); say(d, { work: w.id, with: a.to, person: a.person, side: 'us', how, ...back }); }
  if (ans.unclear && !ans.lots.length && a.tries < 4) { // never guess: ask again, more precisely
    a.sent = true; a.due = d.tick + 2; a.tries++;
    say(d, { work: w.id, with: a.to, person: a.person, side: 'us', how, text: s?.language === 'Hindi' ? 'Kitna material ready hai, aur kis tareekh ko niklega? Dono bata dijiye.' : 'How much is ready, and on which date does it leave? Please tell us both.', english: s?.language === 'Hindi' ? 'How much is ready, and on which date does it leave? Please tell us both.' : '' });
    step(d, w, askerOf(a), `${a.person} did not give an amount and a day, so I asked again`, ans.unclear);
    return ans;
  }
  a.answered = true; a.answer = ans;
  const asked = d.world.deliveries.find((x) => x.id === a.ref);
  if (a.what === 'supply' && asked) {
    if (ans.payment && !ans.lots.length) {
      const x = asked; x.told_on = d.world.day;
      if (!w.asks.some((y) => y.what === 'payment')) addAsk(w, 'payment', 'Accounts', people().find((p) => p.decides.includes('bills'))?.name ?? 'Accounts', a.to, 0);
      w.asks[w.asks.length - 1].id = `${w.id}-${w.asks.length}`;
    } else writePromise(d.world, a.ref, ans);
  }
  if (a.what === 'payment' && ans.lots[0]) for (const x of d.world.deliveries.filter((y) => y.supplier === a.ref && !y.sent && w.asks.some((z) => z.what === 'supply' && z.ref === y.id && z.answer?.payment))) writePromise(d.world, x.id, { ...ans, lots: [{ qty: x.qty, date: addWork(ans.lots[0].date, 1, d.world.closed_days) }] });
  step(d, w, askerOf(a), `${a.person} answered`, a.what === 'plan' ? (ans.no ? 'Planning does not agree' : 'Planning agrees') : a.what === 'payment' ? (ans.lots[0] ? `Accounts pays on ${short(ans.lots[0].date)}` : 'No day given') : words);
  return ans;
}

/** In the demo the other side answers by itself, unless a person plays it. */
export function answer(d: Desk, w: Work, a: Ask): boolean {
  const p = partOf(d.world, w.part), one = (qty: number, date: string): Answer => ({ lots: [{ qty, date }], no: false, payment: false, unclear: '', reason: '', day: d.world.day });
  if (!outside(a)) {
    if (a.what === 'lot') { const s = d.world.stock.find((x) => x.id === a.ref)!, t = colleague('lot', s.lot), day = t && t.date > d.world.day ? t.date : addWork(d.world.day, Math.max(1, p.check_days), d.world.closed_days); hear(d, w, a, t && t.date > d.world.day ? t.answer : `Lot ${s.lot} is checked first. ${num(s.qty)} ${p.unit} can be used on ${short(day)}.`, '', 'inside', one(s.qty, day)); }
    else if (a.what === 'spare') { const q = Math.min(a.qty, spareQty(d.world, w.part, w.plant === 1 ? 2 : 1)); hear(d, w, a, `Counted it. ${num(q)} ${p.unit} are on the shelf and free. It can leave today.`, '', 'inside', one(q, d.world.day)); }
    else if (a.what === 'payment') { const t = colleague('payment', a.ref), day = t && t.date > d.world.day ? t.date : addWork(d.world.day, 3, d.world.closed_days); hear(d, w, a, t && t.date > d.world.day ? t.answer : `It is in the payment run of ${short(day)}.`, '', 'inside', one(0, day)); }
    else { const move = w.ways[w.pick]?.chosen.find((c) => isMove(c)), late = [...new Set(move?.late?.map((x) => x.customer))].join(' and '), no = (move?.from ?? 9) <= 1; hear(d, w, a, no ? 'No. The tools for that day are already on the machine.' : late ? `Yes, the line can do that. Please tell ${late} the new days first.` : 'Yes, the line can do that. Both customers still get their goods in time.', '', 'inside', { lots: [], no, payment: false, unclear: '', reason: '', day: d.world.day }); }
    return true;
  }
  const s = supplierOf(d, a.to), x = d.world.deliveries.find((y) => y.id === a.ref), { lots, truth } = supplierHas(d.world, { ...a, ref: a.what === 'supply' ? a.ref : keyOf(w.part, w.plant) }, x), how = howFor(d, a);
  if (truth && a.tries <= truth.ignores) { send(d, w, a); d.clock += 25; return true; } // no reply: the next try is stronger
  const r = supplierSays(d.world, s, p.unit, a, lots, truth, how);
  hear(d, w, a, r.text, r.english, how);
  return true;
}

/** In one moment every agent moves up to two of its cases. */
const free = (d: Desk, who: Agent) => (d.turn[who] ?? 0) < 2;
const take = (d: Desk, who: Agent) => { d.turn[who] = (d.turn[who] ?? 0) + 1; };

/** Sends what is not sent, takes in what has been answered. True when it did something. */
function talk(d: Desk, w: Work): 'moved' | 'waiting' | 'ready' {
  const first = w.asks.find((a) => !a.sent && free(d, askerOf(a)));
  if (first) { take(d, askerOf(first)); send(d, w, first); w.status = 'working'; return 'moved'; }
  if (w.asks.some((a) => !a.sent)) { w.status = 'working'; return 'waiting'; } // the agent is busy with another piece of work
  const due = w.asks.filter((a) => !a.answered);
  if (!due.length) return 'ready';
  const now = due.find((a) => !a.held && a.due <= d.tick && free(d, askerOf(a)) && !(d.play && outside(a) && w.kind === 'rescue'));
  if (now) { take(d, askerOf(now)); answer(d, w, now); w.status = 'working'; return 'moved'; }
  w.status = 'waiting';
  return 'waiting';
}

/* ---------- one shortage ---------- */

/** The plan in a few words, the same supplier only once. */
export function wayText(w: Pick<Work, 'part' | 'plant'>, way: Way, unit: string) {
  const buy = new Map<string, number>(), out: string[] = [], swaps = way.chosen.filter((c) => c.kind === 'swap').reduce((a, c) => a + (c.swap?.length ?? 0), 0);
  for (const c of way.chosen) {
    if (c.kind === 'check_lot') out.push(`Use ${num(c.qty)} ${unit} that wait in quality`);
    if (c.kind === 'transfer') out.push(`Bring ${num(c.qty)} ${unit} from ${placeName(w.plant === 1 ? 2 : 1)}`);
    if (c.kind === 'special') { const t = `Collect from ${c.supplier} with our own vehicle`; if (!out.includes(t)) out.push(t); }
    if (c.kind === 'other_source') buy.set(c.supplier, (buy.get(c.supplier) ?? 0) + c.qty);
  }
  for (const [s, q] of buy) out.push(`Buy ${num(q)} ${unit} from ${s}`);
  for (const c of way.chosen) if (c.kind === 'later') out.push(c.late?.length ? `Make ${[...new Set(c.late.map((x) => x.name))].join(' and ')} up to ${Math.max(...c.late.map((x) => x.days))} working days later` : 'Make the goods on other days, still in time');
  if (swaps) out.push(swaps > 1 ? `Change places of ${swaps * 2} production days` : 'Change places of 2 production days');
  return out.join('. ');
}

/** The customers who get goods later than promised with this plan. */
export const lateOf = (way: Way) => [...new Set(way.chosen.flatMap((c) => c.late ?? []).map((x) => x.customer))].join(' and ');

export function rescue(d: Desk, w: Work): boolean {
  const p = partOf(d.world, w.part), b = w.before!;
  if (w.phase === 'found') {
    if (!free(d, 'Shortage agent')) return false;
    take(d, 'Shortage agent'); w.status = 'working'; w.first = b;
    step(d, w, 'Shortage agent', `${p.name} runs out in ${placeName(w.plant)} on ${short(b.days[b.stop])}`, `${num(b.usable)} ${p.unit} can be used now. By ${short(b.days[b.balance.indexOf(Math.min(...b.balance))])} ${num(b.short)} ${p.unit} are missing. ${inr(b.heldUp)} of sales would be held up.`);
    const paper = b.paperStop < 0 ? 'The ERP does not show this shortage' : b.paperStop > b.stop ? `The ERP shows the problem only on ${short(b.days[b.paperStop])}` : '';
    if (paper) step(d, w, 'Shortage agent', paper, `It counts ${b.checking ? `${num(b.checking)} ${p.unit} that still wait in quality, and ` : ''}every supplier as on time.`);
    for (const s of d.world.stock.filter((x) => x.part === w.part && x.plant === w.plant && x.state === 'checking' && !x.ready && addWork(x.since, p.check_days, d.world.closed_days) < d.world.day)) addAsk(w, 'lot', 'Quality', team('Quality'), s.id, s.qty);
    const spare = spareQty(d.world, w.part, w.plant === 1 ? 2 : 1); if (spare >= b.short * 0.1 && spare > 0) addAsk(w, 'spare', 'Stores', team('Stores'), '', spare);
    for (const x of d.world.deliveries.filter((y) => y.part === w.part && y.plant === w.plant && y.kind === 'order' && !y.sent && (noDay(y) || comingOf(d.world, y, trust(d.world, y.supplier), b.days).at < b.days.length))) if (x.told_on !== d.world.day) addAsk(w, 'supply', x.supplier, supplierOf(d, x.supplier).contact, x.id, x.qty); else w.asks.push({ id: `${w.id}-${w.asks.length + 1}`, what: 'supply', to: x.supplier, person: supplierOf(d, x.supplier).contact, ref: x.id, qty: x.qty, sent: true, answered: true, due: 0, tries: 1, answer: { lots: x.leaves ? [{ qty: x.qty, date: x.leaves }] : [], no: false, payment: false, unclear: '', reason: '', day: x.told_on } });
    const mine = new Set(d.world.deliveries.filter((y) => y.part === w.part && y.plant === w.plant).map((y) => y.supplier));
    for (const s of d.world.sources.filter((x) => x.part === w.part && x.approved === 'Yes' && !x.main && !mine.has(x.supplier) && !x.note.startsWith('Plant'))) addAsk(w, 'source', s.supplier, supplierOf(d, s.supplier).contact, '', Math.max(s.moq, Math.ceil((b.short * 1.5) / s.pack) * s.pack));
    const out = new Set(w.asks.filter((a) => askerOf(a) === 'Follow-up agent' && !a.answered).map((a) => a.to)).size;
    if (out) hand(d, w, 'Shortage agent', 'Follow-up agent', `${p.name} runs out on ${short(b.days[b.stop])}. Please ask ${out} supplier${out > 1 ? 's' : ''}`);
    w.phase = 'ask';
    return true;
  }
  if (w.phase === 'ask') {
    const t = talk(d, w); if (t !== 'ready') return t === 'moved';
    const n = new Set(w.asks.filter((a) => askerOf(a) === 'Follow-up agent' && a.due > 0).map((a) => a.to)).size;
    if (n) hand(d, w, 'Follow-up agent', 'Shortage agent', `${n} answer${n > 1 ? 's' : ''}. Now you can plan`);
    w.phase = 'solve'; w.status = 'working';
  }
  if (w.phase === 'solve') {
    if (!free(d, 'Shortage agent')) return false;
    take(d, 'Shortage agent');
    let s = solve(d.world, w);
    if (!s.ways.length && s.ledger.stop >= 0 && w.wish) { w.wish = undefined; w.pre = null; step(d, w, 'Shortage agent', 'What was asked for is not possible any more', 'I looked at all ways again.'); s = solve(d.world, w); }
    Object.assign(w, { options: s.options, ways: s.ways, pick: 0 });
    if (s.ledger.stop < 0) { step(d, w, 'Shortage agent', 'With the new dates the line has enough material', 'Nothing has to be bought or moved.'); w.headline = 'Solved by the new delivery dates'; w.phase = 'watch'; w.status = 'watching'; w.saved = b.heldUp; return true; }
    if (s.ledger.short > b.short + 0.5 || s.ledger.stop < b.stop) step(d, w, 'Shortage agent', 'It is worse than the plan said', `After the replies ${num(s.ledger.short)} ${p.unit} are missing and ${inr(s.ledger.heldUp)} of sales would be held up.`);
    w.before = s.ledger;
    if (!s.ways.length) { step(d, w, 'Shortage agent', 'I found no way to help here', 'Every option comes too late or takes material from another line.'); Object.assign(w, { status: 'needs_you', phase: 'propose', headline: `No way found. ${num(s.ledger.short)} ${p.unit} missing from ${short(s.ledger.days[s.ledger.stop])}`, approver: people().find((x) => x.limit === null)!.id }); return true; }
    const used = s.options.filter((o) => !o.no).length;
    step(d, w, 'Shortage agent', `Compared ${s.options.length} options and every mix of them`, `${used} can help, ${s.options.length - used} cannot. The plan is the lowest cost it found. Every extra step counts like ₹1,000 of effort.`);
    w.phase = 'agree';
    return true;
  }
  if (w.phase === 'agree') {
    const way = w.ways[w.pick], swap = way.chosen.find((c) => isMove(c));
    if (swap && !w.asks.some((a) => a.what === 'plan' && a.ref === swap.title)) addAsk(w, 'plan', 'Planning', team('Planning'), swap.title, 0);
    const t = talk(d, w); if (t !== 'ready') return t === 'moved';
    const said = swap && w.asks.find((a) => a.what === 'plan' && a.ref === swap.title);
    if (said && said.answer?.no) { w.refused.push(swap!.id); w.phase = 'solve'; w.status = 'working'; return true; }
    hand(d, w, 'Shortage agent', 'Ordering agent', `A plan for ${inr(way.cost)} extra. Please check it`);
    w.phase = 'check'; w.status = 'working';
    return true;
  }
  if (w.phase === 'check') {
    if (!free(d, 'Ordering agent')) return false;
    take(d, 'Ordering agent');
    if (!checkIt(d, w)) {
      // A wrong plan goes back. The Shortage agent has to find one without the step that does not hold.
      const c = [...w.ways[w.pick].chosen].sort((a, z) => z.qty - a.qty)[0];
      hand(d, w, 'Ordering agent', 'Shortage agent', 'This does not add up. Please make another plan');
      w.refused.push(c.kind === 'other_source' ? `supplier ${c.supplier}` : c.id); w.pre = null; w.phase = 'solve';
      return true;
    }
    propose(d, w); return true;
  }
  if (w.phase === 'do') { carryOut(d, w); return true; }
  return false;
}

/** The Ordering agent adds everything up again. Without this no plan is carried out. */
export function checkIt(d: Desk, w: Work): boolean {
  const way = w.ways[w.pick], list = checkPlan(d.world, w, way), bad = list.filter((c) => !c.ok);
  w.checks = { key: planKey(way), list };
  step(d, w, 'Ordering agent', bad.length ? 'Found a mistake in the plan' : `Added everything up again, ${list.length} of ${list.length} right`, (bad.length ? bad : list).map((c) => c.text).join('. '));
  return !bad.length;
}
const listKey = (w: Work) => w.orders.map((o) => `${o.id}:${o.supplier}:${o.qty}:${o.date}:${o.skip}`).join('|');
function checkOrders(d: Desk, w: Work): boolean {
  const list = checkList(d.world, w.orders), bad = list.filter((c) => !c.ok);
  w.checks = { key: listKey(w), list };
  step(d, w, 'Ordering agent', bad.length ? 'Found something in the order list' : `Checked every line, ${list.length} of ${list.length} right`, (bad.length ? bad.map((c) => c.detail) : list.map((c) => c.text)).join('. '));
  return !bad.length;
}
export const planKey = (way: Way) => way.chosen.map((c) => `${c.id}:${c.qty}`).join('|');

/** Small and free steps are done alone. New purchase orders and changes of the production plan need a person. */
function propose(d: Desk, w: Work) {
  const way = w.ways[w.pick], cfo = people().find((x) => x.limit === null)!, head = people().find((x) => x.decides.includes('orders'))!;
  const alone = way.covers && way.cost <= d.limit && !way.buy && !way.chosen.some((c) => isMove(c)), late = lateOf(way);
  w.headline = way.covers ? `${wayText(w, way, unitOf(d, w.part))}. Extra cost ${inr(way.cost)}` : `Only part can be saved: ${wayText(w, way, unitOf(d, w.part))}. ${num(way.left)} ${unitOf(d, w.part)} still missing`;
  if (alone) { w.approver = ''; w.phase = 'do'; w.status = 'working'; step(d, w, 'Ordering agent', 'I may do this alone', `Extra cost ${inr(way.cost)} is within my limit of ${inr(d.limit)}, nothing new is bought.`); return; }
  w.approver = !way.covers || late || (head.limit !== null && way.buy + way.cost > head.limit) ? cfo.id : head.id;
  // The person has said yes to exactly this plan already, while Planning was still to be asked.
  const pre = w.pre; w.pre = null;
  if (pre && pre.key === planKey(way) && (pre.user === w.approver || pre.user === cfo.id)) { w.approver = pre.user; w.approved_by = personOf(pre.user).name; step(d, w, 'Person', `Approved by ${w.approved_by}`); carryOut(d, w); return; }
  w.phase = 'propose'; w.status = 'needs_you';
  hand(d, w, 'Ordering agent', people().find((x) => x.id === w.approver)!.name, 'Needs a yes');
  step(d, w, 'Ordering agent', `Sent to ${people().find((x) => x.id === w.approver)!.name} for approval`, late ? `${late} gets goods later than promised, so the CFO has to decide. Extra cost ${inr(way.cost)}.` : way.covers ? `Extra cost ${inr(way.cost)} against ${inr(w.before!.heldUp)} of sales held up.` : 'The line will still lose some pieces, so a person has to decide.');
}

function carryOut(d: Desk, w: Work) {
  const way = w.ways[w.pick], p = partOf(d.world, w.part), by = w.approved_by || ME;
  if (w.checks?.key !== planKey(way) && !checkIt(d, w)) throw new NotAllowed('The Ordering agent found a mistake in this plan. Please choose another one.');
  const { world, made } = applyWay(d.world, w, way.chosen, () => `PO-${d.next.po++}`);
  d.world = world;
  for (const c of way.chosen) {
    if (c.kind === 'check_lot') step(d, w, 'Shortage agent', 'Lot is first in line at quality', c.detail);
    if (c.kind === 'transfer') { step(d, w, 'Shortage agent', `Transfer of ${num(c.qty)} ${p.unit} booked`, `From ${placeName(w.plant === 1 ? 2 : 1)}, vehicle leaves today.`); erp(d, 'Shortage agent', 'transfers', 'day,part,qty,from,to,approved_by', [d.world.day, w.part, c.qty, placeName(w.plant === 1 ? 2 : 1), placeName(w.plant), by]); }
    if (c.kind === 'special') { step(d, w, 'Follow-up agent', `Own vehicle booked to ${c.supplier}`, c.detail); erp(d, 'Follow-up agent', 'vehicles', 'day,supplier,part,cost,approved_by', [d.world.day, c.supplier, w.part, c.cost, by]); }
    if (isMove(c)) { step(d, w, 'Shortage agent', 'Production plan changed', c.title); erp(d, 'Shortage agent', 'plan_changes', 'day,change,approved_by', [d.world.day, c.title, by]); }
    if (c.kind === 'payment' || c.kind === 'new_order') audit(ME, c.kind === 'payment' ? 'Payment' : 'Placed an order', w.title, `${c.title}${c.qty ? `, ${num(c.qty)} ${p.unit}` : ''}${c.cost ? `, ${inr(c.cost)}` : ''}`, w);
  }
  for (const x of made.filter((m) => m.kind === 'order')) sendOrder(d, w, x);
  // The dates in the ERP now say what the suppliers really promised.
  for (const x of d.world.deliveries.filter((y) => y.part === w.part && y.plant === w.plant && y.kind === 'order' && !y.sent && y.leaves && y.leaves !== FAR)) moveDate(d, x, w);
  w.follows = [...way.chosen.filter((c) => c.kind === 'special').map((c) => c.ref), ...made.map((m) => m.id)];
  w.cost += way.cost; w.saved = w.before!.heldUp; d.spent += way.cost;
  w.status = 'watching'; w.phase = 'watch';
  hand(d, w, 'Ordering agent', 'Follow-up agent', w.follows.length ? `Please follow ${w.follows.length} deliver${w.follows.length > 1 ? 'ies' : 'y'} to the store` : 'Please watch this line');
  step(d, w, 'Follow-up agent', 'I watch this until the material is on the line', `The danger is over on ${short(d.world.day > lastDay(w) ? d.world.day : lastDay(w))}.`);
  tell(d, way.covers ? 'good' : 'bad', way.covers ? `${p.name}: plan is running, the line in ${placeName(w.plant)} does not stop.` : `${p.name}: plan is running, but ${num(way.left)} ${p.unit} stay missing in ${placeName(w.plant)}.`, w.id);
}
const lastDay = (w: Work) => { const b = w.before!; let i = b.balance.length - 1; while (i > 0 && b.balance[i] >= -0.005) i--; return b.days[i]; };
function moveDate(d: Desk, x: Delivery, w: Work) {
  const c = comingOf(d.world, x, trust(d.world, x.supplier), []); if (c.arrive === x.due) return;
  erp(d, 'Follow-up agent', 'date_changes', 'day,order,part,old_date,new_date', [d.world.day, x.po, x.part, x.due, c.arrive]);
  audit('Follow-up agent', `Changed the date of ${x.po} in the ERP`, w.title, `${short(x.due)} to ${short(c.arrive)}`, w);
  x.due = c.arrive;
}
function sendOrder(d: Desk, w: Work, x: Delivery) {
  if (!w.approved_by) throw new NotAllowed('The Ordering agent orders only after a yes.');
  if (x.ack) throw new NotAllowed(`${x.po} has been sent already.`);
  const p = partOf(d.world, x.part), s = supplierOf(d, x.supplier), amount = Math.round(x.qty * x.rate);
  erp(d, 'Ordering agent', 'purchase_orders', 'day,order,supplier,part,qty,rate,amount,due,plant,approved_by', [d.world.day, x.po, x.supplier, x.part, x.qty, x.rate, amount, x.due, x.plant, w.approved_by || ME]);
  say(d, { work: w.id, with: s.name, person: s.contact, side: 'us', how: 'email', text: `Dear ${s.contact},\n\nPlease find our order ${x.po}: ${num(x.qty)} ${p.unit} of ${p.name} (${p.code}) at ₹${x.rate}, delivery ${short(x.due)} to ${placeName(x.plant)}. Please confirm.\n\nPurchase team, ${buyer().name}`, english: '' });
  x.ack = 'sent'; x.confirmed = false; answers.set(x.id, d.tick + 1);
  prove(d, w, 'order', `Sent to ${s.contact}, ${s.name}`, x.po, x.qty, 0, x);
  step(d, w, 'Ordering agent', `Order ${x.po} sent to ${x.supplier}`, `${num(x.qty)} ${p.unit}, ${inr(amount)}, due ${short(x.due)}. Not accepted yet.`);
}
/** When the ERP or the supplier answers by itself. Only for running without a person at the controls. */
const answers = new Map<string, number>();
export const prove = (d: Desk, w: Work, kind: Proof['kind'], text: string, po = '', qty = 0, less = 0, row?: Delivery) => { w.trail.push({ kind, day: d.world.day, at: clock(d), text, po, qty, less, ...(row && { row: { ...row } }) }); };
export const openOrders = (d: Desk) => d.world.deliveries.filter((x) => x.ack && x.ack !== 'accepted');
const caseFor = (d: Desk, x: { id: string; po: string }) => d.work.find((w) => w.follows.includes(x.id)) ?? d.work.find((w) => w.orders.some((o) => o.po === x.po));
/** The entry number the ERP gives back. */
export const entryOf = (po: string) => `4500${String(17000 + Number(po.replace(/\D/g, ''))).slice(-6)}`;
/** One answer to an order: first the ERP takes it over, then the supplier accepts it. Each one comes once, and in this order. */
export function takeAnswer(d: Desk, x: Delivery) {
  const w = caseFor(d, x), s = supplierOf(d, x.supplier), p = partOf(d.world, x.part); if (!w || !x.ack || x.ack === 'accepted') return;
  d.clock = Math.min(d.clock + (x.ack === 'sent' ? 6 : 18), 18 * 60); answers.set(x.id, d.tick + 1);
  if (x.ack === 'sent') {
    x.ack = 'erp'; prove(d, w, 'erp', `Entry ${entryOf(x.po)}`, x.po, x.qty);
    return step(d, w, 'Ordering agent', `The ERP has taken over ${x.po}`, `Entry ${entryOf(x.po)}. The supplier has not accepted it yet.`);
  }
  x.ack = 'accepted'; x.confirmed = true;
  say(d, { work: w.id, with: s.name, person: s.contact, side: 'them', how: 'email', text: `Dear team,\n\nWe accept ${x.po}: ${num(x.qty)} ${p.unit} of ${p.name} at ₹${x.rate}. ${x.leaves ? `It leaves on ${short(x.leaves)}.` : `Delivery ${short(x.due)}.`}\n\nRegards,\n${s.contact}`, english: '', understood: `Accepted, ${x.leaves ? `leaves ${short(x.leaves)}` : `delivery ${short(x.due)}`}` });
  prove(d, w, 'accepted', `${s.contact} accepted it`, x.po, x.qty);
  step(d, w, 'Follow-up agent', `${s.name} accepted ${x.po}`, x.leaves ? `Leaves on ${short(x.leaves)}, arrives on ${short(x.due)}.` : `Delivery ${short(x.due)}.`);
  const mine = w.orders.filter((o) => o.kind === 'order' && !o.skip); // a list is done when every supplier has accepted
  if (w.kind === 'orders' && w.status === 'watching' && mine.every((o) => !openOrders(d).some((y) => y.po === o.po))) finish(d, w, `${mine.length} order${mine.length === 1 ? '' : 's'} placed and accepted`);
}

/* ---------- the other work ---------- */

function confirm(d: Desk, w: Work): boolean {
  const x = d.world.deliveries.find((y) => y.id === w.delivery);
  if (!x || x.sent) { finish(d, w, 'The goods are already on the road'); return true; }
  if (w.phase === 'found') { w.status = 'working'; addAsk(w, 'supply', x.supplier, supplierOf(d, x.supplier).contact, x.id, x.qty); w.phase = 'ask'; }
  const t = talk(d, w); if (t !== 'ready') return t === 'moved';
  const a = w.asks[0].answer!, mine = d.world.deliveries.filter((y) => baseId(y.id) === baseId(w.delivery) && !y.sent), tr = trust(d.world, x.supplier);
  const late = mine.filter((y) => comingOf(d.world, y, tr, []).arrive > addWork(x.due, tr.safe, d.world.closed_days));
  const l = ledgers(d.world).find((y) => y.part === w.part && y.plant === w.plant), danger = l && windowOf(d.world, l).stop >= 0;
  if (danger) {
    hand(d, w, 'Follow-up agent', 'Shortage agent', `${x.po}: ${inWords(d, w.asks[0], a, unitOf(d, w.part))}. Please count again`);
    // The same case goes on as a shortage, with the email and everything that was said. Only when this material has a case already does that one take over.
    if (!d.work.some((y) => y.kind === 'rescue' && open(y) && y.part === w.part && y.plant === w.plant)) {
      const now = windowOf(d.world, l);
      tell(d, 'bad', `${x.supplier}: ${inWords(d, w.asks[0], a, unitOf(d, w.part))}. ${nameOf(d, w.part)} will run short.`, w.id);
      Object.assign(w, { kind: 'rescue', status: 'working', phase: 'found', delivery: '', before: now, asks: [], headline: `Runs out on ${short(now.days[now.stop])}` });
      return true;
    }
    finish(d, w, `Late. This stops the line, see the shortage of ${nameOf(d, w.part)}`);
    tell(d, 'bad', `${x.supplier}: ${inWords(d, w.asks[0], a, unitOf(d, w.part))}. ${nameOf(d, w.part)} will run short.`, w.id);
    if (l) { lookAround(d); const r = [...d.work].reverse().find((y) => y.kind === 'rescue' && y.part === w.part && y.plant === w.plant); if (r) { w.follows = [r.id]; } }
    return true;
  }
  for (const y of mine) moveDate(d, y, w);
  finish(d, w, late.length ? 'Later than ordered, but the stock lasts. New date is in the ERP' : `Confirmed. ${inWords(d, w.asks[0], a, unitOf(d, w.part))}`);
  return true;
}
function finish(d: Desk, w: Work, headline: string) { w.status = 'done'; w.phase = 'closed'; w.closed = d.world.day; w.headline = headline; step(d, w, w.kind === 'replace' ? 'Rejected goods agent' : w.kind === 'orders' ? 'Ordering agent' : 'Follow-up agent', headline); }

function orders(d: Desk, w: Work): boolean {
  if (w.phase === 'check') {
    if (!free(d, 'Ordering agent')) return false;
    take(d, 'Ordering agent'); checkOrders(d, w);
    hand(d, w, 'Ordering agent', people().find((x) => x.id === w.approver)!.name, 'The order list needs a yes');
    w.phase = 'propose'; w.status = 'needs_you';
    return true;
  }
  if (w.phase === 'do') {
    for (const o of w.orders.filter((x) => !x.skip)) {
      if (o.kind === 'later') { const x = d.world.deliveries.find((y) => y.id === o.delivery); if (x) { erp(d, 'Ordering agent', 'date_changes', 'day,order,part,old_date,new_date', [d.world.day, x.po, x.part, x.due, o.date]); x.due = o.date; x.leaves = ''; x.confirmed = true; x.moved = true; const s = supplierOf(d, x.supplier); say(d, { work: w.id, with: s.name, person: s.contact, side: 'us', how: 'email', text: `Dear ${s.contact},\n\nPlease deliver ${x.po} on ${short(o.date)} instead of ${short(o.was)}. The quantity stays the same.\n\nPurchase team, ${buyer().name}`, english: '' }); step(d, w, 'Ordering agent', `${x.po} moved to ${short(o.date)}`, `${inr(o.amount)} stays in the bank longer.`); } continue; }
      o.po = `PO-${d.next.po++}`;
      const x: Delivery = { id: `D-${o.po}`, po: o.po, kind: 'order', part: o.part, plant: o.plant, supplier: o.supplier, qty: o.qty, rate: o.rate, due: o.date, leaves: '', told_on: '', sent: '', arrives: '', special: false, confirmed: false };
      d.world.deliveries.push(x); sendOrder(d, w, x);
    }
    const n = w.orders.filter((x) => !x.skip && x.kind === 'order').length;
    if (n) Object.assign(w, { status: 'watching', phase: 'watch', headline: `${n} order${n === 1 ? '' : 's'} sent. Waits for the ERP and the suppliers` }); else finish(d, w, 'The open orders are moved');
    return true;
  }
  return false;
}
/** Once a day, when the shortages are settled, the list of normal orders is made. It already counts on the plans that wait for approval. */
function buyingList(d: Desk): boolean {
  if (d.bought === d.world.day || d.work.some((w) => atWork(d, w))) return false;
  d.bought = d.world.day;
  let w = d.world; for (const r of d.work.filter((x) => x.kind === 'rescue' && x.status === 'needs_you' && x.ways[x.pick])) w = applyWay(w, r, r.ways[r.pick].chosen, () => 'PO-new').world;
  const all = ledgers(w), list = toOrder(w, all), later = canWait(w, all); if (!list.length && !later.length) return true;
  const total = list.reduce((a, o) => a + o.amount, 0), head = people().find((x) => x.decides.includes('orders'))!, big = list.some((o) => head.limit !== null && o.amount > head.limit);
  const x = newWork(d, { kind: 'orders', title: `Orders for ${short(d.world.day)}`, orders: [...list, ...later], status: 'working', phase: 'check', approver: big ? people().find((p) => p.limit === null)!.id : head.id, headline: [list.length ? `${list.length} order${list.length > 1 ? 's' : ''} to place, ${inr(total)}` : '', later.length ? `${later.length} to move later, ${inr(later.reduce((a, o) => a + o.amount, 0))}` : ''].filter(Boolean).join('. ') });
  step(d, x, 'Ordering agent', 'Went through all materials', `${all.length} stock lines: need of the next weeks, stock, open orders, lead time and how late each supplier really is.`);
  if (list.length) step(d, x, 'Ordering agent', `${list.length} must be ordered today`, 'A day later they would eat into the safety stock.');
  if (later.length) step(d, x, 'Ordering agent', `${later.length} open order${later.length > 1 ? 's come' : ' comes'} too early`, 'It can be moved without any risk for the lines.');
  return true;
}

function replace(d: Desk, w: Work): boolean {
  if (w.phase === 'found') { w.status = 'working'; addAsk(w, 'replace', w.supplier, supplierOf(d, w.supplier).contact, '', w.orders[0].qty); w.phase = 'ask'; }
  const t = talk(d, w); if (t !== 'ready') return t === 'moved';
  const o = w.orders[0], lot = w.asks[0].answer!.lots[0], s = supplierOf(d, w.supplier);
  if (lot) hand(d, w, 'Rejected goods agent', 'Follow-up agent', `New goods leave on ${short(lot.date)}. Please follow them`);
  if (lot) { const x: Delivery = { id: `R-${w.id}`, po: o.po, kind: 'replacement', part: w.part, plant: w.plant, supplier: w.supplier, qty: lot.qty, rate: 0, due: addWork(lot.date, s.transit_days, d.world.closed_days), leaves: lot.date, told_on: d.world.day, sent: '', arrives: '', special: false, confirmed: true }; d.world.deliveries.push(x); w.follows = [x.id]; }
  erp(d, 'Rejected goods agent', 'claims', 'day,supplier,order,part,qty,amount', [d.world.day, w.supplier, o.po, w.part, o.qty, o.amount]);
  step(d, w, 'Rejected goods agent', 'Told Accounts not to pay for the rejected goods', `${num(o.qty)} ${unitOf(d, w.part)}, ${inr(o.amount)}, until the replacement is here.`);
  w.status = 'watching'; w.phase = 'watch'; w.headline = lot ? `Replacement leaves on ${short(lot.date)}, ${inr(o.amount)} held back` : `${inr(o.amount)} held back`;
  return true;
}

/* ---------- the clock ---------- */

const ORDER = { rescue: 0, replace: 1, confirm: 2, orders: 3 };
/** One moment: every agent does one thing, on whatever piece of work waits for it. False when nothing can move. */
export function tick(d: Desk = theDesk()): boolean {
  d.tick++; d.clock = Math.min(d.clock + 2, 18 * 60);
  if (d.checked !== d.world.day) { lookAround(d); return true; }
  if (d.auto) for (const x of openOrders(d)) if ((answers.get(x.id) ?? 0) <= d.tick) takeAnswer(d, x);
  const line = d.work.filter((w) => atWork(d, w)).sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (a.before?.stop ?? 99) - (b.before?.stop ?? 99));
  let moved = 0; d.turn = {};
  for (const w of line) if ({ rescue, confirm, orders, replace }[w.kind](d, w)) moved++;
  if (moved || line.length || (d.auto && openOrders(d).length)) return true;
  return buyingList(d) && d.work.some((w) => w.kind === 'orders' && w.opened === d.world.day);
}
export const busy = (d: Desk) => d.checked !== d.world.day || d.bought !== d.world.day || d.work.some((w) => atWork(d, w)) || (d.auto && openOrders(d).length > 0);
/** A question whose answer comes from outside, some day. Nobody can do anything about it now. */
export const heldAsk = (w: Work) => w.asks.find((a) => a.held && a.sent && !a.answered);
const atWork = (_d: Desk, w: Work) => ['new', 'working', 'waiting'].includes(w.status) && !(w.status === 'waiting' && !!heldAsk(w) && w.asks.every((a) => a.answered || a.held));

/** The day ends, the next working day begins. */
export function nextDay(who: string, d: Desk = theDesk()) { passDay(d); audit(who, 'Started the next day', short(d.world.day)); keep(); }
export function passDay(d: Desk) {
  if (d.work.some((w) => ['new', 'working'].includes(w.status)) || d.checked !== d.world.day) throw new NotAllowed('The agent is still working on today. Wait a moment.');
  const days = d.world.plan.map((r) => r.date).sort(), last = days[days.length - 1];
  if (addWork(d.world.day, 1, d.world.closed_days) > last) throw new NotAllowed('The plan ends here. Reset to start again.');
  for (let i = 0; i < 2; i++) for (const x of openOrders(d)) takeAnswer(d, x); // nothing leaves a supplier who has not accepted
  d.clock = 18 * 60;
  const note = (l: ReturnType<typeof makeToday>) => { for (const n of l) {
    const w = d.work.find((x) => n.delivery && x.follows.includes(n.delivery)) ?? d.work.find((x) => x.kind === 'rescue' && x.status === 'watching' && x.part === n.part && x.plant === n.plant);
    // The papers of the goods belong to the case that ordered them.
    const own = n.po ? d.work.find((x) => x.trail.some((t) => t.kind === 'order' && t.po === n.po)) : undefined, at = own ?? w;
    if (own && n.arrived) { const all = own.trail.find((t) => t.kind === 'order' && t.po === n.po)!.qty, had = own.trail.filter((t) => t.kind === 'arrived' && t.po === n.po).reduce((a, t) => a + t.qty, 0); prove(d, own, 'arrived', 'Stores counted it', n.po, n.arrived, Math.max(0, Math.round(all - had - n.arrived))); }
    if (own && n.passed !== undefined) { const got = [...own.trail].reverse().find((t) => t.kind === 'arrived' && t.po === n.po)?.qty ?? n.passed; prove(d, own, 'quality', 'Quality tested it', n.po, n.passed, Math.max(0, Math.round(got - n.passed))); }
    if (at && open(at)) step(d, at, 'Follow-up agent', n.text);
    if (n.passed === undefined || own) tell(d, n.kind, n.text, at?.id ?? '');
    if (n.rejected && n.supplier) claim(d, n.part!, n.plant!, n.supplier, n.rejected, rejectedKey(n.supplier, n.part!, [...d.world.past].reverse().find((x) => x.part === n.part && x.supplier === n.supplier)?.arrived ?? ''));
  } };
  note(makeToday(d.world)); note(dispatch(d.world));
  d.world.day = addWork(d.world.day, 1, d.world.closed_days); d.clock = 9 * 60;
  note(morning(d.world));
  for (const e of events().filter((x) => x.date === d.world.day)) happen(d, { type: e.type, part: e.part, plant: Number(e.plant), product: e.product, qty: Number(e.qty) }, e.text);
  // Old lists and plans were made with yesterday's numbers.
  for (const w of d.work.filter((x) => x.kind === 'orders' && x.status === 'needs_you')) { w.status = 'done'; w.phase = 'closed'; w.closed = d.world.day; w.headline = 'Not approved in time. See the new list of today'; }
  for (const w of d.work.filter((x) => x.kind === 'rescue' && ['needs_you', 'waiting'].includes(x.status))) {
    step(d, w, 'Shortage agent', 'A day has gone by, I count again', 'Stock, dates and options are different now.');
    const l = ledgers(d.world).find((x) => x.part === w.part && x.plant === w.plant)!; Object.assign(w, { status: 'working', phase: 'found', before: windowOf(d.world, l), asks: [], options: [], ways: [], pick: 0 });
    if (w.before!.stop < 0) { w.status = 'watching'; w.phase = 'watch'; }
  }
  closeWatched(d);
  // A question that is still open is asked once more.
  for (const w of d.work.filter((x) => x.kind === 'confirm' && x.status === 'waiting')) { const a = heldAsk(w); if (a && a.tries < 2) send(d, w, a); }
}
/** Closed only when the goods are here and the danger days are over. */
function closeWatched(d: Desk) {
  const all = ledgers(d.world);
  for (const w of d.work.filter((x) => x.status === 'watching')) {
    if (w.follows.some((id) => d.world.deliveries.some((x) => x.id === id))) continue;
    if (w.kind === 'replace') { finish(d, w, 'Replacement arrived, claim closed'); continue; }
    const l = all.find((x) => x.part === w.part && x.plant === w.plant), lost = d.news.filter((n) => n.kind === 'stop' && n.work === w.id).length;
    if (w.kind === 'orders') continue; // closed by the suppliers' answers
    if (!w.before || (l && windowOf(d.world, l).stop >= 0)) continue;
    // With an order the proof is the material itself: here, tested, and enough for every day. A changed plan is over only when its days are over.
    const bought = w.trail.filter((t) => t.kind === 'order').map((t) => t.po), tested = bought.length > 0 && bought.every((po) => { const sum = (k: Proof['kind']) => w.trail.filter((t) => t.kind === k && t.po === po).reduce((a, t) => a + t.qty + (k === 'quality' ? t.less : 0), 0); return sum('quality') > 0 && sum('quality') >= sum('order') - 0.5; }), way = w.ways[w.pick], only = !way || (way.covers && way.chosen.every((c) => c.kind === 'other_source'));
    if (tested && only && !lost) {
      const q = w.trail.filter((t) => t.kind === 'quality').reduce((a, t) => a + t.qty, 0); d.saved += w.saved;
      finish(d, w, `${num(q)} ${unitOf(d, w.part)} arrived, passed quality and ${q === 1 ? 'is' : 'are'} in the store`); prove(d, w, 'closed', 'Enough for every day of the plan'); continue;
    }
    if (lastDay(w) >= d.world.day) continue;
    d.saved += lost ? 0 : w.saved;
    finish(d, w, lost ? 'Closed. The line stood still in between' : `Closed. The line never stopped. ${inr(w.saved)} of sales were at risk${w.cost ? ` for ${inr(w.cost)} extra` : ''}`);
  }
}

export interface Event_ { type: string; part?: string; plant?: number; product?: string; qty?: number; delivery?: string }
/** Something changes in the plant or at a supplier. */
export function happen(d: Desk, e: Event_, text = '') {
  const w = d.world;
  if (e.type === 'count') {
    let left = -(e.qty ?? 0); const had = w.stock.filter((s) => s.part === e.part && s.plant === e.plant && s.state === 'usable').reduce((a, s) => a + s.qty, 0); left = Math.min(left, had);
    for (const s of w.stock.filter((x) => x.part === e.part && x.plant === e.plant && x.state === 'usable')) { const q = Math.min(s.qty, left); s.qty = Math.round((s.qty - q) * 100) / 100; left -= q; }
    tell(d, 'bad', text || `Stores counted ${nameOf(d, e.part!)} in ${placeName(e.plant!)}: ${num(-(e.qty ?? 0))} ${unitOf(d, e.part!)} fewer than the ERP says.`);
  }
  if (e.type === 'demand') { for (const r of w.plan.filter((x) => x.product === e.product && x.date > w.day)) r.qty = Math.round(r.qty * (1 + (e.qty ?? 0) / 100)); tell(d, 'bad', text || `${w.products.find((p) => p.code === e.product)!.customer} raised its order for ${w.products.find((p) => p.code === e.product)!.name} by ${e.qty}%.`); }
  if (e.type === 'late') { const x = w.deliveries.find((y) => y.id === e.delivery); if (x && !x.sent) { x.leaves = addWork(x.leaves && x.leaves > w.day && x.leaves !== FAR ? x.leaves : w.day, e.qty ?? 5, w.closed_days); x.told_on = w.day; x.confirmed = true; x.special = false; tell(d, 'bad', `${x.supplier} writes: ${x.po}, ${nameOf(d, x.part)}, leaves only on ${short(x.leaves)}.`); } }
  d.checked = ''; d.bought = '';
  for (const x of d.work.filter((y) => y.kind === 'orders' && ['needs_you', 'working'].includes(y.status))) { x.status = 'done'; x.phase = 'closed'; x.closed = w.day; x.headline = 'Replaced by a new list, because something changed'; }
  // A plan that waits for approval was made before this. It is worked out again.
  for (const x of d.work.filter((y) => y.kind === 'rescue' && y.status === 'needs_you')) { const l = ledgers(w).find((y) => y.part === x.part && y.plant === x.plant)!; x.before = windowOf(w, l); x.phase = 'solve'; x.status = 'working'; step(d, x, 'Shortage agent', 'Something changed, I calculate again', d.news[d.news.length - 1].text); }
}

/* ---------- what a person can do ---------- */

export const personOf = (id: string) => { const p = people().find((x) => x.id === id); if (!p) throw new NotAllowed('Person not found.'); return p; };
export const workOf = (d: Desk, id: string) => { const w = d.work.find((x) => x.id === id); if (!w) throw new NotAllowed('This work was not found.'); return w; };
export function setOn(on: boolean, user: string) { const d = theDesk(); d.on = on; if (d.hit) d.hit.held = false; if (on) d.started = true; audit(personOf(user).name, on ? 'Started the agent' : 'Paused the agent', ME); keep(); }
export function setPlay(on: boolean) { theDesk().play = on; keep(); }
export function setLimit(limit: number, user: string) { const d = theDesk(), p = personOf(user); if (p.limit !== null && p.id !== 'arun') throw new NotAllowed('Only the purchase head or the CFO can change this.'); audit(p.name, 'Changed what the agent may do alone', ME, `${inr(d.limit)} to ${inr(limit)}`); d.limit = limit; keep(); }
export function choose(id: string, pick: number) { const d = theDesk(), w = workOf(d, id); if (w.status !== 'needs_you' || !w.ways[pick]) throw new NotAllowed('This cannot be chosen now.'); w.pick = pick; const way = w.ways[pick], cfo = people().find((x) => x.limit === null)!, head = people().find((x) => x.decides.includes('orders'))!; w.approver = !way.covers || (head.limit !== null && way.buy + way.cost > head.limit) ? cfo.id : head.id; w.headline = `${wayText(w, way, unitOf(d, w.part))}. Extra cost ${inr(way.cost)}`; keep(); }
export function approveWork(id: string, user: string, skip: string[] = []) { const d = theDesk(); try { agree(d, workOf(d, id), personOf(user), skip); } finally { keep(); } }
function agree(d: Desk, w: Work, p: ReturnType<typeof personOf>, skip: string[] = []) {
  if (w.status !== 'needs_you') throw new NotAllowed('This is not waiting for approval.');
  if (w.approver !== p.id) throw new NotAllowed(`This one is for ${personOf(w.approver).name}.`);
  if (w.kind === 'rescue' && !w.ways.length) throw new NotAllowed('There is no plan to approve here.');
  if (w.kind === 'orders') { for (const o of w.orders) o.skip = skip.includes(o.id); if (w.orders.every((o) => o.skip)) throw new NotAllowed('Leave at least one line in, or send it back.'); }
  if (w.kind === 'orders' && w.checks?.key !== listKey(w) && !checkOrders(d, w)) throw new NotAllowed(`The Ordering agent stops this: ${w.checks!.list.find((c) => !c.ok)!.detail}`);
  w.approved_by = p.name; w.phase = 'do'; w.status = 'working';
  hand(d, w, p.name, 'Ordering agent', 'Yes, go ahead');
  step(d, w, 'Person', `Approved by ${p.name}`);
  const said = w.orders.filter((o) => !o.skip), left = w.orders.length - said.length;
  audit(p.name, 'Approved', w.title, w.kind === 'orders' ? `${said.map((o) => `${num(o.qty)} ${unitOf(d, o.part)} ${nameOf(d, o.part)}`).join(', ')}${left ? `. Left out: ${left}` : ''}` : w.headline, w, true);
  // What a person said yes to is done at once, also when the agent is paused.
  if (w.kind === 'rescue') carryOut(d, w); else orders(d, w);
}
/** The person does not want one of the steps. The agent looks for another way without it. */
export function without(id: string, option: string, user: string) {
  const d = theDesk(), w = workOf(d, id), p = personOf(user);
  if (w.status !== 'needs_you' || w.kind !== 'rescue') throw new NotAllowed('This is not waiting for approval.');
  const c = w.ways[w.pick]?.chosen.find((x) => x.id === option); if (!c) throw new NotAllowed('This step is not in the plan.');
  const before = { options: w.options, ways: w.ways, pick: w.pick, refused: [...w.refused] };
  w.refused.push(c.kind === 'other_source' ? `supplier ${c.supplier}` : option);
  const s = solve(d.world, w); if (!s.ways.length) { Object.assign(w, before); throw new NotAllowed('Without this step there is no way to help the line.'); }
  Object.assign(w, { options: s.options, ways: s.ways, pick: 0 });
  step(d, w, 'Person', `${p.name} does not want: ${c.title}`); audit(p.name, 'Took out a step', w.title, c.title, w, true); step(d, w, 'Shortage agent', 'Found another way', wayText(w, s.ways[0], unitOf(d, w.part)));
  w.phase = 'agree'; w.status = 'working'; hand(d, w, p.name, 'Shortage agent', `Not this: ${c.title}`);
  keep();
}
/** A person writes the supplier's reply. It goes the same way as any other reply. */
export async function play(id: string, ask: string, text: string) {
  const find = () => { const d = theDesk(), w = workOf(d, id), a = w.asks.find((x) => x.id === ask); if (!a || a.answered || !a.sent) throw new NotAllowed('This question is already answered.'); return { d, w, a }; };
  let { d, w, a } = find(), ready: Answer | undefined;
  // With Qwen or Claude chosen at the top, the model reads it. The rules check the result, and take over when the model fails.
  if (engine() !== 'saved' && canGoLive()) try {
    const r = await readReplyLive(liveModel(), text, { today: d.world.day, ordered: a.qty, unit: unitOf(d, w.part) }), sum = r.lots.reduce((x, l) => x + l.qty, 0), open = a.what === 'source', rule = readReply(text, { today: d.world.day, ordered: a.qty, closed: d.world.closed_days, open, names: namesFor(d, w, a) });
    ready = sum > a.qty * 1.001 && !open ? rule : together(rule, { lots: r.lots.map((l) => ({ ...l, date: isReal(l.date) ? addWork(l.date, 0, d.world.closed_days) : l.date })), no: r.refuses && !r.lots.length, payment: r.waits_for_payment, unclear: r.lots.length || r.refuses || r.waits_for_payment ? '' : r.unclear || 'The reply does not say how much is ready and which day it leaves.', reason: '', day: d.world.day }, d.world.day);
  } catch (e) { setSetting('last_error', explain(e, liveModel())); }
  ({ d, w, a } = find());
  const ans = hear(d, w, a, text, '', outside(a) ? howFor(d, a) : 'inside', ready); keep(); return ans;
}
/** Notes what a simulation did, so that the screen can say which problem came and which agents started because of it. With hold the agents wait until a person starts them on the Live agent page. */
export function noteHit(d: Desk, from: Hit['from'], hold: boolean, h: Pick<Hit, 'title' | 'bad' | 'text'> & Partial<Hit>): Hit {
  const held = hold && busy(d); if (held) d.on = false;
  return (d.hit = { agent: 'Shortage agent', work: '', ...h, from, held });
}
/** The open case that has to deal with it, if there is one already. */
export function hitBy(d: Desk, e: Event_): string {
  const x = d.world.deliveries.find((y) => y.id === e.delivery), part = x?.part ?? e.part, plant = x?.plant ?? e.plant, l = d.work.filter((w) => open(w) && w.kind !== 'orders');
  return (l.find((w) => !!x && (w.follows.includes(x.id) || w.delivery === x.id)) ?? l.find((w) => w.kind === 'rescue' && w.part === part && w.plant === plant))?.id ?? '';
}
export const stepsNow = (d: Desk): Hit['from'] => Object.fromEntries(d.work.map((w) => [w.id, w.steps.length]));
const PROBLEM: Record<string, string> = { late: 'An order comes late', count: 'The stock is less than the ERP says', demand: 'A customer wants more' };
export function makeHappen(e: Event_, user: string, hold = false): Hit { const d = theDesk(), from = stepsNow(d); happen(d, e); noteHit(d, from, hold, { title: PROBLEM[e.type] ?? 'Something changed', bad: true, text: d.news.at(-1)?.text ?? '', work: hitBy(d, e) }); audit('Demo control', 'Made something happen', 'Lets in what comes from outside', d.news[d.news.length - 1]?.text ?? ''); keep(); return d.hit!; }

/** Who does what at this moment. Taken from the real steps, never invented. */
export function teamNow(d: Desk): Now[] {
  const live = d.on && busy(d), title = (id: string) => d.work.find((w) => w.id === id)?.title ?? '';
  return TEAM.map(({ role }) => {
    const mine = casesOf(d, role), open = mine.filter((w) => w.status !== 'done').length, l = d.last[role], done = d.work.flatMap((w) => w.steps).filter((s) => s.who === role && s.day === d.world.day).length, base = { role, done, cases: mine.length, open, work: l?.work ?? '', title: title(l?.work ?? '') };
    if (live && l && d.tick - l.tick <= 2) return { ...base, state: 'works', text: l.text };
    const out = d.work.flatMap((w) => w.asks.filter((a) => a.sent && !a.answered && askerOf(a) === role).map((a) => ({ w, a }))), yes = d.work.filter((w) => w.status === 'needs_you'), go = d.work.filter((w) => w.status === 'watching' && w.follows.length);
    if (out.length) return { ...base, state: 'waits', work: out[0].w.id, title: out[0].w.title, text: out.length > 1 ? `Waits for ${out.length} answers` : `Waits for ${out[0].a.person}` };
    if (role === 'Ordering agent' && yes.length) return { ...base, state: 'waits', work: yes[0].id, title: '', text: `Needs a yes for ${yes.length} case${yes.length > 1 ? 's' : ''}` };
    if (role === 'Follow-up agent' && go.length) return { ...base, state: 'waits', work: go[0].id, title: '', text: `Follows the goods of ${go.length} case${go.length > 1 ? 's' : ''}` };
    return { ...base, state: 'rests', text: !d.started ? 'Not started yet' : done ? 'Done for now' : live ? 'No case for it yet' : 'Nothing to do today' };
  });
}
/** The cases an agent owns or has had its hands on today. */
export const casesOf = (d: Desk, role: Agent) => d.work.filter((w) => (w.status !== 'done' || w.closed === d.world.day) && w.steps.some((s) => s.who === role));
export function stateOf(): PState {
  const d = theDesk(), w = d.world, all = ledgers(w);
  return { company: buyer(), outside: outsideOf(d), hit: d.hit ?? null, day: w.day, first: d.first, at: clock(d), on: d.on, busy: busy(d), play: d.play, started: d.started, limit: d.limit, parts: w.parts, products: w.products, lines: w.lines, plan: w.plan, stock: w.stock, suppliers: w.suppliers, sources: w.sources, bom: w.bom, deliveries: w.deliveries, ledgers: all, reach: Object.fromEntries(all.map((l) => [l.key, normalDay(w, l.part, l.plant, l.days)])), held: Object.fromEntries(all.map((l) => windowOf(w, l)).filter((l) => l.stop >= 0).map((l) => [l.key, l.heldUp])), trust: w.suppliers.map((s) => trust(w, s.name)), work: d.work, messages: d.messages, news: d.news, saved: d.saved, spent: d.spent, team: teamNow(d), hands: d.hands.slice(-200) };
}
let timer: ReturnType<typeof setInterval> | null = null;
export function startDesk() { timer ??= setInterval(() => { let d: Desk; try { d = theDesk(); } catch { return; /* a data file is missing, the screen says which one */ } if (!d.on || !busy(d)) return; try { tick(d); } catch (e) { console.error(e); d.on = false; tell(d, 'bad', `The agent stopped: ${(e as Error).message}`); } keep(); }, config.stepMs); }
export type { Chosen, NewOrder };
