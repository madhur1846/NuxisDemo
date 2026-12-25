// What a person tells the agent in their own words: English, Hindi in English letters, or Hindi. No AI is needed for the usual sentences.
// It never guesses. What it does not understand is shown to the person, and nothing happens before a yes.
import type { Chosen, Intent, Option, Work, World } from '../../shared/purchase.ts';
import { partOf } from './engine.ts';
import { plain, readReply, scan } from './replies.ts';
import { num, short } from './people.ts';

/** Does a step fit "what a person named"? An option, "supplier X", "special X" (our own vehicle to X) or "kind swap". */
export const is = (o: Option | Chosen, what: string) => what === o.id || what === `kind ${o.kind}` || (!!o.supplier && (what === `supplier ${o.supplier}` || (o.kind === 'special' && what === `special ${o.supplier}`)));

const MORE: [string, string][] = [['मत', 'mat'], ['बिना', 'bina'], ['सिर्फ़|सिर्फ|केवल', 'sirf'], ['लो|लीजिए|लेना|ले', 'lo'], ['खरीदो|ख़रीदो|खरीदना|खरीद', 'kharido'], ['मंगवाओ|मँगवाओ|मंगाओ|मंगवा', 'mangwao'], ['गाड़ी|गाडी|ट्रक', 'gaadi'], ['प्लान|प्लैन', 'plan'], ['प्रोडक्शन', 'production'], ['बदलो|बदलना|बदल', 'badlo'], ['पूछो|पूछ|पूछिए', 'poocho'], ['कॉल|फोन|फ़ोन', 'call'], ['बोला|बताया|कहा|बोल', 'bola'], ['स्टॉक', 'stock'], ['क्वालिटी', 'quality'], ['प्लांट', 'plant'], ['पुणे', 'pune'], ['ज़्यादा|ज्यादा', 'zyada'], ['खर्च|खर्चा|ख़र्च', 'kharch'], ['रुपये|रुपए|रुपया', 'rupees'], ['लाख', 'lakh'], ['और', 'aur'], ['लेकिन', 'lekin'], ['से', 'se'], ['को', 'ko'], ['करो|करना|कर', 'karo'], ['हटाओ|हटा', 'hatao'], ['सीएफओ|सी एफ ओ', 'cfo'], ['मीरा', 'meera'], ['ऑर्डर', 'order'], ['कम', 'kam'], ['खराब|ख़राब', 'kharab'], ['मीटर', 'm'], ['किलो', 'kg'], ['पीस', 'pcs'], ['रुको|रोको', 'ruko'], ['बनाओ|बनाना', 'banao'], ['सप्लायर', 'supplier']];
const DEVA = MORE.map(([a, b]) => [new RegExp(`(?<![\\u0900-\\u0963])(?:${a})(?![\\u0900-\\u0963])`, 'g'), b] as const);
/** The sound of a name: टेपवेल and Tapewell are both "tpvl". */
const SOUND: Record<string, string> = Object.fromEntries('कk खk गg घg चk छk जj झj टt ठt डd ढd तt थt दd धd नn णn पp फf बb भb मm यy रr लl वv शs षs सs ड़d ढ़d ज़j फ़f'.split(' ').map((x) => [x.slice(0, -1), x.slice(-1)]));
const squeeze = (s: string) => s.replace(/(.)\1+/g, '$1');
const sound = (w: string) => (/[\u0900-\u097F]/.test(w) ? squeeze([...w].map((c, i) => (c === 'ह' ? (i ? '' : 'h') : SOUND[c] ?? '')).join('')) : squeeze(w.toLowerCase().replace(/ph/g, 'f').replace(/w/g, 'v').replace(/[cq]/g, 'k').replace(/z/g, 'j').replace(/x/g, 'ks').replace(/(?!^)h/g, '').replace(/[aeiou]|[^a-z]/g, '')));

/** The text in small Latin letters, with supplier and contact names as they are written in the data. */
function normal(text: string, w: World): string {
  const names = [...w.suppliers.flatMap((s) => [s.name.split(' ')[0], s.contact.split(' ')[0]])].filter((n) => sound(n).length >= 3);
  return ` ${plain(DEVA.reduce((t, [a, b]) => t.replace(a, b), text.replace(/[\u0900-\u0963]+/g, (word) => { const hit = names.find((n) => sound(n) === sound(word)); return hit ? hit.toLowerCase() : word; })))} `.replace(/\s+/g, ' ');
}

const COMMON = ['pune', 'om', 'prime', 'sai', 'metal'];
/** The suppliers a text names, by firm or by contact person. */
function suppliersIn(t: string, w: World): string[] {
  return w.suppliers.filter((s) => { const [a, b = ''] = s.name.toLowerCase().split(' '), c = s.contact.toLowerCase().split(' ')[0]; return new RegExp(COMMON.includes(a) ? `\\b${a} ${b.slice(0, 5)}|\\b${c}\\b` : `\\b${a}|\\b${c}\\b`).test(t); }).sort((x, y) => t.indexOf(x.name.toLowerCase().split(' ')[0]) - t.indexOf(y.name.toLowerCase().split(' ')[0])).map((s) => s.name);
}

const NO = /\b(dont|do not|does not|not|no|nothing|none|never|without|skip|remove|avoid|cancel|leave out|drop|mat|nahi|nahin|na|bina|hatao|hata|chhodo|chodo)\b/;
const SAID = /\b(said|says|told|confirmed|promised|replied|bola|bole|boli|bol raha|bol rahe|bataya|kaha|keh raha|keh rahe)\b/;
/** “Deepa can give 2,500 m on 30 December” is news from a supplier too, when it names a day. */
const PROMISE = /\b(can|will|could) (give|supply|send|deliver|leave|dispatch)\b|\bde (sakt|deg|raha|rahe|rahi)\w*|\bbhej (deg|sakt|rah|raha|rahe)\w*|\bnikal\b/;
const ASK = /\b(ask|asking|call|phone|ring|remind|follow up|check with|talk to|whatsapp|poocho|pucho|puchho|poochho|puch|pooch|baat karo|baat kar)\b/;
export interface Read { intents: Intent[]; understood: string[]; missed: string[]; question: string }

/** One wish in plain words, for the person to check. For what a model or the buttons have set. */
export function wordsOf(i: Intent, unit: string): string {
  if (i.do === 'late') return `The customer can wait up to ${i.days} working day${i.days > 1 ? 's' : ''}.`;
  if (i.do === 'budget') return i.amount ? `It may cost at most ₹${num(i.amount)} extra.` : 'It may cost nothing extra.';
  if (i.do === 'qty') return `${i.upto ? 'At most' : 'Buy'} ${num(i.qty)} ${unit} from ${i.supplier}.`;
  if (i.do === 'ask') return `${i.phone ? 'Call' : 'Ask'} ${i.to}${i.qty ? ` for ${num(i.qty)} ${unit}` : ''} first. The plan waits for the answer.`;
  if (i.do === 'said') return i.answer.no ? `${i.supplier} cannot supply it.` : `${i.supplier} told you: ${i.answer.lots.map((l) => `${num(l.qty)} ${unit} leave on ${short(l.date)}`).join(', ')}.`;
  if (i.do === 'stock') return `There are really ${num(i.to)} ${unit} in the store.`;
  if (i.do === 'cfo') return 'The CFO should decide on this.';
  if (i.do === 'line') return '';
  const [kind, ...rest] = i.what.split(' '), who = rest.join(' '), no = i.do === 'no';
  if (kind === 'supplier') return no ? `Take nothing extra from ${who}.` : `Buy from ${who}.`;
  if (kind === 'special') return no ? `No own vehicle to ${who}.` : `Collect it from ${who} with our own vehicle.`;
  return ({ other_source: ['No new order from anybody.', 'Buy it from another supplier.'], special: ['No own vehicle.', 'Collect it with our own vehicle.'], swap: ['The production days stay as they are.', 'Change the order of the production days.'], transfer: ['Nothing is taken from the other plant.', 'Bring stock from the other plant.'], check_lot: ['The lot in quality is left alone.', 'Use the lot that waits in quality.'] } as Record<string, [string, string]>)[who]?.[no ? 0 : 1] ?? '';
}

export function readWish(note: string, d: World, w: Work, step = ''): Read {
  const out: Read = { intents: [], understood: [], missed: [], question: '' }, unit = w.part ? partOf(d, w.part).unit : '';
  const add = (i: Intent, text: string) => { out.intents.push(i); if (!out.understood.includes(text)) out.understood.push(text); };
  const way = w.ways[w.pick], here = way?.chosen.find((c) => c.id === step) ?? w.options.find((o) => o.id === step), whole = normal(note, d);
  const wrong = scan(whole, { today: d.day, closed: d.closed_days }).tokens.find((x) => x.bad)?.bad; if (wrong) { out.question = `${wrong} is not a day in the calendar. Which day do you mean?`; return out; }
  if (w.kind === 'orders') return readLines(note, d, w, step, out);
  const team = (t: string) => (/\b(quality|qc|lakshmi)\b/.test(t) ? 'Quality' : /\b(stores?|godown)\b/.test(t) ? 'Stores' : /\bplanning|deepak\b/.test(t) ? 'Planning' : /\b(accounts|rohan)\b/.test(t) ? 'Accounts' : '');

  if (/\b(negotiat\w*|discount|bargain|cheaper|better (price|rate)|(rate|price|bhaav|bhav) (kam|reduce|lower|badlo))\b/.test(whole)) { out.question = 'I cannot negotiate a price yet. You can give me a limit for the extra cost, another amount, or another supplier.'; return out; }
  if (/\b(hold|wait|ruko|ruk jao|baad me|baad mein|later)\b/.test(whole)) { out.question = `Nothing happens before you approve, so you can wait. But the days count: ${w.before && w.before.stop >= 0 ? `${partOf(d, w.part).name} runs out on ${short(w.before.days[w.before.stop])}, and tomorrow some ways are too late.` : 'tomorrow some ways are too late.'}`; return out; }
  // The bill a supplier waits for. The agent does not pay, but it can plan with the day.
  const bill = w.asks.find((a) => a.what === 'payment'), pay = /\b(payment|pay|paid|paise|paisa|bill)\b/.test(whole) && !NO.test(whole) && !ASK.test(whole) ? scan(whole, { today: d.day, closed: d.closed_days }).tokens.find((x) => x.date)?.date : undefined;
  if (bill && pay) { add({ do: 'said', supplier: 'Accounts', ref: '', answer: { lots: [{ qty: 0, date: pay }], no: false, payment: false, unclear: '', reason: '', day: d.day } }, `The old bill of ${bill.ref} is paid on ${short(pay)}, so the material can leave a working day later. I do not pay it myself, Accounts has to do it.`); return out; }

  // Something the person heard. The whole text belongs together: "3,000 tomorrow, the rest on 2 January".
  const heardFrom = suppliersIn(whole, d)[0] ?? here?.supplier ?? '';
  if (heardFrom && (SAID.test(whole) || (PROMISE.test(whole) && !ASK.test(whole) && !NO.test(whole) && scan(whole, { today: d.day, closed: d.closed_days }).tokens.some((x) => x.date)))) {
    const group = openGroup(d, w, heardFrom, whole), rest = whole.replace(SAID, ' ').replace(PROMISE, ' ').replace(/\b(mujhe|mujhse|humein|me|us|that|ki|on the phone|phone pe|phone par|call pe)\b/g, ' ');
    const a = readReply(rest, { today: d.day, ordered: group?.qty ?? 1e9, closed: d.closed_days, loose: true });
    if (!a.lots.length && !a.no) { out.question = `What exactly did ${heardFrom} say? Please write how much and which day it leaves, for example “3,000 ${unit} tomorrow, the rest on 2 January”.`; return out; }
    if (a.lots.some((l) => l.qty >= 1e9)) { out.question = `How much did ${heardFrom} promise?`; return out; }
    add({ do: 'said', supplier: heardFrom, ref: group?.id ?? '', answer: a }, a.no ? `${heardFrom} cannot supply it.` : `${heardFrom} told you: ${a.lots.map((l) => `${num(l.qty)} ${unit} leave on ${short(l.date)}`).join(', ')}.${a.unclear ? ` ${a.unclear}` : ''}`);
    return out;
  }

  if (SAID.test(whole) && !ASK.test(whole)) { out.question = 'Who said it? Please name the supplier, how much, and which day it leaves.'; return out; }

  // Everything else is read part by part.
  const parts = whole.replace(/\b(le lo|lo|kharido|mangwao|karo|kar do|badlo|bhejo|banao|hatao|chahiye|lena)\b(?=\s+\S)/g, '$1;').split(/[;!?\n]|\.(?!\d)|,(?!\d)|\b(?:and then|and|but|instead|aur|phir|lekin|magar|then|bas)\b/).map((x) => ` ${x.trim()} `).filter((x) => x.trim().length > 1);
  let last = here?.kind === 'other_source' || here?.kind === 'special' ? here.supplier : '';
  for (const raw of parts) {
    const money = [...raw.matchAll(/(?:₹|\brs\.?|\brupees?|\binr)\s*(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lac|k|hazaar|hazar)?|(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lac)?\s*(?:rupees|rupaye|rs\b|rupaya)/g)].map((m) => Number((m[1] ?? m[3]).replace(/,/g, '')) * (/^la/.test(m[2] ?? m[4] ?? '') ? 1e5 : /^[kh]/.test(m[2] ?? '') ? 1e3 : 1))[0]
      // “Not more than 10,000 extra”: a limit in front and “extra” behind can only mean money.
      ?? [raw.match(/\b(?:max|maximum|at most|not more than|no more than|up ?to|within|under|below)\s+(\d[\d,]*)\s*(?:extra|kharch|cost)\b/)].flatMap((m) => (m ? [Number(m[1].replace(/,/g, ''))] : []))[0];
    const t = raw.replace(/\b\d+(\.\d+)?\s*(mm|micron|pockets?)\b/g, ' ').replace(/\bpo-?\s?\d+\b/g, ' '), no = NO.test(t), k = scan(t.replace(/\bplant \d\b/g, ' '), { today: d.day, closed: d.closed_days }), amount = k.tokens.find((x) => x.qty !== undefined)?.qty, share = k.tokens.find((x) => x.share !== undefined && x.share < 1)?.share;
    const named = suppliersIn(t, d), who = named[0] ?? '', before = out.intents.length;
    if (/\bcfo\b|\bmeera\b/.test(t)) add({ do: 'cfo' }, 'Meera Iyer, CFO, should decide on this.');
    else if (ASK.test(t) && (who || team(t) || (last && !no))) {
      const to = who || team(t) || last;
      add({ do: 'ask', to, qty: amount ?? 0, phone: /\b(call|phone|ring)\b/.test(t) }, `${/\b(call|phone|ring)\b/.test(t) ? 'Call' : 'Ask'} ${to}${amount ? ` for ${num(amount)} ${unit}` : ''} first. The plan waits for the answer.`);
    } else if (money !== undefined && /\b(max|maximum|at most|limit|budget|more than|over|above|upto|up to|under|within|below|less than|zyada|andar|kam|kharch|cost|spend|extra|tak)\b/.test(t)) add({ do: 'budget', amount: money }, `It may cost at most ₹${num(money)} extra.`);
    else if (!who && amount !== undefined && /\b(stock|store|stores|godown|count|counted|shelf|damaged|kharab|missing|found|mila|mile|gin)\b/.test(t)) {
      const now = usable(d, w), less = /\b(damaged|kharab|missing|less|fewer|kam|broken|lost)\b/.test(t), more = /\b(more|extra|found|zyada|mila|mile)\b/.test(t), to = Math.max(0, less ? now - amount : more ? now + amount : amount);
      add({ do: 'stock', to }, `There are ${num(to)} ${unit} in the store, not ${num(now)}.`);
    } else if (/\b(production|sequence|changeover|line)\b/.test(t) && /\b(change|changes|changing|badl\w*|swap|touch|chhed\w*|move|same)\b|\bproduction (plan|days?)\b/.test(t) || /\bplan (mat|na) badl|\bplan badl/.test(t) || (/\b(make|banao|bana|run)\b/.test(t) && d.products.some((p) => t.includes(p.name.toLowerCase().split(' ')[0]))) || (here?.kind === 'swap' && no && !who)) {
      if (no || /\bsame\b/.test(t)) add({ do: 'no', what: 'kind swap' }, 'The production plan stays as it is.');
      else add({ do: 'use', what: 'kind swap' }, 'Change the order of the production days.');
      if (who || amount !== undefined) out.missed.push(raw.trim());
    } else if (/\b(vehicle|truck|gaadi|gadi|pick ?up|collect|uthwa\w*|utha\w*|transport)\b/.test(t) && !/\bplant\b/.test(t)) {
      const from = who || (!no && last && openGroup(d, w, last) ? last : '');
      if (no) add({ do: 'no', what: from ? `special ${from}` : 'kind special' }, `No own vehicle${from ? ` to ${from}` : ''}.`);
      else add({ do: 'use', what: from ? `special ${from}` : 'kind special' }, `Collect it with our own vehicle${from ? ` from ${from}` : ''}.`);
    } else if (!who && /\b(plant [12]|other plant|dusre plant|doosre plant|pune|bengaluru|transfer)\b/.test(t)) {
      if (no) add({ do: 'no', what: 'kind transfer' }, 'Nothing is taken from the other plant.'); else add({ do: 'use', what: 'kind transfer' }, `Bring stock from Plant ${w.plant === 1 ? 2 : 1}.`);
    } else if (!who && (/\b(quality|qc|lot)\b/.test(t) || (here?.kind === 'check_lot' && no))) {
      if (no) add({ do: 'no', what: 'kind check_lot' }, 'The lot in quality is left alone.'); else add({ do: 'use', what: 'kind check_lot' }, 'Use the lot that waits in quality.');
    } else if (who) {
      const only = /\b(only|just|sirf|bas)\b/.test(t) && amount === undefined;
      for (const s of no ? named : [who]) if (no) add({ do: 'no', what: `supplier ${s}` }, `Take nothing extra from ${s}.`);
      if (!no) buy(who, amount, share, t);
      if (!no && only) { for (const s of new Set(w.options.filter((o) => o.kind === 'other_source' && o.supplier !== who).map((o) => o.supplier))) add({ do: 'no', what: `supplier ${s}` }, `Buy only from ${who}.`); add({ do: 'no', what: 'kind special' }, `Buy only from ${who}.`); }
      last = no ? '' : who;
    } else if (no && /\b(buy|purchase|kharid\w*|order|bahar|mangwa\w*)\b/.test(t)) { add({ do: 'no', what: 'kind other_source' }, 'No new order from anybody.'); }
    else if (last && (amount !== undefined || share !== undefined) && !no) buy(last, amount, share, t);
    else if (here && no) add({ do: 'no', what: here.kind === 'other_source' ? `supplier ${here.supplier}` : here.id }, `Not this step: ${here.title}.`);
    if (out.question) return { ...out, missed: [] };
    if (out.intents.length === before && raw.trim().replace(/\b(please|ok|okay|haan|yes|ji|bhai|thik hai|theek hai|baaki|rest)\b/g, '').trim().length > 2) out.missed.push(raw.trim());
  }
  function buy(s: string, amount: number | undefined, share: number | undefined, t: string) {
    const src = d.sources.find((x) => x.part === w.part && x.supplier === s), has = way?.chosen.filter((c) => c.kind === 'other_source' && c.supplier === s).reduce((a, c) => a + c.qty, 0) ?? 0, open = openGroup(d, w, s, t);
    if (src && src.approved === 'No') { out.question = `${s} may not supply this. ${src.note}.`; return; }
    if (src && !(open && src.main)) {
      const q = amount ?? (share !== undefined && has ? has * share : undefined);
      if (q === undefined) return add({ do: 'use', what: `supplier ${s}` }, `Buy from ${s}.`);
      const qty = Math.ceil(q / src.pack - 1e-9) * src.pack, upto = /\b(max|maximum|at most|up ?to|not more|zyada se zyada)\b/.test(t);
      if (qty < src.moq) { out.question = `The smallest order at ${s} is ${num(src.moq)} ${unit}.`; return; }
      return add({ do: 'qty', supplier: s, qty, upto }, `${upto ? 'At most' : 'Buy'} ${num(qty)} ${unit} from ${s}${Math.abs(qty - q) > 0.01 ? `, because a pack has ${num(src.pack)}` : ''}.`);
    }
    if (open) return add({ do: 'use', what: `special ${s}` }, `${num(open.qty)} ${unit} are already on order at ${s} (${open.po}). Collect them earlier with our own vehicle.`);
    const known = d.sources.filter((x) => x.part === w.part && x.approved === 'Yes').map((x) => x.supplier);
    out.question = `${s} does not supply ${partOf(d, w.part).name}. Approved are ${[...new Set(known)].join(' and ')}.`;
  }
  return out;
}

const usable = (d: World, w: Work) => d.stock.filter((s) => s.part === w.part && s.plant === w.plant && s.state === 'usable').reduce((a, s) => a + s.qty, 0);
export const baseId = (id: string) => id.replace(/[a-z]+$/, '');
/** The open order at a supplier for this material, with all its parts counted together. */
export function openGroup(d: World, w: Work, supplier: string, text = ''): { id: string; po: string; qty: number } | null {
  const l = d.deliveries.filter((x) => x.part === w.part && x.plant === w.plant && x.supplier === supplier && x.kind === 'order' && !x.sent), first = l.find((x) => text.includes(x.po.toLowerCase())) ?? [...l].sort((a, b) => a.due.localeCompare(b.due))[0];
  if (!first) return null;
  const id = baseId(first.id); return { id, po: first.po, qty: l.filter((x) => baseId(x.id) === id).reduce((a, x) => a + x.qty, 0) };
}

/** The order list: which line is meant, and what changes in it. */
function readLines(note: string, d: World, w: Work, step: string, out: Read): Read {
  const whole = normal(note, d), words = (name: string) => name.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((x) => x.length > 2);
  let last = w.orders.find((o) => o.id === step);
  for (const t of whole.split(/[;!?\n]|\.(?!\d)|,(?!\d)|\b(?:and|but|aur|lekin|then|phir)\b/).map((x) => ` ${x.trim()} `).filter((x) => x.trim().length > 1)) {
    if (/\bcfo\b|\bmeera\b/.test(t)) { out.intents.push({ do: 'cfo' }); out.understood.push('Meera Iyer, CFO, should decide on this.'); continue; }
    const score = w.orders.map((o) => ({ o, n: words(partOf(d, o.part).name).filter((x) => t.includes(x)).length + (t.includes(o.part.toLowerCase()) ? 3 : 0) })).filter((x) => x.n).sort((a, b) => b.n - a.n), from = suppliersIn(t, d)[0];
    let o = score.length && (score.length === 1 || score[0].n > score[1].n) ? score[0].o : undefined;
    if (!o && score.length > 1 && last && score.some((x) => x.o === last)) o = last;
    if (!o && score.length > 1) { out.question = `Which one do you mean: ${score.map((x) => `${partOf(d, x.o.part).name}, Plant ${x.o.plant}`).join(' or ')}?`; return out; }
    if (!o && from) { const l = w.orders.filter((x) => x.supplier === from); if (l.length === 1 && !last) o = l[0]; }
    o ??= last ?? (w.orders.length === 1 ? w.orders[0] : undefined);
    if (!o) { out.missed.push(t.trim()); continue; }
    last = o;
    const p = partOf(d, o.part), clean = words(p.name).filter((x) => /\d/.test(x)).reduce((a, x) => a.replace(x, ' '), t.replace(/\b\d+(\.\d+)?\s*(mm|micron|pockets?)\b/g, ' ').replace(/\bplant \d\b/g, ' ')), k = scan(clean, { today: d.day, closed: d.closed_days }).tokens, qty = k.find((x) => x.qty !== undefined)?.qty, share = k.find((x) => x.share !== undefined && x.share < 1)?.share, date = k.find((x) => x.date)?.date;
    const line: Extract<Intent, { do: 'line' }> = { do: 'line', id: o.id }, say: string[] = [], src = d.sources.find((x) => x.part === o.part && x.supplier === (from ?? o.supplier));
    if (NO.test(t) && qty === undefined && !date) { line.skip = true; say.push(o.kind === 'later' ? 'keep the old day' : 'do not order it now'); }
    else {
      if (from && from !== o.supplier) {
        if (o.kind === 'later') { out.question = `${o.po} is already placed at ${o.supplier}. I can only move its day.`; return out; }
        if (!src || src.approved === 'No') { out.question = src ? `${from} may not supply this. ${src.note}.` : `${from} does not supply ${p.name}. Approved are ${[...new Set(d.sources.filter((x) => x.part === o.part && x.approved === 'Yes').map((x) => x.supplier))].join(' and ')}.`; return out; }
        line.supplier = from; say.push(`order from ${from}`);
      }
      const want = qty ?? (share !== undefined ? o.qty * share : undefined);
      if (want !== undefined) {
        if (o.kind === 'later') { out.question = `${o.po} is already placed for ${num(o.qty)} ${p.unit}. I can only move its day.`; return out; }
        const pack = src?.pack ?? 1, q = Math.ceil(want / pack - 1e-9) * pack;
        if (src && q < src.moq) { out.question = `The smallest order at ${src.supplier} is ${num(src.moq)} ${p.unit}.`; return out; }
        line.qty = q; say.push(`${num(q)} ${p.unit}${Math.abs(q - want) > 0.01 ? ` (a pack has ${num(pack)})` : ''}`);
      }
      if (date) { line.date = date; say.push(`delivery on ${short(date)}`); }
    }
    if (!say.length) { out.missed.push(t.trim()); continue; }
    out.intents.push(line); out.understood.push(`${p.name}: ${say.join(', ')}.`);
  }
  return out;
}
