// Understands what a supplier writes or says: English, Hindi in English letters, and Hindi. No AI is needed for the usual sentences.
// When something is missing it does not guess: it says what is unclear, and the agent asks again.
import type { Answer, Lot } from '../../shared/purchase.ts';
import { calendarDays, works } from './calendar.ts';

const HINDI: [RegExp, string][] = [
  [/आज/g, 'aaj'], [/परसों/g, 'parso'], [/कल/g, 'kal'], [/अभी/g, 'abhi'], [/बाकी|बाक़ी/g, 'baaki'], [/तैयार|रेडी/g, 'ready'], [/आधा|आधे|आधी/g, 'aadha'], [/पूरा|पूरे|सारा|सब/g, 'poora'], [/नहीं|नही/g, 'nahi'],
  [/पेमेंट|भुगतान/g, 'payment'], [/पैसे|पैसा/g, 'paise'], [/हज़ार|हजार/g, 'hazaar'], [/दिन/g, 'din'], [/हफ्ते|हफ़्ते|सप्ताह/g, 'hafte'], [/अगले/g, 'agle'], [/बाद/g, 'baad'], [/में/g, 'mein'], [/दे सकते|दे पाएंगे|दे पाएँगे/g, 'de sakte'], [/बताऊंगा|बताऊँगा|बताते|बताएंगे|बताएँगे/g, 'bataunga'],
  [/जनवरी/g, 'january'], [/फरवरी/g, 'february'], [/दिसंबर|दिसम्बर/g, 'december'], [/नवंबर/g, 'november'],
  [/सोमवार/g, 'monday'], [/मंगलवार/g, 'tuesday'], [/बुधवार/g, 'wednesday'], [/गुरुवार|बृहस्पतिवार/g, 'thursday'], [/शुक्रवार/g, 'friday'], [/शनिवार/g, 'saturday'], [/रविवार/g, 'sunday'],
  [/शायद/g, 'shayad'], [/अगर|यदि/g, 'agar'], [/पक्का|पक्की/g, 'pakka'], [/कन्फर्म|कंफर्म/g, 'confirm'], [/उम्मीद/g, 'umeed'], [/कोशिश/g, 'koshish'], [/मुश्किल/g, 'mushkil'], [/लेकिन|मगर/g, 'lekin'],
  [/एक/g, '1'], [/दो(?=\s)/g, '2'], [/तीन/g, '3'], [/चार/g, '4'], [/पांच|पाँच/g, '5'], [/।/g, '. '],
];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEK: Record<string, number> = { sun: 0, itvaar: 0, ravivaar: 0, mon: 1, somvaar: 1, somwar: 1, tue: 2, mangal: 2, wed: 3, budh: 3, thu: 4, guru: 4, fri: 5, shukr: 5, sat: 6, shani: 6 };
// Whole words only: निकल has कल in it.
const WORDS = HINDI.map(([a, b]) => [a.source === '।' ? a : new RegExp(`(?<![\\u0900-\\u0963])(?:${a.source})(?![\\u0900-\\u0963])`, 'g'), b] as const);
/** Numbers written as words: "do hazaar", "dhai hazaar", "teen sau", "दो हज़ार", "two thousand". Only together with hundred, thousand or lakh, because "do" is also an English word. */
const COUNT: Record<string, number> = { ek: 1, एक: 1, one: 1, do: 2, दो: 2, two: 2, teen: 3, तीन: 3, three: 3, char: 4, chaar: 4, चार: 4, four: 4, panch: 5, paanch: 5, पांच: 5, पाँच: 5, five: 5, che: 6, chhe: 6, chah: 6, छह: 6, छः: 6, six: 6, saat: 7, सात: 7, seven: 7, aath: 8, आठ: 8, eight: 8, nau: 9, नौ: 9, nine: 9, das: 10, दस: 10, ten: 10, pandrah: 15, पंद्रह: 15, fifteen: 15, bees: 20, बीस: 20, twenty: 20, dedh: 1.5, डेढ़: 1.5, dhai: 2.5, adhai: 2.5, ढाई: 2.5 };
const BIG: Record<string, number> = { sau: 100, सौ: 100, hundred: 100, hazaar: 1000, hazar: 1000, hajar: 1000, hajaar: 1000, thousand: 1000, lakh: 1e5, lac: 1e5, लाख: 1e5 };
const one = Object.keys(COUNT).join('|'), big = Object.keys(BIG).join('|'), GROUP = new RegExp(`(?<![\\p{L}\\p{M}\\d.,])(?:(sadhe|साढ़े) )?(${one}|\\d[\\d,]*(?:\\.\\d+)?) ?(${big})(?![\\p{L}\\p{M}])(?: (${one}|\\d) (sau|सौ|hundred)(?![\\p{L}\\p{M}]))?`, 'gu');
const amount = (t: string) => COUNT[t] ?? Number(t.replace(/,/g, ''));
const digits = (text: string) => text.replace(GROUP, (_, half, n, unit, n2) => String(Math.round((amount(n) + (half ? 0.5 : 0)) * BIG[unit] + (n2 ? amount(n2) * 100 : 0))));
export const plain = (text: string) => digits(WORDS.reduce((t, [a, b]) => t.replace(a, b), text.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))).toLowerCase().replace(/[’']/g, ''));

type Token = { at: number; type: 'qty' | 'date'; qty?: number; share?: number; rest?: boolean; date?: string; /** A day that does not exist, such as 31 February. */ bad?: string };

export const isReal = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso; };
/** Finds every amount and every day in a text. */
export function scan(text: string, ctx: { today: string; closed: string[] }) {
  let t = ` ${plain(text)} `;
  const tokens: Token[] = [], blank = (re: RegExp, make: (m: RegExpExecArray) => Omit<Token, 'at'> | null) => {
    t = t.replace(re, (...a) => { const at = a.find((x, i) => i > 0 && typeof x === 'number') as number, m = a.slice(0, a.indexOf(at)) as unknown as RegExpExecArray, k = make(m); if (k) tokens.push({ at, ...k }); return ' '.repeat(String(a[0]).length); });
  };
  const work = (iso: string) => { let d = iso; while (!works(d, ctx.closed)) d = calendarDays(d, 1); return d; }, on = (iso: string) => ({ type: 'date' as const, date: work(iso) }), off = (n: number) => on(calendarDays(ctx.today, n));
  /** Only days that are in the calendar. JavaScript would quietly turn 31 February into 3 March. */
  const real = (iso: string, said: string) => (isReal(iso) ? on(iso) : { type: 'date' as const, date: '', bad: said.trim() });
  const month = (d: number, m: number) => { const y = Number(ctx.today.slice(0, 4)); let iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; if (iso < calendarDays(ctx.today, -60)) iso = `${y + 1}${iso.slice(4)}`; return iso; };

  const payment = /(payment|paise|paisa|overdue|outstanding|dues)/.test(t) && !/(payment|paise|paisa)[^.]{0,20}(mil gaya|mil gaye|aa gaya|received|clear ho gaya)|no payment issue/.test(t);
  const later = /(bata(ta|te|ti|unga|ungi|enge|ta hoon)|check kar|dekh(ta|te|kar)|will (tell|confirm|check|let you know|get back|update)|let me check|get back to you)/.test(t);
  // Things that look like amounts and are not.
  blank(/\b(po|tl|sm|at|pc|t|ta|pr|rc)-?\s?\d+\b/g, () => null);
  blank(/[a-z\u0900-\u0963]+-\s?\d+/g, () => null);
  blank(/(₹|rs\.?|inr|rate)\s*[\d,.]+(\s*lakhs?|\s*crores?)?|[\d.]+\s*(lakhs?|crores?)/g, () => null);
  blank(/\b(baaki|remaining|pending)\s+(payment|paise|paisa)/g, () => null);
  // "Aaj nahi, kal": only the second day counts. "Kal nahi bhej payenge" is a refusal and stays in the text.
  blank(/\b(aaj|today|kal|tomorrow|parso)\s+(to\s+)?(nahi|not|no)\b(?=\s*(?:[,.;!?]|$|(?:aaj|kal|parso|today|tomorrow|balki|lekin|but|magar)\b))/g, () => null);
  // Dates.
  blank(/\b(\d{4}-\d\d-\d\d)\b/g, (m) => real(m[1], m[1]));
  blank(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g, (m) => real(month(Number(m[1]), MONTHS.indexOf(m[2]) + 1), m[0]));
  blank(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/g, (m) => real(month(Number(m[2]), MONTHS.indexOf(m[1]) + 1), m[0]));
  blank(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-]\d{2,4})?\b(?!\s*(kg|m\b|pcs))/g, (m) => (Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31 ? real(month(Number(m[1]), Number(m[2])), m[0]) : null));
  blank(/\b(\d{1,2})\s*(?:tarikh|tareekh|date)\b/g, (m) => { let d = ctx.today; for (let i = 0; i < 31 && Number(d.slice(8)) !== Number(m[1]); i++) d = calendarDays(d, 1); return on(d); });
  blank(/\bday after tomorrow\b|\bparso(n)?\b/g, () => off(2));
  // "In 3 days" is a day. "The machine was down for 3 days" is not.
  t = t.replace(/\b(ek|do|teen|char|chaar|paanch|panch|one|two|three|four|five|six)(?=\s+(din|days?|hafte|hafta|weeks?)\b)/g, (x) => ` ${({ ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 } as Record<string, number>)[x]}`.padEnd(x.length));
  blank(/\b(in |within |after )?(\d{1,2})\s*(?:-\s*\d{1,2}\s*)?(?:working )?(?:din|days?)\b(\s*(?:mein|me\b|baad|later|ke andar|ke baad|lag))?/g, (m) => (m[1] || m[3] || /^\s*\d{1,2}\s*(din|days?)\W*$/.test(t) ? off(Number(m[2])) : null));
  blank(/\b(?:(\d)\s*)(hafte|hafta|weeks?)\b(\s*(mein|me|baad))?/g, (m) => off(7 * Number(m[1])));
  blank(/\b(agle hafte|next week|hafte bhar)\b/g, () => { let d = calendarDays(ctx.today, 1); while (new Date(`${d}T00:00:00Z`).getUTCDay() !== 1) d = calendarDays(d, 1); return on(d); });
  blank(/\b(sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?\b|\b(somvaar|somwar|mangal|budh|guru|shukr|shani|itvaar|ravivaar)[a-z]*\b/g, (m) => {
    const k = Object.keys(WEEK).find((x) => m[0].trim().startsWith(x))!; let d = calendarDays(ctx.today, 1); while (new Date(`${d}T00:00:00Z`).getUTCDay() !== WEEK[k]) d = calendarDays(d, 1); return on(d);
  });
  blank(/\b(aaj|today|abhi|right now|immediately|turant)\b/g, () => off(0));
  blank(/\b(kal|tomorrow)\b/g, () => off(1));
  // Amounts.
  blank(/\b(\d{1,3})\s*(%|percent|pratishat)/g, (m) => ({ type: 'qty', share: Number(m[1]) / 100 }));
  blank(/\b(\d[\d,]*(?:\.\d+)?)\s*(k|hazaar|hazar|thousand)\b/g, (m) => ({ type: 'qty', qty: Number(m[1].replace(/,/g, '')) * 1000 }));
  blank(/\b(\d[\d,]*(?:\.\d+)?)/g, (m) => { const q = Number(m[1].replace(/,/g, '')); return q > 0 ? { type: 'qty', qty: q } : null; });
  blank(/\b(aadha|aadhe|aadhi|half)\b/g, () => ({ type: 'qty', share: 0.5 }));
  blank(/\b(baaki|baki|bacha hua|rest|remaining|balance)\b/g, () => ({ type: 'qty', rest: true }));
  blank(/\b(poora|pura|poore|full|all|sab|saara|everything|complete)\b/g, () => ({ type: 'qty', share: 1 }));
  tokens.sort((a, b) => a.at - b.at);
  return { tokens, t, payment, later, work };
}

// Words that turn a sentence around, and words that make it less than a promise.
const FINE = /\b(?:no|koi|any|without|not an?)\s+(?:problem|issue|dikkat|delay|tension|worr(?:y|ies)|doubt|fail)\b(?:\s+nahi)?|\b(?:dikkat|problem|issue|deri|tension|chinta)\s+(?:ki baat )?(?:nahi|not|mat)\b|\b(?:no|not) later than\b|\bnahi (?:tha|thi|mila|mili|mile|aaya|aayi)\b|\b(?:was|were|did) not \w+/g;
const NEG = /\b(nahi|nahin|nahii?n?|nai|nhi|cannot|can not|cant|wont|wouldnt|couldnt|dont|doesnt|didnt|isnt|arent|not|never|unable|impossible|no|nor|neither|mushkil|difficult|mana)\b/;
/** A refusal that stands alone: "2000 tomorrow... sorry, not possible". */
const TAKEN_BACK = /\b(nahi|nahin|nhi|nai) (ho (pa|sak)|ho?ga|de|bhej|kar (pa|sak)|mil (pa|sak)|nikal|jaye?ga|हो|दे|भेज|कर|निकल)|\b(cannot|can not|cant|wont|unable|impossible|not (possible|ready|able|send|leave|going)|cancel\w*|out of the question|no chance)\b/;
const EARLIER = /\b(pehle|before|earlier|sooner|faster|jaldi|more|zyada|usse)\b/;
const MAYBE = /\b(might|may|maybe|perhaps|probably|possibly|hopefully|hope|likely|unlikely|try|trying|should|expect\w*|tentative\w*|estimated?|if|agar|unless|depends?|depending|subject to|provided|shayad|sayad|umeed|umid|koshish|ho sakta|ho sake|lagta hai|i think|planning to|unconfirmed|tbc|tbd)\b|\b(not|nahi|yet to be|to be) (yet |be |fully )?(confirm(ed)?|sure|fixed|final(ised|ized)?|certain|decided|pakka)\b|\b(confirm(ed)?|pakka|pucca|sure|final|fix|tay|guarantee) (nahi|nahin|nhi|not)\b|\b(will|to|let me) (tell|confirm|check|know|get back|update)\b|\bconfirm (kar|ho)\w*|\bbata(ta|te|ti|unga|ungi|enge)\b|\bcheck kar|\bdekh(ta|te|kar)\b/;

/** The words a plain promise is made of. A sentence with an amount and any other word is not taken as a promise: "2000 tomorrow is out of the question" has no "not" in it. */
const PLAIN = new Set(`a an the and of on by in at to for from with it this that they these is are be am been has have we i you your our us will shall can able would leave leaves leaving go goes going out send sending dispatch dispatched dispatching ship shipped shipping deliver delivered delivery deliver come comes reach move
ready available stock material materials goods order qty quantity pcs pc pieces piece nos no numbers units unit m mtr mtrs meter meters metre metres kg kgs kilo kilos sheet sheets litre litres liter ltr set sets roll rolls bag bags box boxes lot batch part truck vehicle transport own
more another also then only just first second next same day date morning evening afternoon noon night am pm yes ok okay sure surely definitely certainly confirm confirmed please sir madam dear hello hi team thanks thank regards namaste
nikal niklega niklegi niklenge nikalega nikalenge nikalwa jayega jaega jayegi jaegi jayenge jaenge jayge chala chali chale bhej bhejenge bhejunga bhejungi bhejega bhejte bheje dega degi denge dunga dungi dete deta de do dispatch karenge karunga karega kar karwa sakta sakte sakti hai hain he h ho hoga hogi honge hoon hu hun raha rahe rahi
ko ka ki ke se tak mein me par pe aur bhi hi toh to ji haan haa han ha maal samaan taiyar tayar tyar stock pada rakha zaroor jaroor pakka pucca abhi phir fir uske iske baad din subah shaam sham raat sirf bas hum main mai aap aapko aapka apna apni hamara humara milega mil pahunch pahunchega pahuch gaadi gadi
निकल निकलेगा निकलेगी निकलेंगे जाएगा जाएगी जाएंगे जाएँगे जायेगा जायेंगे भेज भेजेंगे भेजेगा भेजूंगा भेजूँगा देंगे देगा दूंगा दूँगा दे कर करेंगे सकता सकते सकती है हैं हो होगा होगी होंगे हूं हूँ रहा रहे रही को का की के से तक और भी ही तो जी हां हाँ माल मटेरियल पीस मीटर किलो शीट लीटर सेट ज़रूर जरूर फिर सुबह शाम सिर्फ बस हम मैं आप आपको आपका गाड़ी नमस्ते धन्यवाद`.split(/\s+/));

/** Which amounts and days are not promised. A refusal counts for its own part of the sentence, a doubt that stands alone for everything it speaks about. */
type Why = 'no' | 'maybe' | 'other';
function notPromised(text: string, tokens: Token[], known: Set<string> | null): { said: Map<Token, Why> } {
  const said = new Map<Token, Why>(), t = text.replace(FINE, (x) => ' '.repeat(x.length));
  let at = 0; const cut = (s: string, re: RegExp) => { const out: { from: number; to: number; text: string }[] = []; let a = 0; for (const m of s.matchAll(re)) { out.push({ from: a, to: m.index + m[0].length, text: s.slice(a, m.index + m[0].length) }); a = m.index + m[0].length; } out.push({ from: a, to: s.length, text: s.slice(a) }); return out; };
  for (const s of cut(t, /[.!?;\n।]+|\b(?:but|lekin|magar|however|balki)\b/g)) {
    const inS = tokens.filter((k) => k.at >= s.from && k.at < s.to), before = tokens.filter((k) => k.at < s.from), asks = s.text.includes('?'); let no = false;
    for (const c of cut(s.text, /,/g)) {
      at = s.from; const mine = inS.filter((k) => k.at >= at + c.from && k.at < at + c.to), maybe = asks || MAYBE.test(c.text), neg: boolean = NEG.test(c.text) || (no && /^\s*(or|nor|ya|and|aur)\b/.test(c.text));
      if (maybe) for (const k of mine.length ? mine : inS.length ? inS : before) said.set(k, 'maybe');
      else if (neg && mine.length) for (const k of mine) said.set(k, 'no');
      else if (neg && TAKEN_BACK.test(c.text) && !EARLIER.test(c.text)) for (const k of tokens.filter((x) => x.at < at + c.from)) said.set(k, 'no');
      else if (known && mine.length && (c.text.match(/[\p{L}\p{M}]+/gu) ?? []).some((x) => !PLAIN.has(x) && !known.has(x))) for (const k of mine) if (!said.has(k)) said.set(k, 'other');
      no = neg;
    }
  }
  return { said };
}

/** Reads a reply. Only a clear promise becomes an amount and a day. A refusal, a "maybe", or a day that does not exist never does: the agent asks again. */
export function readReply(text: string, ctx: { today: string; ordered: number; closed: string[]; /** They may offer more than was asked for. */ open?: boolean; /** Names that may stand in the reply: the material, the firm, the person. */ names?: string; /** For a sentence of our own people. They see what was understood and say yes to it. */ loose?: boolean }): Answer {
  const { tokens, t, payment, later, work } = scan(text, ctx), { said } = notPromised(t, tokens, ctx.loose ? null : new Set((plain(ctx.names ?? '').match(/[\p{L}\p{M}]+/gu) ?? []))), firm = tokens.filter((k) => !said.has(k)), lostAmount = [...said.keys()].some((k) => k.type === 'qty');

  // One amount and one day belong together. A new pair starts when the second of a kind turns up.
  const pairs: { q?: Token; d?: Token }[] = []; let now: { q?: Token; d?: Token } = {};
  for (const k of firm) { const slot = k.type === 'qty' ? 'q' : 'd'; if (now[slot]) { pairs.push(now); now = {}; } now[slot] = k; }
  if (now.q || now.d) pairs.push(now);
  const cannot = /(nahi (ho|de|bhej|kar|mil|hai)|stock nahi|de sakte nahi|cannot|can not|cant|unable|not possible|no stock|out of stock|not available)/.test(t), none = /(stock nahi|no stock|out of stock|not available)/.test(t);

  const lots: Lot[] = []; let given = 0, missing = false, bad = '';
  for (const p of pairs) {
    if (!p.q && (lots.length || said.size)) continue; // a second day without an amount says nothing new
    if (!p.q && (later || payment || cannot)) continue;
    if (p.d?.bad) { bad ||= `${p.d.bad} is not a day in the calendar.`; continue; }
    if (p.d?.date && p.d.date < ctx.today) { bad ||= `${p.d.date.split('-').reverse().join('.')} is already over.`; continue; }
    if (p.q?.rest && lostAmount) { missing = true; continue; } // the rest of what?
    const left = ctx.open && p.q?.qty !== undefined ? Infinity : ctx.ordered - given;
    let q = p.q ? p.q.rest ? ctx.ordered - given : p.q.share !== undefined ? ctx.ordered * p.q.share : p.q.qty! : ctx.ordered;
    q = Math.max(0, Math.min(q, left));
    if (q <= 0) continue;
    if (!p.d) { if (!payment) missing = true; continue; } // "ready" is not a day
    lots.push({ qty: Math.round(q * 100) / 100, date: p.d.date! }); given += q;
  }
  lots.sort((a, b) => a.date.localeCompare(b.date));
  const doubt = [...said.values()].some((x) => x !== 'other'), other = said.size > 0 && !doubt, day = [...said.keys()].some((k) => k.type === 'date'), maybe = [...said.values()].includes('maybe');
  const no = !lots.length && !payment && !later && !missing && !bad && !maybe && !other && (doubt ? none && !day : cannot);
  const what = bad ? `${bad} Please tell us the right day.` : maybe ? 'The reply is not a firm promise.' : other ? 'I am not sure that this is a promise.' : doubt ? 'The reply says what is not possible, but not how much leaves and on which day.' : 'The reply does not say how much is ready and which day it leaves.';
  const rest = !ctx.open && ctx.ordered < 1e9 ? ctx.ordered - given : 0;
  const unclear = lots.length ? (rest > ctx.ordered * 0.001 ? `The other ${Math.round(rest).toLocaleString('en-IN')} have no clear day, so I do not count them.` : bad) : no || payment ? '' : what;
  return { lots, no, payment, unclear, reason: '', day: ctx.today, ...(doubt || bad ? { doubt: true } : {}) };
}

/** Qwen or Claude has read the reply as well. Their answer counts only when it does not go beyond what the fixed rules see in the text. */
export function together(rule: Answer, model: Answer, today: string): Answer {
  const key = (a: Answer) => a.lots.map((l) => `${l.qty}@${l.date}`).sort().join(' '), ask = (unclear: string): Answer => ({ ...rule, lots: [], no: false, unclear });
  if (model.lots.some((l) => !isReal(l.date) || l.date < today || !(l.qty > 0))) return rule.lots.length ? rule : ask(rule.unclear || 'The day in the reply is not possible.');
  if (key(rule) === key(model)) return { ...rule, no: rule.no || (model.no && !rule.lots.length && !rule.payment), unclear: rule.no || model.no ? '' : rule.unclear };
  if (rule.doubt || rule.no || rule.payment) return rule;
  if (rule.lots.length) return model.lots.length ? ask('The reply can be read in two ways.') : ask(model.unclear || 'The reply is not a clear promise.');
  return model;
}
