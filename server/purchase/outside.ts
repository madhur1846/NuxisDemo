// The demo control. In a real company emails, the ERP, trucks and the quality lab come by themselves. Here a person lets them in one by one.
// It is not part of the product: it never decides anything, it only lets something happen that the agents then have to deal with.
import type { Ask, Delivery, Hit, Outside, Work, World } from '../../shared/purchase.ts';
import { NotAllowed } from '../actions.ts';
import { addWork } from './calendar.ts';
import { dispatch, makeToday, morning, type DayNews } from './day.ts';
import { partOf } from './engine.ts';
import { ME, noteHit, stepsNow, answer, audit, busy, happen, hear, heldAsk, howFor, keep, openOrders, passDay, personOf, prove, step, takeAnswer, theDesk, type Desk } from './desk.ts';
import { num, short } from './people.ts';
import { FAR } from './rescue.ts';

const UNCLEAR = 'Dear team,\n\nWe are trying our best. The material will come soon.\n\nRegards,\n';
const held = (d: Desk) => d.work.map((w) => ({ w, a: heldAsk(w) })).find((x) => x.a);
const poOf = (d: Desk, ref: string) => d.world.deliveries.find((x) => x.id === ref)?.po ?? '';
const wday = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
/** The order of a running shortage that has not left the supplier yet. */
const ordered = (d: Desk): Delivery | undefined => d.world.deliveries.find((x) => x.ack === 'accepted' && !x.sent && d.work.some((w) => w.status === 'watching' && w.follows.includes(x.id)));
/** The order that arrives tomorrow, if there is one. */
const onRoad = (d: Desk): Delivery | undefined => { const got = tomorrow(d.world).filter((n) => n.arrived).map((n) => n.po); return d.world.deliveries.find((x) => x.ack === 'accepted' && x.qty >= 2 && got.includes(x.po)); };
const testing = (d: Desk) => d.world.stock.find((s) => s.state === 'checking' && d.work.some((w) => w.status === 'watching' && w.trail.some((t) => t.kind === 'arrived' && t.po === s.lot)));

/** What the next day brings. Tried on a copy, so nothing real changes. */
function tomorrow(w0: World): DayNews[] { const w = structuredClone(w0), news = makeToday(w).filter((n) => n.kind === 'stop'); dispatch(w); w.day = addWork(w.day, 1, w.closed_days); return [...news, ...morning(w).filter((n) => n.arrived || n.passed !== undefined)]; }
function ahead(d: Desk): string {
  const w = d.world, own = (n: DayNews) => Number(d.work.some((x) => x.status !== 'done' && x.trail.some((t) => t.po === n.po))), l = tomorrow(w).sort((a, b) => own(b) - own(a));
  return l.slice(0, 2).map((n) => (n.arrived ? `${num(n.arrived)} ${partOf(w, n.part!).unit} of ${partOf(w, n.part!).name.toLowerCase()} arrive` : n.passed !== undefined ? `Quality has tested the ${partOf(w, n.part!).name.toLowerCase()}` : 'A line stands still')).join('. ') || 'No goods arrive';
}
export function outsideOf(d: Desk): { next: Outside | null; other: Outside[] } {
  if (d.auto || busy(d)) return { next: null, other: [] };
  const h = held(d), yes = d.work.some((w) => w.status === 'needs_you' && w.ways.length), wait = openOrders(d)[0], other: Outside[] = [], next = addWork(d.world.day, 1, d.world.closed_days), end = d.world.plan.reduce((a, r) => (r.date > a ? r.date : a), '');
  if (h) other.push({ id: 'unclear', label: 'An unclear reply', detail: `${h.a!.person} writes only “It will come soon”` });
  if (!h && d.read.length) other.push({ id: 'again', label: 'The same email again', detail: `${d.read.at(-1)!.split(' ')[0]} is sent a second time` });
  const go = ordered(d), road = onRoad(d), lot = testing(d);
  if (go) other.push({ id: 'late', label: 'The new supplier is late', detail: `${go.supplier} sends ${go.po} two days later` });
  if (road) other.push({ id: 'less', label: 'Only half of it arrives', detail: `Tomorrow ${num(Math.floor(road.qty / 2))} of ${num(road.qty)} ${partOf(d.world, road.part).unit} of ${road.po}` });
  if (lot) other.push({ id: 'hold', label: 'Quality holds the goods', detail: `${lot.lot} fails the test` });
  const main: Outside | null = h ? { id: 'mail', label: `An email from ${h.a!.to} arrives`, detail: `Their answer about ${poOf(d, h.a!.ref)}` } : yes ? null
    : wait ? (wait.ack === 'sent' ? { id: 'erp', label: `The ERP takes over ${wait.po}`, detail: 'It sends back an entry number' } : { id: 'accept', label: `${wait.supplier} accepts ${wait.po}`, detail: 'By email' })
    : next <= end ? { id: 'day', label: `${wday(next)}, ${short(next)}`, detail: ahead(d) } : null;
  return { next: main, other };
}

/** Lets one thing in. Every one of them goes through the same door as in real work: a reply is read, goods are counted, a day passes. */
export function letIn(id: string, user: string, d: Desk = theDesk(), hold = false): Hit {
  const o = outsideOf(d), it = [o.next, ...o.other].find((x) => x?.id === id); if (!it) throw new NotAllowed('This cannot happen now.');
  const h = held(d), open = openOrders(d)[0], from = stepsNow(d), news = d.news.length, said = d.messages.length;
  if (id === 'mail') { const po = poOf(d, h!.a!.ref); answer(d, h!.w, h!.a!); d.read.push(`${po} ${d.messages.at(-1)!.id}`); d.checked = d.world.day; }
  if (id === 'unclear') { const { w, a } = h!; hear(d, w, a!, `${UNCLEAR}${a!.person}`, '', howFor(d, a!)); w.status = 'waiting'; }
  if (id === 'again') again(d);
  if (id === 'erp' || id === 'accept') takeAnswer(d, open);
  if (id === 'late') { const x = ordered(d)!; happen(d, { type: 'late', delivery: x.id, qty: 2 }); }
  if (id === 'less') { const x = onRoad(d)!, got = Math.floor(x.qty / 2); d.world.deliveries.push({ ...x, id: `${x.id}r`, qty: x.qty - got, leaves: FAR, told_on: d.world.day, sent: '', arrives: '', confirmed: false }); x.qty = got; for (const w of d.work) if (w.follows.includes(x.id)) w.follows.push(`${x.id}r`); passDay(d); }
  if (id === 'hold') { const s = testing(d)!, w = d.work.find((x) => x.trail.some((t) => t.po === s.lot))!; s.state = 'blocked'; prove(d, w, 'quality', 'Failed the test, on hold', s.lot, 0, s.qty); step(d, w, 'Rejected goods agent', `Quality holds ${s.lot}`, `${num(s.qty)} ${partOf(d.world, s.part).unit} are in the store but cannot be used. They are not counted.`); d.checked = ''; d.bought = ''; }
  if (id === 'day') passDay(d);
  if (d.on === false && id !== 'erp' && id !== 'accept') d.on = true;
  personOf(user); audit('Demo control', it.label, 'Lets in what comes from outside', it.detail);
  const hit = noteHit(d, from, hold, { ...told(d, it, from, news), ...(id === 'mail' ? late(d, h!.w, h!.a!) : {}) }), mail = d.messages.slice(said).find((m) => m.side === 'them' && m.how === 'email');
  if (mail) hit.mail = { from: `${mail.person}, ${mail.with}`, text: mail.text };
  keep(); return hit;
}
/** The problem in the words of the desk: its own new steps and news, nothing else. */
function told(d: Desk, it: Outside, from: Hit['from'], news: number): Pick<Hit, 'title' | 'bad' | 'text'> & Partial<Hit> {
  const steps = d.work.flatMap((w) => w.steps.slice(from[w.id] ?? 0)), fresh = d.news.slice(news), wrong = fresh.filter((n) => n.kind === 'bad' || n.kind === 'stop'), bad = wrong.length > 0 || ['unclear', 'hold', 'less', 'late'].includes(it.id), s = steps[0];
  const text = !wrong.length && it.id === 'day' ? `${it.detail}.` : wrong.length ? wrong.map((n) => n.text).join(' ') : s ? `${s.text}. ${s.detail}`.replace(/\.\. /, '. ').trim() : fresh.map((n) => n.text).join(' ') || it.detail;
  return { title: it.label, bad, text, ...(it.id !== 'late' && s && s.who !== 'Person' ? { agent: s.who, job: JOB[it.id] ?? '' } : {}) };
}
const JOB: Record<string, string> = { mail: 'Reads the email. Then the Shortage agent looks if a line will stop.', unclear: 'Asks again. Nothing is counted until there is an amount and a day.', again: 'It knows this email already. Nothing changes.', day: 'Notes what has come and what has left. Then the Shortage agent counts every material again.', erp: 'It wrote the entry number into the case.', accept: 'It noted the promised day and follows the goods.', less: 'Notes what is missing. Then the Shortage agent counts again.', hold: 'Takes the goods out of the count. Then the Shortage agent counts again.' };
/** What the reply of a supplier means, compared with what was ordered. */
function late(d: Desk, w: Work, a: Ask): Partial<Hit> {
  const p = partOf(d.world, w.part), l = a.answer?.lots ?? [], first = l[0], rest = l.slice(1), sum = rest.reduce((x, y) => x + y.qty, 0), name = p.name.toLowerCase(); if (!first) return {};
  if (!rest.length && first.qty >= a.qty - 0.5) return { bad: false, title: `${a.to} sends everything`, text: `All ${num(a.qty)} ${p.unit} of ${name} leave on ${short(first.date)}.` };
  const now = first.date <= d.world.day ? 'today' : `on ${short(first.date)}`;
  return { bad: true, title: sum ? `${num(sum)} ${p.unit} of ${name} come late` : `${num(a.qty - first.qty)} ${p.unit} of ${name} are missing`, text: `We ordered ${num(a.qty)} ${p.unit} from ${a.to}. Only ${num(first.qty)} ${p.unit} leave ${now}.${rest.map((x) => ` ${rest.length > 1 ? '' : 'The other '}${num(x.qty)} ${p.unit} leave on ${short(x.date)}.`).join('')}` };
}
/** The same email a second time changes nothing: no new count, no second order. */
function again(d: Desk) {
  const [po, msg] = d.read.at(-1)!.split(' '), m = d.messages.find((x) => x.id === Number(msg)), w = m && d.work.find((x) => x.id === m.work); if (!w) return;
  step(d, w, 'Follow-up agent', `The same email about ${po} came again, nothing changes`, `It is the email of ${short(m.day)}, ${m.at}. It was read once and counts once.`);
}
