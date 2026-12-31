// The desk of the AI Sales Executive. It keeps every enquiry with its steps. No email leaves this computer.
import { NotAllowed } from '../actions.ts';
import { audit, getSetting, setSetting } from '../db.ts';
import { parseCsv, readText } from '../data.ts';
import { changed } from '../events.ts';
import { inr } from '../rules.ts';
import { canGoLive, engine, explain, liveModel, NAMES, readEnquiryLive } from '../agent/live.ts';
import { addWork, calendarDays } from '../purchase/calendar.ts';
import { short } from '../purchase/people.ts';
import { FIELDS, fitOf, kindOf, loadOn, missing, questions, readMail, readOrder, risksOf, showField, stateOfPlace, totals, waitDays, type Fields, type Heard, type OldQ, type Quote, type SCase, type SPerson, type SState, type Sku, type Totals } from '../../shared/sales.ts';

interface Setup { name: string; note: string; state: string; people: { id: string; name: string; role: string; max_discount: number }[]; valid_days: number; payment: string; production: { name: string; role: string }; dispatch_days: number; follow_up_days: number[] }
const KEY = 'sales', n = (v: unknown) => Number(v), rows = (f: string) => parseCsv(readText(`sales/${f}.csv`));
export const setup = (): Setup => JSON.parse(readText('sales/company.json'));
export const salesPeople = (): SPerson[] => setup().people.map((p) => ({ id: p.id, name: p.name, role: p.role, max: p.max_discount }));
const skus = (): Sku[] => rows('price_list').map((r) => ({ code: String(r.code), mat: String(r.material), dia: n(r.diameter_mm), type: String(r.type), fit: String(r.fitting), brake: String(r.brake), load: n(r.load_kg), temp: n(r.max_temp_c), rate: n(r.rate), gst: n(r.gst_pct), hsn: String(r.hsn), stock: n(r.stock), make: n(r.make_days) }));
const freights = () => Object.fromEntries(rows('freight').map((r) => [String(r.state), n(r.freight_rs)]));
/** The real day of this computer in the local time zone, so the demo is never out of date. */
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

type Desk = Omit<SState, 'skus' | 'freight' | 'company' | 'people' | 'busy'>;
let desk: Desk | null = null, busy = '';
const nice = (x: number) => x.toLocaleString('en-IN');

function fresh(run: number): Desk {
  const day = addWork(localDay(), 0, []), ago = (x: unknown) => calendarDays(day, -n(x)), plan = setup().follow_up_days;
  const base = JSON.parse(readText('sales/enquiries.json')) as { id: string; customer: string; subject: string; at: string; text: string; reply: string; start?: boolean }[], known = rows('customers');
  const cases = base.map((e): SCase => blank(e.id, e.customer, String(known.find((c) => c.customer === e.customer)?.person ?? ''), e.subject, e.text, day, e.at, e.reply));
  const d: Desk = { run, day, cases, open: rows('open_quotations').map((r) => { const done = n(r.reminders_sent), sent = ago(r.sent_days_ago); return { id: String(r.id), customer: String(r.customer), person: String(r.person), item: String(r.item), value: n(r.value), sent, done, next: addWork([addWork(sent, plan[Math.min(done, plan.length - 1)], []), calendarDays(day, 1)].sort().at(-1)!, 0, []), last: String(r.last_word) }; }),
    old: rows('old_quotations').map((r) => oldOf(r, ago)) };
  desk = d;
  for (const e of base) if (e.start) { const c = d.cases.find((x) => x.id === e.id)!; understand(c, readMail(c.mail), 'rules'); }
  return d;
}
const blank = (id: string, customer: string, person: string, subject: string, mail: string, day: string, at: string, ready: string): SCase => ({ id, customer, person, subject, mail, at, day, own: false, phase: 'new', approver: '', first: null, draft: '', asked: '', ready, reply: '', fields: null, need: 0, fits: [], risks: [], engineer: null, quote: null, discount: { pct: 0, note: '' }, approved: '', sentOn: '', plan: [], heard: null, remind: '', steps: [], reader: '' });

/** Which old quotation is worth a message. Won, lost and "do not write" are left alone. */
function oldOf(r: Record<string, unknown>, ago: (x: unknown) => string): OldQ {
  const q = { id: String(r.id), customer: String(r.customer), person: String(r.person), item: String(r.item), value: n(r.value), sent: ago(r.sent_days_ago), last: String(r.last_word), lastOn: ago(r.last_days_ago), done: '' }, since = n(r.last_days_ago), wait = n(r.wait_days), s = String(r.state);
  const dear = `Dear ${q.person},\n\n`, end = '\n\nIf yes, we will send you a fresh quotation with today\'s price.\n\nRegards,\nSales team', on = `our quotation ${q.id} for ${q.item}`;
  if (s === 'won') return { ...q, advice: 'leave', why: 'Already an order', draft: '' };
  if (s === 'lost') return { ...q, advice: 'leave', why: 'They bought it from somebody else', draft: '' };
  if (s === 'stop') return { ...q, advice: 'leave', why: 'They asked us not to write again', draft: '' };
  if (s === 'postponed') return since >= wait ? { ...q, advice: 'write', why: `They wanted to wait ${wait} days. It is ${since} days now`, draft: `${dear}${on[0].toUpperCase()}${on.slice(1)} was on hold, because your project had moved. Has it started again?${end}` } : { ...q, advice: 'wait', why: `They wanted to wait. Ask again in ${wait - since} days`, draft: '' };
  return { ...q, advice: 'write', why: 'They never answered, and nobody reminded them', draft: `${dear}We sent you ${on}. Is this requirement still open?${end}` };
}

export function theSales(): Desk { desk ??= getSetting<Desk | null>(KEY, null) ?? fresh(1); return desk; }
const save = () => { setSetting(KEY, desk); changed('sales'); };
export function resetSales() { const run = (desk ?? getSetting<Desk | null>(KEY, null))?.run ?? 0; desk = null; busy = ''; fresh(run + 1); save(); }
export const salesState = (): SState => { const d = theSales(), s = setup(); return { ...d, company: { name: s.name, note: s.note, state: s.state, pay: s.payment }, people: salesPeople(), skus: skus(), freight: freights(), busy }; };

const clock = () => new Date().toTimeString().slice(0, 5);
function step(c: SCase, who: string, text: string, detail = '') {
  const d = theSales(); c.steps.push({ who, text, detail, day: d.day, at: clock() });
  audit(who, text, `${c.customer}, ${c.id}`, detail, `s${d.run}:${c.id}:${c.steps.length - 1}:${d.day} ${clock()}`);
}
export const caseOf = (id: string) => { const c = theSales().cases.find((x) => x.id === id); if (!c) throw new NotAllowed('This enquiry is not here. The demo may have been reset.'); return c; };
const person = (id: string) => { const p = salesPeople().find((x) => x.id === id); if (!p) throw new NotAllowed('Choose a person of the sales team first.'); return p; };
/** Only the person whose turn it is may decide. The manager may decide for the sales executive. */
function may(c: SCase, user: string): SPerson { const p = person(user), a = person(c.approver || 'neha'); if (p.id !== a.id && !(p.id === 'vikram' && a.id === 'neha')) throw new NotAllowed(`${a.name}, ${a.role}, decides this.`); return p; }
const inPhase = (c: SCase, ...l: SCase['phase'][]) => { if (!l.includes(c.phase)) throw new NotAllowed('This step is already done.'); };

/* ---------- reading ---------- */
/** Demo mode reads with rules. With Claude or Qwen chosen, the model reads, and every value must have its words in the email. */
async function read(text: string): Promise<{ f: Fields; by: string }> {
  if (engine() === 'saved' || !canGoLive()) return { f: readMail(text), by: 'rules' };
  try { return { f: await readEnquiryLive(liveModel(), text), by: NAMES[liveModel()] }; } catch (e) { setSetting('last_error', explain(e, liveModel())); return { f: readMail(text), by: `rules, because ${NAMES[liveModel()]} did not answer` }; }
}
const list = (f: Fields) => FIELDS.filter(([k]) => f[k]).map(([k, name]) => `${name}: ${showField(k, f[k]!.v)}`).join('. ');

function understand(c: SCase, f: Fields, by: string) {
  c.first = f; c.reader = by; const gone = missing(f);
  step(c, 'Enquiry agent', `Read the email of ${c.customer}`, list(f) || 'No detail was found.');
  if (!gone.length) { step(c, 'Enquiry agent', 'Nothing is missing', 'The email has everything a quotation needs.'); c.fields = f; return void match(c); }
  step(c, 'Enquiry agent', `Found ${gone.length} missing detail${gone.length > 1 ? 's' : ''}`, FIELDS.filter(([k]) => gone.includes(k)).map(([, name]) => name).join(', '));
  c.draft = letter(c, f); c.phase = 'ask'; c.approver = 'neha';
  step(c, 'Enquiry agent', 'Wrote the questions to the customer', c.draft);
}
const hello = (c: SCase) => `Dear ${c.person.split(' ')[0] || 'Sir or Madam'},\n\n`, bye = '\n\nRegards,\nNeha Kapoor\nNorthstar Castors';
function letter(c: SCase, f: Fields) {
  const q = questions(f), item = f.mat ? `${f.mat.v} castors` : 'castors';
  return `${hello(c)}Thank you for your enquiry${f.qty ? ` for ${nice(Number(f.qty.v))} ${item}` : ''}. So that we suggest the right castor, please tell us:\n\n${q.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\nA drawing or a photo of the trolley also helps.${bye}`;
}

export async function startCase(id: string) {
  const c = caseOf(id); inPhase(c, 'new'); if (busy) throw new NotAllowed('The agent is reading. One moment.');
  busy = id; changed('sales'); try { const r = await read(c.mail); if (theSales().cases.includes(c) && c.phase === 'new') understand(c, r.f, r.by); } finally { busy = ''; save(); }
}
export async function addEnquiry(customer: string, person_: string, text: string) {
  const d = theSales(), id = `E-${Math.max(...d.cases.map((x) => Number(x.id.slice(2)))) + 1}`, c = blank(id, customer || 'New customer', person_, 'New enquiry', text, d.day, clock(), '');
  c.own = true; d.cases.unshift(c); await startCase(id); return id;
}
/** The questions go out after a yes. */
export function sendQuestions(id: string, user: string, text: string) {
  const c = caseOf(id); inPhase(c, 'ask'); const p = may(c, user); c.asked = text; c.phase = 'wait'; c.approver = '';
  step(c, p.name, text === c.draft ? 'Approved the questions' : 'Changed and approved the questions', text); step(c, 'Enquiry agent', `Questions sent to ${c.customer}`, 'Simulated. No email left this computer.'); save();
}
/** The customer answers. In the demo a person lets the answer in. */
export async function replyCase(id: string, text: string) {
  const c = caseOf(id); if (!c.asked || c.sentOn || !['wait', 'engineer', 'quote'].includes(c.phase)) throw new NotAllowed('No answer is open here.'); if (busy) throw new NotAllowed('The agent is reading. One moment.');
  busy = id; changed('sales');
  try {
    const r = await read(text); if (!theSales().cases.includes(c)) return;
    c.reply = text; c.reader = r.by; c.fields = { ...c.first, ...r.f }; Object.assign(c, { fits: [], risks: [], engineer: null, quote: null, phase: 'wait', approver: '' });
    step(c, 'Enquiry agent', `Read the answer of ${c.customer}`, list(r.f) || 'No detail was found.');
    const gone = missing(c.fields);
    if (gone.length) { c.first = c.fields; c.asked = ''; c.reply = ''; c.draft = letter(c, c.fields); c.phase = 'ask'; c.approver = 'neha'; step(c, 'Enquiry agent', `Still ${gone.length} missing, asks again`, c.draft); } else match(c);
  } finally { busy = ''; save(); }
}

/* ---------- the castor and the quotation ---------- */
function match(c: SCase) {
  const f = c.fields!, all = skus(); c.need = loadOn(f); c.fits = all.map((s) => fitOf(s, f, c.need)); c.risks = risksOf(f, c.fits, all);
  step(c, 'Quotation agent', `One castor has to carry ${c.need} kg`, `(${f.load!.v} kg load + ${f.tare!.v} kg trolley) ÷ ${Math.max(1, Number(f.wheels!.v) - 1)} castors. One castor is left out, because one wheel may not touch the ground.`);
  if (c.risks.length) { c.phase = 'engineer'; c.approver = 'anil'; step(c, 'Quotation agent', 'Made no quotation, sent it to the engineer', c.risks.join(' ')); return; }
  const best = all.filter((s) => c.fits.find((x) => x.code === s.code)?.ok).sort((a, b) => a.rate - b.rate)[0];
  step(c, 'Quotation agent', `Chose ${best.code}`, `It carries ${best.load} kg. ${all.length - 1} other castors were checked and left out.`); quote(c, best);
}
const inter = (c: SCase) => stateOfPlace(String(c.fields!.place!.v)) !== setup().state;
export const sums = (c: SCase): Totals => totals(c.quote!, skus().find((s) => s.code === c.quote!.code)!, inter(c));
function ready(c: SCase, s: Sku, qty: number): Pick<Quote, 'ready' | 'part'> {
  const day = theSales().day, now = addWork(day, setup().dispatch_days, []); return s.stock >= qty ? { ready: now, part: null } : { ready: addWork(day, s.make, []), part: s.stock > 0 ? { qty: s.stock, date: now } : null };
}
function quote(c: SCase, s: Sku) {
  const k = rows('customers').find((x) => x.customer === c.customer), pct = n(k?.discount_pct ?? 0), qty = Number(c.fields!.qty!.v), place = stateOfPlace(String(c.fields!.place!.v));
  c.discount = { pct, note: pct ? String(k!.note) : 'No discount is agreed with this customer' };
  c.quote = { no: `Q-${1200 + Number(c.id.slice(2)) - 200}`, code: s.code, qty, disc: pct, freight: freights()[place] ?? 0, valid: setup().valid_days, ...ready(c, s, qty) };
  c.phase = 'quote'; c.approver = whoMay(pct); const t = sums(c); step(c, 'Quotation agent', `Made quotation ${c.quote.no}, ${inr(t.total)}`, sumText(c, s, t)); step(c, 'Quotation agent', 'Added it up again, everything is right', 'Load, rate, discount limit, GST and delivery day were checked.');
}
const sumText = (c: SCase, s: Sku, t: Totals) => `${nice(c.quote!.qty)} × ₹${s.rate} = ${inr(t.gross)}. Discount ${c.quote!.disc}% = ${inr(t.less)}. Freight ${inr(c.quote!.freight)}. ${t.inter ? 'IGST' : 'CGST and SGST'} ${s.gst}% = ${inr(t.gst)}. Total ${inr(t.total)}.`;
const whoMay = (disc: number) => (disc <= person('neha').max ? 'neha' : 'vikram');

/** The engineer allows a castor for this use, or says no. */
export function engineerSays(id: string, user: string, code: string, note: string) {
  const c = caseOf(id); inPhase(c, 'engineer'); const p = may(c, user);
  if (!code) { c.engineer = { by: p.name, note, code: '' }; c.phase = 'closed'; c.approver = ''; step(c, p.name, 'Said no, we cannot supply this safely', note); return save(); }
  const s = skus().find((x) => x.code === code); if (!s) throw new NotAllowed('Choose a castor from the price list.');
  if (s.load < c.need) throw new NotAllowed(`${s.code} carries ${s.load} kg. This use needs ${c.need} kg on one castor.`);
  c.engineer = { by: p.name, note, code }; step(c, p.name, `Allowed ${code} for this use`, note); quote(c, s); save();
}
export function changeQuote(id: string, user: string, x: Partial<Pick<Quote, 'qty' | 'disc' | 'freight' | 'valid'>>) {
  const c = caseOf(id); inPhase(c, 'quote'); const p = person(user); if (p.id === 'anil') throw new NotAllowed('The sales team changes the quotation.');
  const top = person('vikram').max; if ((x.disc ?? 0) > top) throw new NotAllowed(`More than ${top}% discount is not allowed.`);
  const q = c.quote!, old = { ...q }, s = skus().find((y) => y.code === q.code)!; Object.assign(q, x); if (x.qty) Object.assign(q, ready(c, s, x.qty)); c.approver = whoMay(q.disc);
  const diff = ([['qty', 'Quantity', ''], ['disc', 'Discount', '%'], ['freight', 'Freight', ' rupees'], ['valid', 'Valid', ' days']] as const).filter(([k]) => old[k] !== q[k]).map(([k, name, u]) => `${name} ${nice(old[k])}${u} to ${nice(q[k])}${u}`);
  if (diff.length) { step(c, p.name, `Changed the quotation, now ${inr(sums(c).total)}`, diff.join('. ')); if (c.approver === 'vikram') step(c, 'Quotation agent', 'The discount is above 5%, asks the sales manager', `${q.disc}% needs the yes of ${person('vikram').name}.`); } save();
}
/** The quotation goes out, together with the plan for the reminders. */
export function approveQuote(id: string, user: string) {
  const c = caseOf(id); inPhase(c, 'quote'); const p = may(c, user), d = theSales(), q = c.quote!; if (q.disc > p.max) throw new NotAllowed(`${person('vikram').name} has to approve a discount of ${q.disc}%.`);
  c.approved = p.name; c.sentOn = d.day; c.phase = 'sent'; c.approver = ''; c.heard = null; const days = setup().follow_up_days;
  const texts = [`did you receive our quotation ${q.no}? Do you need a drawing?`, `is ${q.code} right for your trolley? Do you have a question about the price or the delivery?`, 'is this requirement still open, or has it moved to a later date?'];
  c.plan = days.map((x, i) => ({ day: addWork(calendarDays(d.day, x), 0, []), text: `Dear ${c.person.split(' ')[0] || 'Sir or Madam'}, ${texts[i]}`, sent: false }));
  step(c, p.name, `Approved quotation ${q.no}, ${inr(sums(c).total)}`, 'The three reminders are approved with it.'); step(c, 'Quotation agent', `Quotation ${q.no} sent to ${c.customer}`, 'Simulated. No email left this computer.');
  step(c, 'Follow-up agent', 'Planned three reminders', c.plan.map((x) => `${short(x.day)}: ${x.text}`).join('\n')); save();
}

/* ---------- the follow-up ---------- */
/** The demo goes on to the day of the next reminder. */
export function nextReminder(id: string) {
  const d = theSales(), c = caseOf(id); inPhase(c, 'sent'); const r = c.plan.find((x) => !x.sent)!; if (r.day > d.day) d.day = r.day;
  // Other quotations keep their own dates, and their reminders go out on the way.
  for (const o of d.cases) if (o.phase === 'sent') for (const x of o.plan) if (!x.sent && x.day <= d.day) { x.sent = true; step(o, 'Follow-up agent', `Sent reminder ${o.plan.indexOf(x) + 1} of ${o.plan.length}`, x.text); if (o.plan.every((y) => y.sent)) { o.phase = 'call'; o.approver = 'neha'; step(o, 'Follow-up agent', 'No answer to three reminders, asks you to call', `${o.person || o.customer}, quotation ${o.quote!.no}. The agent sends nothing more.`); } }
  for (const o of d.open) while (o.next <= d.day && o.done < 3) { o.done++; o.next = o.done < 3 ? addWork(calendarDays(o.next, 4), 0, []) : ''; if (!o.next) break; }
  // A quotation that has not gone out yet gets its dispatch day from today.
  for (const o of d.cases) if (o.phase === 'quote') Object.assign(o.quote!, ready(o, skus().find((y) => y.code === o.quote!.code)!, o.quote!.qty));
  save();
}
/** The customer answers the quotation. */
export function hearCase(id: string, text: string) {
  const d = theSales(), c = caseOf(id); inPhase(c, 'sent', 'call', 'later'); const kind = kindOf(text), q = c.quote!, s = skus().find((x) => x.code === q.code)!, dear = hello(c), left = c.plan.filter((x) => !x.sent).length;
  const h: Heard = { kind, text, means: '', next: '', draft: '', rows: [] }; c.approver = 'neha'; c.phase = 'heard';
  if (kind === 'late') { h.means = 'The delivery is too late for them';
    // The days are counted from today, not from the day of the quotation.
    if (q.part) { const now = addWork(d.day, setup().dispatch_days, []), rest = [q.ready, now].sort().at(-1)!; h.next = `${nice(q.part.qty)} are in stock and can leave on ${short(now)}. The agent offers two deliveries`; h.draft = `${dear}We can help. ${nice(q.part.qty)} castors are in stock and can leave on ${short(now)}. The other ${nice(q.qty - q.part.qty)} leave on ${short(rest)}.\n\nShall we send them in two deliveries?${bye}`; }
    else { h.next = 'Ask them for the last possible day'; h.draft = `${dear}All castors can leave on ${short(q.ready)}. By which day do you need them at the latest? We will check what is possible.${bye}`; } }
  else if (kind === 'price') { h.means = 'The price is too high for them'; h.next = 'The sales manager decides. The agent promises no new price'; c.approver = 'vikram'; h.draft = `${dear}Thank you for your answer. Which price do you have in mind, and how many castors do you need in a year? We will look at it and come back to you.${bye}`; }
  else if (kind === 'order') { const o = readOrder(text), net = Math.round((s.rate * (100 - q.disc))) / 100;
    if (o.code !== null) h.rows.push({ what: 'Castor', ours: q.code, theirs: o.code, ok: o.code === q.code });
    if (o.qty !== null) h.rows.push({ what: 'Quantity', ours: nice(q.qty), theirs: nice(o.qty), ok: o.qty === q.qty }); if (o.rate !== null) h.rows.push({ what: 'Rate for one', ours: `₹${net.toFixed(2)}`, theirs: `₹${o.rate.toFixed(2)}`, ok: Math.abs(o.rate - net) < 0.01 });
    // The difference in money, before GST, and the discount the order really asks for.
    if (o.rate !== null) { const ours = Math.round(net * q.qty * 100) / 100, theirs = Math.round(o.rate * (o.qty ?? q.qty) * 100) / 100; h.rows.push({ what: 'Order value before GST', ours: inr(ours), theirs: inr(theirs), ok: Math.abs(ours - theirs) < 0.01 });
      // The discount agreed with this customer (their rate contract) against the discount the order really takes.
      { const eff = Math.round((1 - o.rate / s.rate) * 10000) / 100; h.rows.push({ what: 'Agreed discount', ours: `${q.disc}%`, theirs: `${eff}%`, ok: Math.abs(eff - q.disc) < 0.01 }); }
      if (theirs < ours - 0.01) { const eff = Math.round((1 - o.rate / s.rate) * 10000) / 100, lim = person('neha').max, top = person('vikram'); h.warn = `The order is ${inr(Math.round((ours - theirs) * 100) / 100)} less than our quotation. That is a discount of ${eff}% on the list rate, and the limit is ${lim}%. ${person('neha').name} cannot accept it. Only ${top.name}, ${top.role}, can agree to a new price.`; } }
    // Payment terms of the order against the terms of the quotation.
    if (o.pay !== null) { const ours = Number(setup().payment.match(/\d+/)?.[0] ?? 0); h.rows.push({ what: 'Payment terms', ours: setup().payment, theirs: `${o.pay} days`, ok: o.pay === ours }); }
    const bad = h.rows.filter((r) => !r.ok); h.means = bad.length ? 'They order, but the order is not the same as our quotation' : h.rows.length ? 'The order matches our quotation' : 'They order';
    h.next = bad.length ? 'Clear this before the order goes to dispatch' : h.rows.length ? 'It matches the quotation. Confirm it and give it to dispatch' : 'The mail names no quantity or rate. Check the order paper, then confirm'; h.draft = bad.length ? `${dear}Thank you for your order. ${bad.length > 1 ? `${bad.length} points are` : 'One point is'} different from our quotation ${q.no}:\n\n${bad.map((r) => `${r.what}: your order says ${r.theirs}, our quotation says ${r.ours}.`).join('\n')}\n\nPlease correct it, so that we can start.${bye}` : `${dear}Thank you for your order against quotation ${q.no}. We have started. ${q.part ? `${nice(q.part.qty)} castors leave on ${short(addWork(d.day, setup().dispatch_days, []))}, the other ${nice(q.qty - q.part.qty)} on ${short([q.ready, addWork(d.day, setup().dispatch_days, [])].sort().at(-1)!)}.` : `The castors leave on ${short(q.ready)}.`}${bye}`; }
  else if (kind === 'postponed') { c.remind = addWork(calendarDays(d.day, waitDays(text)), 0, []); h.means = 'They need it later'; h.next = `Ask again on ${short(c.remind)}, not before`; h.draft = `${dear}Thank you for telling us. We will write again around ${short(c.remind)}. If it starts earlier, please send us a short message.${bye}`; }
  else if (kind === 'lost') { h.means = 'They do not need it any more'; h.next = 'Close it and send no reminder'; h.draft = `${dear}Thank you for telling us. If you like, tell us what decided it. It helps us next time.${bye}`; }
  else if (kind === 'stop') { h.means = 'They want no more messages'; h.next = 'Close it. The agent never writes to them again'; }
  else { h.means = 'The agent is not sure what this means'; h.next = 'Please read it yourself. Nothing goes out'; }
  c.heard = h; step(c, 'Follow-up agent', `Read the answer: ${h.means[0].toLowerCase()}${h.means.slice(1)}`, `“${text}”`); if (left) step(c, 'Follow-up agent', `Stopped the last ${left} reminder${left > 1 ? 's' : ''}`, 'The customer has answered.'); step(c, 'Follow-up agent', h.next, h.draft); save();
}
/** The answer goes out after a yes, or the quotation is opened again for a new price. */
export function answerCase(id: string, user: string, text: string, again: boolean) {
  const c = caseOf(id); inPhase(c, 'heard'); const p = may(c, user), h = c.heard!;
  if (again) { c.phase = 'quote'; c.approver = p.id; c.sentOn = ''; c.plan = []; c.heard = null; c.quote!.no = `${c.quote!.no.replace(/-R\d+$/, '')}-R${Number(c.quote!.no.match(/-R(\d+)$/)?.[1] ?? 0) + 1}`; step(c, p.name, `Opened a new version, ${c.quote!.no}`, `Because of the answer: “${h.text}”`); return save(); }
  const accept = h.kind === 'order' && h.rows.length > 0 && h.rows.every((r) => r.ok);
  if (accept) step(c, p.name, `Accepted the order against ${c.quote!.no}`, 'Quantity, rate and value match the quotation.');
  if (text.trim()) { step(c, p.name, text === h.draft ? 'Approved the answer' : 'Changed and approved the answer', text); step(c, 'Follow-up agent', `Answer sent to ${c.customer}`, 'Simulated. No email left this computer.'); } else step(c, p.name, 'Read it, no answer is sent');
  c.approver = ''; const bad = h.rows.some((r) => !r.ok);
  if (h.kind === 'order' && !bad) {
    // Before dispatch the agent looks into the store. What is short goes to production, after a yes.
    const q = c.quote!, s = skus().find((x) => x.code === q.code)!, have = Math.min(s.stock, q.qty), short_ = q.qty - have, first = addWork(theSales().day, setup().dispatch_days, []), rest = [q.ready, first].sort().at(-1)!, to = setup().production;
    if (!short_) { step(c, 'Follow-up agent', 'Checked the stock', `All ${nice(q.qty)} are in the store and are kept for ${c.customer}.`); c.phase = 'won'; step(c, 'Follow-up agent', 'Gave the order to dispatch', `${nice(q.qty)} × ${q.code}, leaves on ${short(first)}.`); records(c); }
    else {
      const draft = `Dear ${to.name.split(' ')[0]},\n\nWe have an order from ${c.customer} against quotation ${q.no}: ${nice(q.qty)} × ${q.code}.\n\nIn the store: ${nice(have)}. These are now kept for this order and leave on ${short(first)}.\nShort: ${nice(short_)}. Please make them, so that they can leave on ${short(rest)}.\n\nPlease confirm the date today.\n\nRegards,\n${p.name}`;
      c.stock = { have, short: short_, first, rest, to: `${to.name}, ${to.role}`, draft }; c.phase = 'stock'; c.approver = p.id;
      step(c, 'Follow-up agent', `Checked the stock: ${nice(short_)} castors are short`, `Ordered ${nice(q.qty)}. In the store ${nice(have)}, now kept for ${c.customer}. Short ${nice(short_)}.`);
      step(c, 'Follow-up agent', `Wrote to ${to.name}, ${to.role}. Waits for a yes`, draft);
    } }
  else if (h.kind === 'lost' || h.kind === 'stop') c.phase = 'closed'; else if (h.kind === 'postponed') c.phase = 'later';
  else { c.phase = 'sent'; const d = theSales(), days = setup().follow_up_days, who = c.person.split(' ')[0] || 'Sir or Madam'; c.plan = days.map((x, i) => ({ day: addWork(calendarDays(d.day, x), 0, []), text: `Dear ${who}, ${['did you see our last message?', 'can we help you with anything else for this quotation?', 'is this requirement still open?'][i]}`, sent: false })); step(c, 'Follow-up agent', 'Planned three new reminders', c.plan.map((x) => `${short(x.day)}: ${x.text}`).join('\n')); }
  save();
}
/** After the order the records are updated, only where something changed. In the demo no real ERP is connected. */
function records(c: SCase) {
  const q = c.quote!, k = c.stock, t = sums(c).total;
  step(c, 'Follow-up agent', 'Updated the records', [`ERP: sales order SO-${q.no.slice(2)} entered, ${nice(q.qty)} × ${q.code}, ${inr(t)} with GST`, k ? `Stock: ${nice(k.have)} kept for ${c.customer}` : `Stock: ${nice(q.qty)} kept for ${c.customer}`, ...(k ? [`Production: request for ${nice(k.short)}, by ${short(k.rest)}`] : []), `Quotation ${q.no}: marked as won`, 'Simulated. No real ERP is connected.'].join('\n'));
}
/** The message to production goes out after a yes. Then the order goes to dispatch. */
export function stockCase(id: string, user: string, text: string) {
  const c = caseOf(id); inPhase(c, 'stock'); const p = may(c, user), k = c.stock!, q = c.quote!;
  step(c, p.name, text === k.draft ? 'Approved the message to production' : 'Changed and approved the message to production', text); step(c, 'Follow-up agent', `Message sent to ${k.to}`, 'Simulated. No email left this computer.');
  c.phase = 'won'; c.approver = ''; step(c, 'Follow-up agent', 'Gave the order to dispatch', `${nice(k.have)} × ${q.code} leave on ${short(k.first)}. ${nice(k.short)} follow on ${short(k.rest)}, once production has made them.`); records(c); save();
}
/** A person has called after three reminders without an answer. */
export function closeCase(id: string, user: string) { const c = caseOf(id); inPhase(c, 'call'); const p = may(c, user); c.phase = 'closed'; c.approver = ''; step(c, p.name, 'Closed the quotation after a call'); save(); }

export function writeOld(id: string, user: string, text: string) {
  const d = theSales(), o = d.old.find((x) => x.id === id), p = person(user); if (!o || o.advice !== 'write' || o.done) throw new NotAllowed('Nothing goes out for this quotation.'); if (p.id === 'anil') throw new NotAllowed('The sales team decides this.');
  o.done = p.name; audit(p.name, 'Approved a message for an old quotation', `${o.customer}, ${o.id}`, text, `s${d.run}:${o.id}::${d.day} ${clock()}`); audit('Follow-up agent', `Message sent to ${o.customer}`, `${o.customer}, ${o.id}`, 'Simulated. No email left this computer.', `s${d.run}:${o.id}::${d.day} ${clock()}`); save();
}
