// The other side of the conversation. In the demo no message leaves this computer, so this file answers as the supplier or the colleague would.
// What each one has ready is in data/purchase/simulated_*.csv. The agent never reads those files: it only reads the reply text.
import { existsSync } from 'node:fs';
import { parseCsv, readText, safePath } from '../data.ts';
import { buyer } from './load.ts';
import type { Ask, Delivery, Lot, Supplier, World } from '../../shared/purchase.ts';
import { addWork, backWork, calendarDays } from './calendar.ts';
import { partOf } from './engine.ts';

const read = (name: string) => (existsSync(safePath(`purchase/${name}.csv`)) ? parseCsv(readText(`purchase/${name}.csv`)) : []);
export interface Truth { lots: Lot[]; payment: boolean; ignores: number; slip: number; reject: number; /** What a second supplier can make new in the normal lead time. */ makes: number; /** The answer waits until somebody lets it in. */ waits: boolean; reason: string; hinglish: string; hindi: string }
export function truthOf(supplier: string, po: string, part: string): Truth | null {
  const rows = read('simulated_suppliers').filter((r) => r.supplier === supplier && r.part === part), r = rows.find((x) => x.po === po) ?? rows.find((x) => !x.po);
  if (!r) return null;
  return { lots: r.lots.split(' ').filter(Boolean).map((x) => { const [q, d] = x.split('@'); return { qty: Number(q), date: d }; }), payment: r.payment === 'Yes', ignores: Number(r.ignores), slip: Number(r.slip), reject: Number(r.reject_pct), makes: Number(r.makes || 0), waits: r.waits === 'Yes', reason: r.reason, hinglish: r.reason_hinglish, hindi: r.reason_hindi };
}
export const colleague = (what: string, ref: string) => read('simulated_colleagues').find((r) => r.what === what && r.ref === ref);
export const events = () => read('day_events');

export const num = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: Math.abs(n) < 100 ? 1 : 0 });
export const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const HMONTH = ['जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const HUNIT: Record<string, string> = { pcs: 'पीस', m: 'मीटर', kg: 'किलो', sheet: 'शीट', litre: 'लीटर', set: 'सेट' };
const HNAME: Record<string, string> = { 'SUB-90': 'एम्बलम ब्लैंक, नब्बे एम एम', 'SUB-LT': 'लेटर सेट ब्लैंक', 'CAP-60': 'व्हील कैप ब्लैंक', 'FT-08': 'फोम टेप, ज़ीरो पॉइंट आठ एम एम', 'FT-12': 'फोम टेप', 'CLIP-7': 'मेटल क्लिप', 'ABS-121': 'ए बी एस रेज़िन' };
const HPERSON: Record<string, string> = { 'Senthil Kumar': 'सेंथिल', 'Prakash Jadhav': 'प्रकाश', 'Hitesh Shah': 'हितेश', 'Sachin More': 'सचिन', 'Rakesh Gupta': 'राकेश', 'Mahesh Jain': 'महेश', 'Vijay Shinde': 'विजय', 'Harpreet Singh': 'हरप्रीत', 'Ganesh Pawar': 'गणेश' };
const dayHi = (iso: string, today: string) => (iso <= today ? 'आज' : iso === calendarDays(today, 1) ? 'कल' : iso === calendarDays(today, 2) ? 'परसों' : `${Number(iso.slice(8))} ${HMONTH[Number(iso.slice(5, 7)) - 1]} को`);
const dayRo = (iso: string, today: string) => (iso <= today ? 'aaj' : iso === calendarDays(today, 1) ? 'kal' : iso === calendarDays(today, 2) ? 'parso' : `${short(iso)} ko`);
const dayEn = (iso: string, today: string) => (iso <= today ? 'today' : iso === calendarDays(today, 1) ? 'tomorrow' : `on ${short(iso)}`);
const firstName = (s: Supplier) => s.contact.split(' ')[0];
const US = 'NuxisAI, the AI assistant of the purchase team at ';

export interface Line { side: 'us' | 'them'; text: string; english: string }
export type How = 'whatsapp' | 'email' | 'phone';

/** What we ask a supplier. */
export function askText(w: World, s: Supplier, a: Ask, d: Delivery | undefined, how: How, stop: string, why: string): { text: string; english: string } {
  const p = partOf(w, a.ref ? (d?.part ?? a.ref.split('|')[0]) : ''), q = `${num(a.qty)} ${p.unit}`, us = buyer().name;
  if (a.what === 'replace') return { text: `Dear ${s.contact},\n\n${why}\nPlease send ${q} as a replacement and tell us the day they leave.\n\nPurchase team, ${us}`, english: '' };
  if (a.what === 'source') {
    const en = `Hello ${firstName(s)}, this is ${US}${us}. We need ${q} of ${p.name} (${p.code}) quickly. How much do you have ready, how much can you make new, and which day can each leave?`;
    if (s.language === 'Hindi' && how === 'phone') return { text: `नमस्ते ${HPERSON[s.contact] ?? firstName(s)} जी। मैं नक्सिस ए आई, ${us} की परचेज़ टीम का ए आई असिस्टेंट। हमें ${HNAME[p.code] ?? p.name}, ${num(a.qty)} ${HUNIT[p.unit] ?? p.unit} जल्दी चाहिए। कितना तैयार है, और किस दिन निकल सकता है?`, english: en };
    return s.language === 'Hindi' && how !== 'email' ? { text: `Namaste ${firstName(s)} ji, main NuxisAI hoon, ${us} ki purchase team ka AI assistant. Humein ${p.name} (${p.code}) ${q} jaldi chahiye. Kitna ready hai, kitna naya bana sakte hain, aur dono kis din nikal sakte hain?`, english: en } : { text: en, english: '' };
  }
  const due = short(d!.due), en = `Hello ${firstName(s)}, this is ${US}${us}. ${d!.po}, ${p.name}, ${q}, is due on ${due}. How much is ready, and which day does it leave?${stop ? ` We need it before ${stop}.` : ''}`;
  if (how === 'phone') {
    if (s.language !== 'Hindi') return { text: en, english: '' };
    return { text: `नमस्ते ${HPERSON[s.contact] ?? firstName(s)} जी। मैं नक्सिस ए आई, ${us} की परचेज़ टीम का ए आई असिस्टेंट। ऑर्डर ${d!.po}, ${HNAME[p.code] ?? p.name}, ${num(a.qty)} ${HUNIT[p.unit] ?? p.unit}। कितना माल तैयार है और किस दिन निकलेगा?`, english: en };
  }
  if (how === 'email' || s.language !== 'Hindi') return { text: en, english: '' };
  return { text: `Namaste ${firstName(s)} ji, main NuxisAI hoon, ${us} ki purchase team ka AI assistant. ${d!.po}, ${p.name}, ${q}, ${due} ko aana hai. Kitna ready hai aur kis din niklega?${stop ? ` Humein ${stop} se pehle chahiye.` : ''}`, english: en };
}

/** What the supplier really has. An order without a line in the sheet is simply on time. */
export function supplierHas(w: World, a: Ask, d: Delivery | undefined): { lots: Lot[]; truth: Truth | null } {
  const s = w.suppliers.find((x) => x.name === a.to)!, truth = truthOf(s.name, d?.po ?? '', d?.part ?? a.ref.split('|')[0]), today = w.day, c = w.closed_days;
  const later = (l: Lot[]) => { const out: Lot[] = []; for (const x of l.map((y) => ({ ...y, date: y.date < today ? today : y.date }))) { const same = out.find((o) => o.date === x.date); if (same) same.qty += x.qty; else out.push(x); } return out; };
  if (a.what === 'source') {
    const normal = addWork(today, Math.max(1, (w.sources.find((x) => x.supplier === s.name && x.part === a.ref.split('|')[0])?.lead_days ?? 5) - s.transit_days), c), lots = truth?.lots.length ? later(truth.lots) : [], last = lots.at(-1)?.date ?? '';
    return { truth, lots: !lots.length ? [{ qty: a.qty, date: normal }] : truth!.makes ? [...lots, { qty: truth!.makes, date: last < normal ? normal : addWork(last, 2, c) }] : lots };
  }
  if (a.what === 'replace') return { truth: null, lots: [{ qty: a.qty, date: addWork(today, 3, c) }] };
  const missed = d!.leaves && d!.leaves < today;
  // Somebody who has given a day says the same day again.
  if (d!.leaves && !missed && d!.confirmed && d!.leaves < '2099' && d!.told_on < today) return { truth: truth?.payment ? null : truth, lots: [{ qty: a.qty, date: d!.leaves }] };
  if (truth?.lots.length && !missed) { let left = a.qty; const lots = later(truth.lots).map((l) => { const qty = Math.min(l.qty, left); left -= qty; return { ...l, qty }; }).filter((l) => l.qty > 0); if (left > 0) lots.length ? (lots[lots.length - 1].qty += left) : lots.push({ qty: left, date: today }); return { truth, lots }; }
  const day = missed ? addWork(today, 1, c) : backWork(d!.due, s.transit_days, c);
  return { truth: missed && truth ? truth : truth?.lots.length ? truth : null, lots: [{ qty: a.qty, date: day < today ? today : day }] };
}

/** The reply in the supplier's own way of speaking. */
export function supplierSays(w: World, s: Supplier, unit: string, a: Ask, lots: Lot[], truth: Truth | null, how: How): { text: string; english: string } {
  const today = w.day, all = lots.length === 1 && lots[0].qty >= a.qty, hindi = s.language === 'Hindi' && how !== 'email';
  const pay = !!truth?.payment, why = truth?.reason ? `${truth.reason}. ` : '';
  const enLots = all ? `${num(a.qty)} ${unit} will leave ${dayEn(lots[0].date, today)}.` : lots.map((l, i) => (i && i === lots.length - 1 && a.what !== 'source' ? `The rest will leave ${dayEn(l.date, today)}.` : `${num(l.qty)} ${unit} ${i ? 'will leave' : 'are ready and can leave'} ${dayEn(l.date, today)}.`)).join(' ');
  const english = pay ? `The material is ready. But ${why[0].toLowerCase()}${why.slice(1)}We send it after the payment.` : `${why}${enLots}`;
  if (!hindi) return { text: `${how === 'email' ? `Dear team,\n\n${english}\n\nRegards,\n${s.contact}` : english}`, english: '' };
  if (how === 'phone') {
    const u = HUNIT[unit] ?? unit, r = truth?.hindi ? `${truth.hindi}। ` : '';
    return { english, text: pay ? `माल तैयार है, लेकिन ${r}पेमेंट के बाद ही भेजेंगे।` : r + (all ? `पूरा ${num(a.qty)} ${u} ${dayHi(lots[0].date, today)} निकल जाएगा।` : lots.map((l, i) => (i && i === lots.length - 1 && a.what !== 'source' ? `बाकी ${dayHi(l.date, today)} निकलेगा।` : `${num(l.qty)} ${u} ${i ? '' : 'तैयार है, '}${dayHi(l.date, today)} निकल सकता है।`)).join(' ')) };
  }
  const r = truth?.hinglish ? `${truth.hinglish}. ` : '';
  return { english, text: pay ? `Namaste ji. Material ready hai, lekin ${r}Payment ke baad hi bhej payenge.` : `Namaste ji. ${r}` + (all ? `Poora ${num(a.qty)} ${unit} ${dayRo(lots[0].date, today)} nikal jayega.` : lots.map((l, i) => (i && i === lots.length - 1 && a.what !== 'source' ? `Baaki ${dayRo(l.date, today)} niklega.` : `${num(l.qty)} ${unit} ${i ? '' : 'ready hai, '}${dayRo(l.date, today)} nikal sakta hai.`)).join(' ')) };
}

/** On the phone the agent reads the answer back, so that a wrong number is caught on the call. */
export function readBack(w: World, s: Supplier, unit: string, lots: Lot[]): { text: string; english: string } {
  const en = `Noted: ${lots.map((l) => `${num(l.qty)} ${unit} ${dayEn(l.date, w.day)}`).join(', ')}. Thank you.`;
  if (s.language !== 'Hindi') return { text: en, english: '' };
  return { text: lots.length ? `ठीक है, मैंने लिख लिया: ${lots.map((l) => `${num(l.qty)} ${HUNIT[unit] ?? unit} ${dayHi(l.date, w.day)}`).join(', ')}। धन्यवाद।` : 'ठीक है, मैं अपनी टीम से बात करके बताता हूँ। धन्यवाद।', english: lots.length ? en : 'All right, I will talk to my team and come back to you. Thank you.' };
}
