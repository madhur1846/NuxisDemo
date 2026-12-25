// "Tell the agent": a person writes in their own words what should be different. The agent says what it understood and what would change.
// The same calculation runs twice: first on a copy, to show it, and after the yes on the real plan.
import type { Answer, Delivery, GuideAnswer, Intent, Ledger, NewOrder, Way, Work, World } from '../../shared/purchase.ts';
import { people } from '../data.ts';
import { NotAllowed } from '../actions.ts';
import { inr } from '../rules.ts';
import { canGoLive, engine, liveModel, readWishLive } from '../agent/live.ts';
import { addWork } from './calendar.ts';
import { ledgers, partOf, place } from './engine.ts';
import { normalDay } from './buying.ts';
import { askText, num, short } from './people.ts';
import { plain } from './replies.ts';
import { applyWay, solve, writePromise, type Solved } from './rescue.ts';
import { ME, addAsk, audit, checkIt, hand, howFor, keep, nameOf, newWork, personOf, planKey, rescue, step, supplierOf, theDesk, unitOf, wayText, windowOf, workOf, type Desk } from './desk.ts';
import { baseId, is, openGroup, readWish, type Read } from './wish.ts';

const cfo = () => people().find((p) => p.limit === null)!, head = () => people().find((p) => p.decides.includes('orders'))!;
const UNCLEAR = 'I am not sure what you want. Tell me what to change, for example an amount, a supplier or a day.';

function mayGuide(d: Desk, id: string, user: string): Work {
  const w = workOf(d, id), p = personOf(user);
  if (['new', 'working', 'waiting'].includes(w.status)) throw new NotAllowed('I am still working on this. Tell me as soon as I have a plan.');
  if (w.kind === 'replace' || (w.kind !== 'confirm' && w.status === 'done')) throw new NotAllowed('This is finished.');
  if (w.status === 'needs_you' ? w.approver !== user && user !== cfo().id : user !== head().id && user !== cfo().id) throw new NotAllowed(`This one is for ${w.status === 'needs_you' ? personOf(w.approver).name : head().name}. You are looking as ${p.name}.`);
  return w;
}

/** A promise somebody heard on the phone counts like a reply to our own question. */
function heard(d: Desk, w: Work, supplier: string, ref: string, answer: Answer) {
  if (supplier === 'Accounts') {
    const a = w.asks.find((x) => x.what === 'payment')!; a.answered = true; a.answer = answer;
    for (const x of d.world.deliveries.filter((y) => y.supplier === a.ref && !y.sent && w.asks.some((z) => z.what === 'supply' && z.ref === y.id))) writePromise(d.world, x.id, { ...answer, lots: [{ qty: x.qty, date: addWork(answer.lots[0].date, 1, d.world.closed_days) }] });
    return;
  }
  const group = d.world.deliveries.filter((x) => ref && baseId(x.id) === ref && !x.sent), what = group.length ? 'supply' : 'source', person = supplierOf(d, supplier).contact;
  let qty = answer.lots.reduce((a, l) => a + l.qty, 0);
  if (group.length) {
    qty = group.reduce((a, x) => a + x.qty, 0);
    const one: Delivery = { ...group[0], id: ref, qty, special: false, leaves: '' };
    d.world.deliveries = d.world.deliveries.filter((x) => !group.includes(x)).concat(one);
    writePromise(d.world, ref, answer);
  }
  w.asks = w.asks.filter((a) => !(a.to === supplier && a.what === what));
  addAsk(w, what, supplier, person, what === 'supply' ? ref : '', qty);
  Object.assign(w.asks.at(-1)!, { id: `${w.id}-${d.next.msg}h`, sent: true, answered: true, tries: 1, answer });
}

function count(d: Desk, w: Work, to: number) {
  const rows = d.world.stock.filter((s) => s.part === w.part && s.plant === w.plant && s.state === 'usable'); let less = rows.reduce((a, s) => a + s.qty, 0) - to;
  if (!rows.length) throw new NotAllowed('There is no usable stock of this material to correct.');
  if (less < 0) rows[0].qty = Math.round((rows[0].qty - less) * 100) / 100;
  else for (const s of rows) { const q = Math.min(s.qty, less); s.qty = Math.round((s.qty - q) * 100) / 100; less -= q; }
}

type Todo = { what: Work['asks'][number]['what']; to: string; person: string; ref: string; qty: number; phone: boolean };
function askFor(d: Desk, w: Work, i: Extract<Intent, { do: 'ask' }>): Todo | string {
  const old = w.asks.find((a) => a.to === i.to && a.what !== 'plan');
  const supplier = d.world.suppliers.find((s) => s.name === i.to);
  if (!supplier) return old && w.status === 'needs_you' ? { what: old.what, to: old.to, person: old.person, ref: old.ref, qty: old.qty, phone: false } : `I have no question for ${i.to} about ${nameOf(d, w.part)}.`;
  const open = openGroup(d.world, w, i.to), src = d.world.sources.find((s) => s.part === w.part && s.supplier === i.to);
  const real = open && d.world.deliveries.find((x) => baseId(x.id) === open.id && !x.sent);
  if (open && real) return { what: 'supply', to: i.to, person: supplier.contact, ref: real.id, qty: real.qty, phone: i.phone };
  if (src?.approved === 'No') return `${i.to} may not supply this. ${src.note}.`;
  if (!src || w.status !== 'needs_you') return `Nothing is open with ${i.to} for ${nameOf(d, w.part)}.`;
  return { what: 'source', to: i.to, person: supplier.contact, ref: '', qty: Math.max(i.qty || old?.qty || 0, src.moq), phone: i.phone };
}

interface Thought { question: string; solved: Solved | null; before: Ledger | null; todo: Todo[]; lines: GuideAnswer['lines']; facts: boolean; effect: string; then: string }

/** Puts what the person said into the plan and calculates again. It changes the desk it is given, so for a preview it gets a copy. */
function think(d: Desk, w: Work, intents: Intent[], user: string): Thought {
  const t = work(d, w, intents);
  return user === cfo().id ? { ...t, then: '' } : t; // the CFO sends it to nobody
}
function work(d: Desk, w: Work, intents: Intent[]): Thought {
  const out: Thought = { question: '', solved: null, before: null, todo: [], lines: [], facts: false, effect: '', then: '' }, wants = intents.some((i) => i.do === 'cfo');
  if (w.kind === 'orders') return changeLines(d, w, intents, out);
  const running = w.status !== 'needs_you', wish = structuredClone(w.wish ?? { qty: {}, use: [], budget: null });
  if (running && intents.some((i) => ['no', 'use', 'qty', 'budget', 'cfo'].includes(i.do))) return { ...out, question: 'This plan is already running, the orders are out. You can tell me what you heard from a supplier, correct the stock, or ask me to call someone.' };
  for (const i of intents) {
    if (i.do === 'said') { heard(d, w, i.supplier, i.ref, i.answer); out.facts = true; }
    if (i.do === 'stock') { count(d, w, i.to); out.facts = true; }
    if (i.do === 'ask') { const t = askFor(d, w, i); if (typeof t === 'string') return { ...out, question: t }; out.todo.push(t); }
    if (i.do === 'no') { w.refused = [...new Set([...w.refused, i.what])]; wish.use = wish.use.filter((u) => u !== i.what); if (i.what.startsWith('supplier ')) delete wish.qty[i.what.slice(9)]; }
    if (i.do === 'use') { wish.use = [...new Set([...wish.use, i.what])]; w.refused = w.refused.filter((r) => r !== i.what && !(i.what.startsWith('special ') && r === 'kind special')); }
    if (i.do === 'qty') { wish.qty[i.supplier] = { qty: i.qty, upto: i.upto }; w.refused = w.refused.filter((r) => r !== `supplier ${i.supplier}`); }
    if (i.do === 'budget') wish.budget = i.amount;
  }
  w.wish = wish;
  const l = windowOf(d.world, ledgers(d.world).find((x) => x.part === w.part && x.plant === w.plant)!);
  out.before = l;
  if (running) {
    const free = w.ways[w.pick]?.left ?? 0;
    out.effect = l.stop < 0 || l.short <= free + 0.5 ? 'The line still has enough material. The plan stays as it is.' : `Then the line would stop on ${short(l.days[l.stop])}, ${num(l.short)} ${unitOf(d, w.part)} short. I look for a new way at once.`;
    return out;
  }
  if (out.todo.length) return out;
  const s = solve(d.world, w);
  out.solved = s;
  if (s.ledger.stop < 0) return out;
  if (!s.ways.length) return { ...out, question: why(d, w, s) };
  const way = s.ways[0], h = head();
  out.then = w.approver === cfo().id && !wants && !out.facts && way.covers && (h.limit === null || way.buy + way.cost <= h.limit) ? '' : wants || !way.covers || (h.limit !== null && way.buy + way.cost > h.limit) ? cfo().name : '';
  return out;
}

/** Why the wish cannot be met, with the reason from the option itself. */
function why(d: Desk, w: Work, s: Solved): string {
  const all = [...s.options, ...s.swaps], free = solve(d.world, { ...w, wish: undefined }), best = free.ways[0];
  for (const u of w.wish?.use ?? []) {
    const fit = all.filter((o) => is(o, u));
    if (!fit.length) return u.includes('special') ? 'Our own vehicle would not bring it any earlier.' : u === 'kind swap' ? 'No two production days can change places here: a customer would get the goods too late, or it would not help.' : u === 'kind transfer' ? `Plant ${w.plant === 1 ? 2 : 1} has nothing to spare. It needs its own stock.` : 'This is not possible for this material.';
    if (fit.every((o) => o.no)) return `That does not help. ${fit[0].title}: ${fit[0].no}.`;
  }
  for (const [name] of Object.entries(w.wish?.qty ?? {})) if (!s.options.some((o) => o.supplier === name && o.kind === 'other_source' && !o.no)) { const o = s.options.find((x) => x.supplier === name && x.kind === 'other_source'); return o ? `${name} cannot help in time. ${o.no}.` : `${name} has not been asked yet. Tell me to ask them first.`; }
  if (w.wish?.budget !== null && w.wish?.budget !== undefined && best) return `With at most ${inr(w.wish.budget)} nothing helps the line. The lowest-cost way I found costs ${inr(best.cost)}.`;
  const no = s.options.filter((o) => o.no && o.no !== 'You did not want this' && !['payment'].includes(o.kind)).slice(0, 3).map((o) => `${o.title}: ${o.no}.`);
  return `Then nothing else helps the line in time. ${no.join(' ')}`.trim();
}

/* ---------- the order list ---------- */

/** The world as it would be with the plans that wait for a yes, because the order list counts on them too. */
function planned(d: Desk): World {
  let w = d.world; for (const r of d.work.filter((x) => x.kind === 'rescue' && x.status === 'needs_you' && x.ways[x.pick])) w = applyWay(w, r, r.ways[r.pick].chosen, () => 'PO-new').world;
  return w;
}
function after(w: World, o: NewOrder | null, part: string, plant: number): Ledger {
  const x = structuredClone(w);
  if (o?.kind === 'order') x.deliveries.push({ id: 'D-new', po: 'PO-new', kind: 'order', part, plant, supplier: o.supplier, qty: o.qty, rate: o.rate, due: o.date, leaves: '', told_on: '', sent: '', arrives: '', special: false, confirmed: true });
  if (o?.kind === 'later') { const y = x.deliveries.find((z) => z.id === o.delivery); if (y) { y.due = o.date; y.leaves = ''; } }
  return ledgers(x).find((l) => l.part === part && l.plant === plant)!;
}
function changeLines(d: Desk, w: Work, intents: Intent[], out: Thought): Thought {
  const world = planned(d), text = (o: NewOrder) => (o.kind === 'later' ? `${o.po}, delivery ${short(o.date)}` : `${num(o.qty)} ${unitOf(d, o.part)} from ${o.supplier}, delivery ${short(o.date)}`);
  for (const i of intents) {
    if (i.do === 'cfo') { out.then = cfo().name; continue; }
    if (i.do !== 'line') continue;
    const o = w.orders.find((x) => x.id === i.id); if (!o) continue;
    const old = { ...o }, src = d.world.sources.find((s) => s.part === o.part && s.supplier === (i.supplier ?? o.supplier));
    if (i.skip) {
      const l = after(world, null, o.part, o.plant); w.orders = w.orders.filter((x) => x !== o);
      const bad = o.kind === 'order' && l.stop >= 0 && l.stop <= normalDay(world, o.part, o.plant, l.days) + 1;
      out.lines.push({ id: o.id, name: nameOf(d, o.part), was: text(old), now: o.kind === 'later' ? `stays on ${short(o.was)}` : 'No order today', amount: o.kind === 'order' ? -old.amount : 0, bad, effect: o.kind === 'later' ? '' : bad ? `Careful: it runs out on ${short(l.days[l.stop])}, and a later order may come too late.` : `${l.stop >= 0 ? `It lasts until ${short(l.days[l.stop - 1])}. ` : ''}I put it on the list again tomorrow.` });
      continue;
    }
    if (o.kind === 'order' && src) {
      if (i.supplier) { o.supplier = i.supplier; o.rate = src.rate; o.date = addWork(d.world.day, src.lead_days, d.world.closed_days); if (!i.qty) o.qty = Math.max(src.moq, Math.ceil(o.qty / src.pack - 1e-9) * src.pack); }
      if (i.qty) o.qty = i.qty;
      if (i.date) { const first = addWork(d.world.day, src.lead_days, d.world.closed_days); if (i.date < first) return { ...out, question: `${o.supplier} needs ${src.lead_days} working days. The earliest day for ${nameOf(d, o.part)} is ${short(first)}.` }; o.date = i.date; }
      o.amount = Math.round(o.qty * o.rate);
    } else if (i.date) { if (i.date <= d.world.day) return { ...out, question: 'Please give a day after today.' }; o.date = i.date; }
    const l = after(world, o, o.part, o.plant), was = after(world, old, old.part, old.plant), from = place(l.days, o.date > old.date ? o.date : old.date) + 1, low = (x: Ledger) => x.balance.findIndex((b, k) => k >= from && b < x.safety - 0.005), a = low(l), b = low(was);
    // With a smaller amount the rest comes with a later order, as long as there is time for one.
    const rest = !i.date && l.stop > normalDay(world, o.part, o.plant, l.days) + 1;
    const bad = !rest && l.stop >= 0 && (was.stop < 0 || l.stop < was.stop);
    const effect = rest && l.stop < (was.stop < 0 ? 999 : was.stop) ? `Lasts only until ${short(l.days[l.stop - 1])}. The rest comes on the list again in time.` : bad ? `Careful: then the line stops on ${short(l.days[l.stop])}${was.stop >= 0 ? `, not on ${short(was.days[was.stop])}` : ''}.` : a >= 0 && (b < 0 || a < b) ? `It goes below the safety stock on ${short(l.days[a])}${b >= 0 ? ` instead of ${short(was.days[b])}` : ''}. The line does not stop.` : a >= 0 ? `Lasts until ${short(l.days[a])}, then the next order is due.` : 'Enough for the whole plan.';
    o.why = `Changed by a person. ${effect}`;
    out.lines.push({ id: o.id, name: nameOf(d, o.part), was: text(old), now: text(o), amount: o.kind === 'order' ? o.amount - old.amount : 0, effect, bad });
  }
  if (!w.orders.length) return { ...out, question: 'Then nothing is left in the list. Leave at least one line in.' };
  const h = head(); if (!out.then && w.approver !== cfo().id && w.orders.some((o) => o.kind === 'order' && h.limit !== null && o.amount > h.limit)) out.then = cfo().name;
  return out;
}

/* ---------- what the person sees, and the yes ---------- */

/** The amounts in a text, without days and without numbers that belong to a material's name. */
export function numbersIn(text: string, d: Desk): string[] {
  const t = d.world.parts.reduce((a, p) => a.split(p.name.toLowerCase()).join(' '), plain(text)).replace(/\b\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|tareekh|tarikh)\w*|\b(?:jan|feb|dec)\w* \d{1,2}\b|\b20\d\d-\d\d-\d\d\b/g, ' ');
  return [...t.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => String(Number(m[0].replace(/,/g, ''))));
}
export async function guideWork(id: string, user: string, note: string, option: string, live: boolean): Promise<GuideAnswer> {
  let w = mayGuide(theDesk(), id, user), by: GuideAnswer['by'] = 'words', read: Read = readWish(note, theDesk().world, w, option);
  // The usual sentences are free. A model is asked when the person wants it, or when Qwen is chosen and the fixed reading found nothing.
  if (canGoLive() && (live || (engine() === 'qwen' && !read.question && (!read.intents.length || read.missed.length)))) {
    const model = liveModel(), said = await readWishLive(model, note, contextOf(theDesk(), w, option));
    w = mayGuide(theDesk(), id, user);
    // The model only rewrites the note in plain sentences. The same fixed reading and the same checks decide what it means.
    // It may not bring in an amount that the person did not write. A small model likes to do that.
    const wrote = new Set(numbersIn(note, theDesk())), kept = said.filter((t) => numbersIn(t, theDesk()).every((n) => wrote.has(n)));
    const again = readWish(kept.join('. '), theDesk().world, w, option);
    if (kept.length < said.length) again.missed.push('the amount');
    if (again.intents.length && (!read.intents.length || live)) { read = again; by = model === 'claude' ? 'ai' : 'qwen'; }
  }
  const d = theDesk(), copy = structuredClone(d), cw = workOf(copy, id), old = w.ways[w.pick];
  const answer: GuideAnswer = { note, question: read.question || (read.intents.length ? '' : UNCLEAR), understood: read.understood, missed: read.missed, by, way: null, before: null, was: old ? { cost: old.cost, left: old.left, covers: old.covers } : null, solved: false, fresh: [], dropped: [], lines: [], asks: [], effect: '', then: '' };
  const t = answer.question ? null : think(copy, cw, read.intents, user);
  if (t) {
    const way: Way | undefined = t.solved?.ledger.stop === -1 ? undefined : t.solved?.ways[0], key = (c: Way['chosen'][number]) => `${c.id}:${c.qty}`, before = new Set(old?.chosen.map(key)), now = new Set(way?.chosen.map(key));
    Object.assign(answer, { question: t.question, before: t.before, way: way ?? null, solved: !!t.solved && t.solved.ledger.stop < 0, lines: t.lines, effect: t.effect, then: t.then });
    if (way && old) { answer.fresh = way.chosen.filter((c) => !before.has(key(c))).map((c) => c.id); answer.dropped = old.chosen.filter((c) => !now.has(key(c)) && !way.chosen.some((x) => x.id === c.id)).map((c) => `${c.title}${c.kind === 'other_source' ? `, ${num(c.qty)} ${unitOf(d, w.part)}` : ''}`); }
    answer.asks = t.todo.map((a) => {
      const s = d.world.suppliers.find((x) => x.name === a.to); if (!s) return { to: a.to, person: a.person, how: 'inside' as const, text: 'I ask the same question again.', english: '' };
      const ask = { id: '', what: a.what, to: a.to, person: a.person, ref: a.what === 'supply' ? a.ref : `${w.part}|${w.plant}`, qty: a.qty, sent: false, answered: false, due: 0, tries: a.phone ? 3 : 1, answer: null }, how = howFor(d, ask), stop = w.kind === 'rescue' && w.before && w.before.stop >= 0 ? short(w.before.days[w.before.stop]) : '';
      return { to: a.to, person: s.contact, how, ...askText(d.world, s, ask, d.world.deliveries.find((x) => x.id === a.ref), how, stop, w.note) };
    });
    if (way && !answer.question && old && planKey(way) === planKey(old) && !t.facts && !t.then) answer.effect = 'This is already the plan. Nothing would change.';
  }
  w.asked = answer.question ? null : { user, note, intents: read.intents, key: sign(answer) };
  audit(personOf(user).name, 'Told the agent what to do differently', w.title, note, w);
  audit(ME, answer.question ? 'Asked back' : 'Said what it understood', w.title, answer.question || answer.understood.join(' '), w);
  keep();
  return answer;
}
const sign = (a: Pick<GuideAnswer, 'way' | 'solved' | 'lines' | 'then'>) => JSON.stringify([a.way ? [planKey(a.way), a.way.cost, a.way.left] : '', a.solved, a.lines.map((l) => l.now), a.then]);

export function decideGuide(id: string, user: string, yes: boolean) {
  const d = theDesk(), w = mayGuide(d, id, user), asked = w.asked, p = personOf(user);
  if (!asked || asked.user !== user) throw new NotAllowed('There is nothing to decide. Tell the agent again.');
  w.asked = null;
  if (!yes) { audit(p.name, 'Did not take the changed plan', w.title, asked.note, w); return keep(); }
  // First on a copy again: when something changed in the meantime, the person must see it before.
  const copy = structuredClone(d), t0 = think(copy, workOf(copy, id), asked.intents, user), solved0 = !!t0.solved && t0.solved.ledger.stop < 0;
  if (t0.question || sign({ way: solved0 ? null : t0.solved?.ways[0] ?? null, solved: solved0, lines: t0.lines, then: t0.then }) !== asked.key) { keep(); throw new NotAllowed('Something changed in the meantime. Tell the agent again.'); }
  const t = think(d, w, asked.intents, user);
  step(d, w, 'Person', `${p.name} wrote: “${asked.note}”`);
  audit(p.name, 'Approved the changed plan', w.title, asked.note, w, true);
  if (w.kind === 'orders') {
    const n = w.orders.filter((o) => o.kind === 'order'), later = w.orders.length - n.length;
    w.headline = [n.length ? `${n.length} order${n.length > 1 ? 's' : ''} to place, ${inr(n.reduce((a, o) => a + o.amount, 0))}` : '', later ? `${later} to move later` : ''].filter(Boolean).join('. ');
    step(d, w, 'Ordering agent', 'Changed the list', t.lines.map((l) => `${l.name}: ${l.now}`).join('. '));
    if (t.then) { w.approver = cfo().id; step(d, w, 'Ordering agent', `Sent to ${t.then} for approval`); }
    return keep();
  }
  if (w.status !== 'needs_you') {
    for (const a of t.todo) { const x = newWork(d, { kind: 'confirm', part: w.part, plant: w.plant, supplier: a.to, delivery: a.ref, title: `${d.world.deliveries.find((y) => y.id === a.ref)?.po ?? 'Order'}, ${nameOf(d, w.part)}`, headline: `${p.name} asked for it` }); addAsk(x, a.what, a.to, a.person, a.ref, a.qty); Object.assign(x, { status: 'working', phase: 'ask' }); if (a.phone) x.asks[0].tries = 2; }
    if (t.facts) d.checked = '';
    return keep();
  }
  if (t.todo.length) {
    for (const a of t.todo) { w.asks = w.asks.filter((x) => !(x.to === a.to && x.what === a.what)); addAsk(w, a.what, a.to, a.person, a.ref, a.qty); Object.assign(w.asks.at(-1)!, { id: `${w.id}-${d.next.msg}${a.what}`, tries: a.phone ? 2 : 0 }); }
    Object.assign(w, { phase: 'ask', status: 'working' });
    return keep();
  }
  const s = t.solved!;
  Object.assign(w, { options: s.options, ways: s.ways, pick: 0, before: s.ledger });
  if (s.ledger.stop < 0) { Object.assign(w, { status: 'watching', phase: 'watch', headline: 'Solved by the new numbers', saved: 0, approved_by: p.name }); step(d, w, 'Shortage agent', 'With the new numbers the line has enough material', 'Nothing has to be bought or moved.'); return keep(); }
  step(d, w, 'Shortage agent', 'Made a new plan from it', `${wayText(w, s.ways[0], unitOf(d, w.part))}. Extra cost ${inr(s.ways[0].cost)}.`);
  // A plan that goes to the CFO is only passed on. Everything else is approved by this yes.
  if (t.then) { checkIt(d, w); hand(d, w, 'Ordering agent', t.then, `Plan of ${p.name}, needs a yes`); Object.assign(w, { approver: cfo().id, phase: 'propose', status: 'needs_you', headline: `${s.ways[0].covers ? '' : 'Only part can be saved: '}${wayText(w, s.ways[0], unitOf(d, w.part))}. Extra cost ${inr(s.ways[0].cost)}` }); step(d, w, 'Ordering agent', `Sent to ${t.then} for approval`, `${p.name} suggests this plan.`); return keep(); }
  hand(d, w, p.name, 'Shortage agent', 'A better plan in my own words');
  Object.assign(w, { pre: { user, key: planKey(s.ways[0]) }, phase: 'agree', status: 'working' });
  d.turn = {}; rescue(d, w); // asks Planning when days change places, otherwise it carries the plan out at once
  if (!d.on) for (let i = 0; i < 12 && ['agree', 'check'].includes(w.phase); i++) { d.tick += 2; d.turn = {}; rescue(d, w); }
  keep();
}

/** What a model needs to know to read the note. */
const contextOf = (d: Desk, w: Work, option: string) => ({
  today: d.world.day, material: w.part ? partOf(d.world, w.part).name : '', unit: w.part ? unitOf(d, w.part) : '', step: w.ways[w.pick]?.chosen.find((c) => c.id === option)?.title ?? (w.orders.find((o) => o.id === option) ? nameOf(d, w.orders.find((o) => o.id === option)!.part) : ''),
  plan: w.kind === 'orders' ? w.orders.map((o) => `${nameOf(d, o.part)}: ${num(o.qty)} ${unitOf(d, o.part)} from ${o.supplier}, delivery ${short(o.date)}`) : (w.ways[w.pick]?.chosen ?? []).map((c) => `${c.title}${c.qty ? `, ${num(c.qty)} ${unitOf(d, w.part)}` : ''}`),
  suppliers: d.world.suppliers.filter((s) => (w.part ? d.world.sources.some((x) => x.part === w.part && x.supplier === s.name) : w.orders.some((o) => d.world.sources.some((x) => x.part === o.part && x.supplier === s.name)))).map((s) => `${s.name} (${s.contact})`), orders: w.kind === 'orders',
});
