// The AI Sales Executive: reads an enquiry, asks for what is missing, finds the castor, makes the quotation and follows it up.
// Reading in Demo mode is done by the rules below. The sums and the choice of the castor are always normal code, never AI.
export type SRole = 'Enquiry agent' | 'Quotation agent' | 'Follow-up agent';
export const STEAM: { role: SRole; key: string; icon: string; goal: string; does: string[]; may: string[]; never: string[] }[] = [
  { role: 'Enquiry agent', key: 'enquiry', icon: 'mail', goal: 'No quotation starts with a detail missing.',
    does: ['Reads every enquiry and writes down what the customer said', 'Finds what is missing for a safe quotation', 'Writes the questions to the customer, in one email', 'Reads the answer and adds it to the first email'],
    may: ['Read enquiries', 'Write a draft with questions'], never: ['Guess a missing detail', 'Name a price'] },
  { role: 'Quotation agent', key: 'quotation', icon: 'bills', goal: 'The right castor, the right price, and only after your yes.',
    does: ['Works out the load on one castor', 'Checks every castor in the price list and says why it fits or not', 'Makes the quotation with discount, freight and GST', 'Sends unsafe or special cases to the engineer', 'Adds everything up again before it asks for your yes'],
    may: ['Read the price list and the stock', 'Send a quotation after your yes'], never: ['Change a rate', 'Give a discount above the limit', 'Quote when the use may not be safe'] },
  { role: 'Follow-up agent', key: 'followup', icon: 'phone', goal: 'No quotation is forgotten.',
    does: ['Sends the reminders you approved with the quotation', 'Reads the answer and stops the reminders', 'Prepares the next step: earlier delivery, price, order', 'Compares an order with the quotation', 'Finds old quotations that are worth a new message'],
    may: ['Send the reminders you approved'], never: ['Promise a price or a date', 'Write to a customer who said stop'] },
];

export const FIELDS = [['qty', 'Quantity'], ['mat', 'Wheel material'], ['load', 'Load on one trolley'], ['tare', 'Weight of the empty trolley'], ['wheels', 'Castors on one trolley'], ['dia', 'Wheel diameter'], ['type', 'Swivel or fixed'], ['fit', 'Fitting'], ['brake', 'Brake'], ['move', 'How it is moved'], ['floor', 'Floor'], ['temp', 'Temperature'], ['place', 'Delivery place']] as const;
export type Key = (typeof FIELDS)[number][0];
/** v is what was understood, said is the exact text it comes from. */
export interface Got { v: string | number; said: string }
export type Fields = Partial<Record<Key, Got>>;
export interface Sku { code: string; mat: string; dia: number; type: string; fit: string; brake: string; load: number; temp: number; rate: number; gst: number; hsn: string; stock: number; make: number }
export interface Fit { code: string; ok: boolean; why: string }
export interface Quote { no: string; code: string; qty: number; disc: number; freight: number; valid: number; ready: string; part: { qty: number; date: string } | null }
export interface Totals { gross: number; less: number; net: number; tax: number; gst: number; total: number; inter: boolean }
export interface SStep { who: string; text: string; detail: string; day: string; at: string }
export type Kind = 'late' | 'price' | 'order' | 'postponed' | 'lost' | 'stop' | 'other';
export interface Heard { kind: Kind; text: string; means: string; next: string; draft: string; rows: { what: string; ours: string; theirs: string; ok: boolean }[]; /** What a different order costs, in money. */ warn?: string }
export type Phase = 'new' | 'ask' | 'wait' | 'engineer' | 'quote' | 'sent' | 'heard' | 'stock' | 'later' | 'call' | 'won' | 'closed';
/** After an order: what the store has, and the message to production for the rest. */
export interface Stock { have: number; short: number; first: string; rest: string; to: string; draft: string }
export interface SCase {
  id: string; customer: string; person: string; subject: string; mail: string; at: string; day: string; own: boolean;
  phase: Phase; approver: string; first: Fields | null; draft: string; asked: string; ready: string; reply: string; fields: Fields | null;
  need: number; fits: Fit[]; risks: string[]; engineer: { by: string; note: string; code: string } | null;
  quote: Quote | null; discount: { pct: number; note: string }; approved: string; sentOn: string; plan: { day: string; text: string; sent: boolean }[]; heard: Heard | null; remind: string;
  steps: SStep[]; reader: string; stock?: Stock | null;
}
export interface OpenQ { id: string; customer: string; person: string; item: string; value: number; sent: string; done: number; next: string; last: string }
export interface OldQ { id: string; customer: string; person: string; item: string; value: number; sent: string; last: string; lastOn: string; advice: 'write' | 'wait' | 'leave'; why: string; draft: string; done: string }
export interface SPerson { id: string; name: string; role: string; max: number }
export interface SState { company: { name: string; note: string; state: string; pay?: string }; people: SPerson[]; day: string; cases: SCase[]; open: OpenQ[]; old: OldQ[]; skus: Sku[]; freight: Record<string, number>; busy: string; run: number }

const CITY: Record<string, string> = Object.fromEntries(Object.entries({
  'Uttar Pradesh': 'noida,greater noida,ghaziabad,lucknow,kanpur,agra,meerut,uttar pradesh', Delhi: 'new delhi,delhi', Haryana: 'gurugram,gurgaon,faridabad,manesar,sonipat,panipat,bahadurgarh,haryana', Rajasthan: 'jaipur,bhiwadi,neemrana,udaipur,jodhpur,rajasthan', Punjab: 'ludhiana,jalandhar,mohali,punjab', Uttarakhand: 'haridwar,rudrapur,dehradun,pantnagar,uttarakhand',
  'Madhya Pradesh': 'indore,bhopal,pithampur,madhya pradesh', Gujarat: 'ahmedabad,vadodara,surat,rajkot,sanand,gujarat', Maharashtra: 'mumbai,pune,nashik,aurangabad,nagpur,thane,chakan,maharashtra', Karnataka: 'bengaluru,bangalore,mysuru,hosur road,karnataka', Telangana: 'hyderabad,telangana', 'Tamil Nadu': 'chennai,coimbatore,hosur,tamil nadu', 'West Bengal': 'kolkata,howrah,west bengal',
}).flatMap(([s, l]) => l.split(',').map((c) => [c, s])));
export const stateOfPlace = (place: string) => { const t = place.toLowerCase(), c = Object.keys(CITY).sort((a, b) => b.length - a.length).find((x) => new RegExp(`\\b${x}\\b`).test(t)); return c ? CITY[c] : ''; };
const NUM: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8 };
const int = (s: string) => NUM[s.toLowerCase()] ?? Number(s.replace(/,/g, ''));

/** Reads one email with fixed rules. What is not clearly said stays missing. */
export function readMail(text: string): Fields {
  const f: Fields = {}, put = (k: Key, v: string | number, said: string) => { if (!f[k] && said.trim() && v !== '' && !(typeof v === 'number' && !(v > 0) && k !== 'temp')) f[k] = { v, said: said.trim() }; };
  const m = (r: RegExp) => text.match(r);
  const w = m(/\b(\d{1,2}|two|three|four|five|six|eight)\s*(?:nos?\.?\s*)?(?:castors?|casters?|wheels?)\s*(?:are\s*)?(?:on|per|in|for|under|to)\s*(?:each|every|one|a|1)?\s*(?:trolley|trolly|cart)\b/i) ?? m(/\b(?:each|every|per|one)\s+(?:trolley|trolly|cart)\s+(?:has|needs|with|uses|:)?\s*(\d{1,2}|two|three|four|five|six|eight)\s*(?:castors?|casters?|wheels?)/i);
  if (w) put('wheels', int(w[1]), w[0]);
  const rest = w ? text.replace(w[0], ' '.repeat(w[0].length)) : text;
  const q = rest.match(/\b(\d[\d,]*)\s*(?:nos?\b\.?|numbers\b|pcs\b|pieces\b|units\b)/i) ?? rest.match(/\b(\d[\d,]*)\s+(?!mm|kg|inch|deg|days?|weeks?|tons?)(?:[a-z][a-z-]*\s+){0,5}?(?:castors?|casters?|wheels?)\b/i) ?? rest.match(/\b(?:qty|quantity)\s*[:=-]?\s*(\d[\d,]*)/i);
  if (q) put('qty', int(q[1]), q[0]);
  const mat = m(/\b(PU|polyurethane|nylon|polyamide|rubber|cast iron|CI)\b(?=[\s,.-]|$)/i); if (mat) put('mat', /^(pu|poly?ur)/i.test(mat[0]) ? 'PU' : /nyl|polyam/i.test(mat[0]) ? 'Nylon' : /rub/i.test(mat[0]) ? 'Rubber' : 'Cast iron', mat[0]);
  for (const part of text.split(/[.\n;](?!\d)|,(?!\d)|\band\b/)) for (const k of part.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(kgs?|kilos?|tons?|tonnes?)\b/gi)) {
    const n = Number(k[1].replace(/,/g, '')) * (/^t/i.test(k[2]) ? 1000 : 1);
    if (/\b(empty|tare|own weight|without (?:load|material)|khali|trolley (?:weight|weighs))\b/i.test(part)) put('tare', n, part.trim()); else if (!/\b(per|each|one) (castor|caster|wheel)/i.test(part)) put('load', n, k[0]);
  }
  const mm = m(/\b(\d{2,3})\s*mm\b/i), inch = m(/\b(\d)\s*(?:inch(?:es)?|")/i); if (mm) put('dia', Number(mm[1]), mm[0]); else if (inch) put('dia', Number(inch[1]) * 25, inch[0]);
  const sw = m(/\b(swivel|rotating|revolving)\b/i), fx = m(/\b(fixed|rigid)\b/i); if (sw && fx) put('type', 'mixed', `${sw[0]}`); else if (sw) put('type', 'swivel', sw[0]); else if (fx) put('type', 'fixed', fx[0]);
  const fit = m(/\b(?:top )?plate(?: fitting| mounting| type)?\b/i) ?? m(/\b(?:threaded )?(?:stem|bolt hole|spindle)(?: fitting| mounting)?\b/i); if (fit) put('fit', /plate/i.test(fit[0]) ? 'plate' : 'stem', fit[0]);
  const nb = m(/\b(?:no|without|w\/o)\s+(?:any\s+)?brakes?\b|\bbrakes?\s+(?:is |are )?not\s+(?:needed|required)\b/i), br = m(/\b(?:with\s+)?(?:total\s+)?brakes?\b/i); if (nb) put('brake', 'no', nb[0]); else if (br) put('brake', 'yes', br[0]);
  const tow = m(/\b(?:pulled by|towed(?: by)?|towing|tugged)\s*(?:an?\s+)?(?:electric\s+)?[a-z]*|\b(?:electric\s+)?(?:tug|tow truck|tractor|forklift|AGV)\b/i), hand = m(/\b(?:pushed|moved|pulled)?\s*(?:by hand|manually|manual)\b/i);
  if (hand && /by hand|manual/i.test(tow?.[0] ?? '')) put('move', 'by hand', tow![0]); else if (tow && !/\bpulled by hand/i.test(tow[0])) put('move', 'by a vehicle', tow[0]); else if (hand) put('move', 'by hand', hand[0]);
  const bad = m(/\b(?:rough|uneven|broken|gravel|outdoor|outside|open yard)(?: (?:floor|road|ground|yard))?\b/i), good = m(/\b(?:smooth|flat|epoxy|tiled|concrete|indoor)(?: (?:concrete|epoxy|tiled|indoor))?(?: (?:floor|flooring))?\b/i); if (bad) put('floor', 'rough or outdoor', bad[0]); else if (good) put('floor', 'smooth', good[0]);
  const deg = m(/(-?\d{1,3})\s*(?:°\s*C?|degrees?(?:\s*C(?:elsius)?)?|deg\.?\s*C?)(?![a-z])/i), room = m(/\b(?:normal|room|ambient)(?: room)? temp(?:erature)?\b/i); if (deg) put('temp', Number(deg[1]), deg[0]); else if (room) put('temp', 30, room[0]);
  for (const part of text.split(/[\n.;]/)) if (/\b(deliver\w*|dispatch\w*|ship\w*|supply (?:at|to)|send (?:it |them )?to|destination)\b/i.test(part) && stateOfPlace(part)) { const c = Object.keys(CITY).sort((a, b) => b.length - a.length).map((x) => part.match(new RegExp(`\\b${x}\\b`, 'i'))).find(Boolean)!; put('place', c[0].replace(/\b\w/g, (x) => x.toUpperCase()), c[0]); break; }
  return f;
}
export const showField = (k: Key, v: string | number) => ({ qty: `${Number(v).toLocaleString('en-IN')} castors`, load: `${v} kg`, tare: `${v} kg`, dia: `${v} mm`, temp: v === 30 ? 'Normal room' : `${v} °C`, brake: v === 'yes' ? 'With brake' : 'No brake', wheels: `${v}`, place: `${v}, ${stateOfPlace(String(v))}`, type: v === 'mixed' ? 'Both kinds' : String(v).replace(/^./, (x) => x.toUpperCase()), fit: String(v).replace(/^./, (x) => x.toUpperCase()), move: String(v).replace(/^./, (x) => x.toUpperCase()), floor: String(v).replace(/^./, (x) => x.toUpperCase()) } as Partial<Record<Key, string>>)[k] ?? String(v);
export const missing = (f: Fields) => FIELDS.filter(([k]) => !f[k]).map(([k]) => k);

/** The questions to the customer. Things that belong together are one question. */
export function questions(f: Fields): string[] {
  const m = new Set(missing(f)), out: string[] = [], add = (keys: Key[], text: string) => { if (keys.some((k) => m.has(k))) out.push(text); };
  add(['qty'], 'How many castors do you need?'); add(['mat'], 'Which wheel material do you want: PU, nylon, rubber or cast iron?'); add(['load'], 'How much load does one trolley carry?');
  if (m.has('tare') && m.has('wheels')) add(['tare'], 'What does the empty trolley weigh, and how many castors are on one trolley?'); else { add(['tare'], 'What does the empty trolley weigh?'); add(['wheels'], 'How many castors are on one trolley?'); }
  add(['dia'], 'Which wheel diameter do you need?');
  if (m.has('type') && m.has('fit')) add(['type'], 'Swivel or fixed castors, and plate or stem fitting?'); else { add(['type'], 'Swivel or fixed castors?'); add(['fit'], 'Plate or stem fitting?'); }
  add(['brake'], 'Do you need brakes?'); add(['move'], 'Is the trolley pushed by hand or pulled by a vehicle?');
  if (m.has('floor') && m.has('temp')) add(['floor'], 'What is the floor like, and how hot is it there?'); else { add(['floor'], 'What is the floor like?'); add(['temp'], 'How hot is it where the trolley is used?'); }
  add(['place'], 'Where should we deliver?');
  return out;
}

/** The load one castor has to carry. One castor is left out, because on an uneven floor one wheel may not touch the ground. */
export const loadOn = (f: Fields) => (f.load && f.tare && f.wheels ? Math.ceil((Number(f.load.v) + Number(f.tare.v)) / Math.max(1, Number(f.wheels.v) - 1)) : 0);
export function fitOf(s: Sku, f: Fields, need: number): Fit {
  const no: string[] = [], v = (k: Key) => f[k]?.v;
  if (s.mat !== v('mat')) no.push(`${s.mat}, not ${v('mat')}`); if (s.dia !== v('dia')) no.push(`${s.dia} mm wheel`); if (s.type !== v('type')) no.push(s.type); if (s.fit !== v('fit')) no.push(`${s.fit} fitting`);
  if (s.brake !== v('brake')) no.push(s.brake === 'yes' ? 'has a brake' : 'no brake'); if (s.load < need) no.push(`carries only ${s.load} kg`); if (Number(v('temp')) > s.temp) no.push(`only up to ${s.temp} °C`);
  return { code: s.code, ok: !no.length, why: no.join(', ') };
}
/** Reasons why a person with technical knowledge has to look at it first. */
export function risksOf(f: Fields, fits: Fit[], skus: Sku[]): string[] {
  const out: string[] = [], t = Number(f.temp?.v ?? 30), top = Math.max(0, ...skus.filter((s) => s.mat === f.mat?.v).map((s) => s.temp));
  if (f.move?.v === 'by a vehicle') out.push('A vehicle pulls the trolley. The load ratings in the price list are for pushing by hand. Speed and shocks need another check.');
  if (t > top) out.push(`It is ${t} °C there. ${f.mat?.v} wheels in the price list are made for up to ${top} °C.`);
  if (t < 0) out.push(`It is ${t} °C there. The price list says nothing about frost.`);
  if (f.floor?.v === 'rough or outdoor') out.push('The floor is rough or outdoor. The ratings are for a smooth floor.');
  if (f.type?.v === 'mixed') out.push('The customer wants swivel and fixed castors together. They have to be quoted as two lines.');
  if (!out.length && !fits.some((x) => x.ok)) out.push('No castor in the price list fits everything the customer wrote.');
  return out;
}
const r2 = (n: number) => Math.round(n * 100) / 100;
export function totals(q: Pick<Quote, 'qty' | 'disc' | 'freight'>, s: Pick<Sku, 'rate' | 'gst'>, inter: boolean): Totals {
  const gross = r2(q.qty * s.rate), less = r2((gross * q.disc) / 100), net = r2(gross - less), tax = r2(net + q.freight), gst = r2((tax * s.gst) / 100);
  return { gross, less, net, tax, gst, total: r2(tax + gst), inter };
}

const WORD: [Kind, RegExp][] = [
  ['stop', /\b(do not|don'?t|dont|stop|mat) (write|contact|call|mail|email|send)/i],
  ['lost', /\b(bought|ordered|purchased|taken) (it |them )?(from|elsewhere)|\banother supplier\b.*\b(order|bought)|\bno longer (need|required)|\bnot (needed|required) any ?more|\bcancel/i],
  ['order', /\b(purchase order|PO\b|please (go ahead|proceed|supply)|order (is )?(confirmed|attached)|we confirm|confirm the order)/i],
  ['postponed', /\b(postpone\w*|on hold|hold for|next (month|quarter|year)|after \w+ (weeks?|months?)|later this|moved by|shifted|baad me)/i],
  ['late', /\b(too late|earlier|urgent\w*|faster|sooner|jaldi|delivery (time )?is (too )?(late|long)|need (it|them) (by|within|before))/i],
  ['price', /\b(price|rate|cost|discount|expensive|costly|high|mehnga|best price|reduce|kam karo)\b/i],
];
/** What a customer means with the answer to a quotation. */
export const kindOf = (text: string): Kind => WORD.find(([, r]) => r.test(text))?.[0] ?? 'other';
/** Months or weeks a customer wants to wait, in days. */
export function waitDays(text: string): number { const m = text.match(/\b(\d+|one|two|three|four|six)\s*(weeks?|months?)\b/i); const n = m ? ({ one: 1, ...NUM } as Record<string, number>)[m[1].toLowerCase()] ?? Number(m[1]) : 0; return m ? n * (/^w/i.test(m[2]) ? 7 : 30) : /next quarter/i.test(text) ? 90 : 30; }
/** Quantity, rate, castor code and payment days in an order text. */
export function readOrder(text: string) { const q = text.match(/\b(\d[\d,]*)\s*(?:nos?\b|pcs|pieces|castors?)/i), r = text.match(/(?:₹|rs\.?|inr|@)\s*(\d[\d,]*(?:\.\d+)?)/i), k = text.match(/\b[A-Z]{2,}-\d+(?:-[A-Z0-9]+)+\b/i), d = text.match(/\b(?:payment|credit)\D{0,20}?(\d{1,3})\s*days?\b/i);
  return { qty: q ? int(q[1]) : null, rate: r ? Number(r[1].replace(/,/g, '')) : null, code: k ? k[0].toUpperCase() : null, pay: d ? Number(d[1]) : null }; }

/** “Tell the agent” on a quotation: which numbers a sentence changes. */
export function readTell(text: string): { set: Partial<Pick<Quote, 'qty' | 'disc' | 'freight' | 'valid'>>; understood: string[]; missed: string[] } {
  const set: Partial<Pick<Quote, 'qty' | 'disc' | 'freight' | 'valid'>> = {}, understood: string[] = [], missed: string[] = [];
  for (const raw of text.split(/[;\n]|\.(?!\d)|,(?!\d)|\b(?:and|aur|but)\b/)) {
    const t = raw.trim().toLowerCase(); if (t.length < 3) continue; let m: RegExpMatchArray | null;
    if ((m = t.match(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/)) && Number(m[1]) <= 100) { set.disc = Number(m[1]); understood.push(`Discount ${m[1]}%`); }
    else if (/\bno discount|discount (hatao|mat|nahi)/.test(t)) { set.disc = 0; understood.push('No discount'); }
    else if (/\b(free|no) (freight|delivery|transport)|freight (free|mat|nahi)/.test(t)) { set.freight = 0; understood.push('Freight ₹0'); }
    else if (/freight|transport/.test(t) && (m = t.match(/(\d[\d,]*)/))) { set.freight = int(m[1]); understood.push(`Freight ₹${set.freight.toLocaleString('en-IN')}`); }
    else if (/valid/.test(t) && (m = t.match(/(\d{1,2})\s*days?/)) && Number(m[1])) { set.valid = Number(m[1]); understood.push(`Valid for ${m[1]} days`); }
    else if ((/\b(qty|quantity|castors?|pcs|pieces|nos)\b/.test(t)) && (m = t.match(/(\d[\d,]*)/)) && int(m[1])) { set.qty = int(m[1]); understood.push(`${set.qty.toLocaleString('en-IN')} castors`); }
    else missed.push(raw.trim());
  }
  return { set, understood, missed };
}

export const SACTS = ['mail', 'miss', 'ask', 'reply', 'match', 'engineer', 'quote', 'follow'] as const;
export type SAct = (typeof SACTS)[number];
/** Which parts of the job this case has had so far. */
export function reached(c: SCase): SAct[] {
  const out: SAct[] = ['mail'];
  if (c.first) out.push('miss');
  if (c.asked || c.phase === 'ask') out.push('ask');
  if (c.asked) out.push('reply');
  if (c.fits.length) out.push('match');
  if (c.risks.length) out.push('engineer');
  if (c.quote) out.push('quote');
  if (c.sentOn) out.push('follow');
  return out;
}
