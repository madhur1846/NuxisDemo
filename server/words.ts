// Reads what a person writes about a step, in English or Hinglish, without AI. It takes over only what it is sure of.
// One part it does not understand is enough to ask back: half an instruction about money is worse than none.
import { company, people } from './data.ts';
import { inr } from './rules.ts';
import type { RawPlan } from './agent/live.ts';
import type { Action, ActionKind, ItemDetail, PlanAction } from '../shared/types.ts';

export const UNCLEAR = 'I am not sure what you want. You can tell me to wait, to ask someone first, to change the amount, to add a line to the message, to leave this out, or to send it to the CFO.';
export const isMail = (k: ActionKind) => ['message', 'claim_money', 'ask_colleague'].includes(k);
/** Steps that let money go out. */
export const isPayment = (a: Pick<PlanAction, 'kind' | 'title'>) => a.kind === 'pay_part' || a.kind === 'rematch' || (a.kind === 'change_record' && /\brelease\b/i.test(a.title));
export const keep = (a: Action, when: PlanAction['when'] = 'now'): PlanAction => ({ from: a.id, kind: a.kind, title: a.title, amount: a.amount, to: a.to, subject: a.subject, body: a.body, when, changed: '' });
export const boss = () => people().find((p) => p.limit === null);

const STOP = 'hold|wait|pause|stop|rok\\w*|ruk\\w*|later|baad';
const DAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|kal|parso|next week|agle hafte|somwar|mangalwar|budhwar|guruwar|shukrawar|shanivar|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\\w*';
const ENGLISH: Record<string, string> = { kal: 'tomorrow', parso: 'the day after tomorrow', 'agle hafte': 'next week', somwar: 'Monday', mangalwar: 'Tuesday', budhwar: 'Wednesday', guruwar: 'Thursday', shukrawar: 'Friday', shanivar: 'Saturday' };
const MONEY = /(?:₹|\brs\.?\s*|\binr\s*)?(?<![\w-])(\d[\d,]*(?:\.\d+)?)\s*(lakh|lac|crore|cr|k|%|percent)?(?![\w-])/gi;
const SIZE: Record<string, number> = { lakh: 1e5, lac: 1e5, crore: 1e7, cr: 1e7, k: 1e3 };
/** Words that carry no instruction of their own. */
const FILLER = new Set('a an the this that it its is are be to of for on in at by with from please pls kindly just only sirf bas now abhi today aaj first pehle phele then phir and aur also bhi me mein main ko ka ki ke se hai hain ho kar karo kare karna karke do de dena dedo dijiye lo le lena yaar bhai ji sir step bill payment pay paid order amount money paisa paise paisey rupees rupee rs inr message mail email letter instead them they him her their supplier customer vendor party isko isse iska ise usko unko unhe yeh ye wo woh wala item case everything all sab still until till tak me i we you want would like should can will let'.split(' '));

/** Cuts the text into instructions. A comma or an “and” cuts only when a new instruction starts after it. */
function clauses(note: string, teams: string): string[] {
  const start = `(?:ask|check|confirm|tell|say|write|add|mention|hold|wait|pause|stop|pay|claim|reduce|increase|send|do not|don'?t|dont|leave|skip|remove|change|approve|give|make|call|rest|the rest|baaki|supplier|customer|payment|amount|hume|unko|unhe|cfo|kal|phir|then|(?:${teams})\\s+(?:se|ko|team)|pehle)\\b`;
  return note.replace(/[’]/g, "'").split(new RegExp(`[;\\n]+|[.!?]+(?=\\s|$)|,(?!\\d)\\s*(?=(?:and |aur |then |phir |also |please |but |lekin )*${start})|\\s+(?:and|aur|then|phir|but|lekin|par)\\s+(?=(?:then |phir |also |please )*${start})`, 'i')).map((x) => x.trim().replace(/^(?:and|aur|also|but|lekin|please|pls)\s+/i, '').trim()).filter(Boolean);
}

/** “Ask Quality first if the 20 kg can be used” becomes “Can you tell us if the 20 kg can be used?” */
function question(text: string, team: string, person: string) {
  const who = `(?:the\\s+)?(?:${team}|${person.split(' ')[0]})(?:\\s+team)?`;
  const rest = text.trim()
    .replace(new RegExp(`^.*?\\b(?:ask|check with|check from|confirm with|talk to)\\s+${who}(?:\\s+first)?[\\s,:]*`, 'i'), '')
    .replace(new RegExp(`^.*?\\b${who}\\s+(?:se|ko)\\s+(?:pehle\\s+)?(?:poo?ch\\w*|puch\\w*|confirm|check|baat)(?:\\s+(?:lo|karo|kar lo|ki|ke))*[\\s,:]*`, 'i'), '').replace(/^(?:first|pehle)\b[\s,:]*/i, '').trim();
  if (!rest) return 'Please check this and tell us if you agree.';
  return /^(if|whether|why|when|how|what|which|who)\b/i.test(rest) ? `Can you tell us ${rest[0].toLowerCase()}${rest.slice(1)}?` : `The question from Accounts: “${rest}”`;
}
const sentence = (t: string) => t.trim().replace(/^./, (c) => c.toUpperCase()).replace(/([^.!?])$/, '$1.');
/** “credit note 5 January tak chahiye” goes into an English message. */
const english = (t: string) => t.trim().replace(/^(?:hume?|hamein|humko)?\s*(.{3,60}?)\s+(\d{1,2}\s+[a-z]+|kal|(?:mon|tues|wednes|thurs|fri|satur)day)\s+tak\s+(?:chahiye|bhej\w*.*|de\w*.*)$/i, (_m, what, day) => `we need the ${what} by ${/^kal$/i.test(day) ? 'tomorrow' : day}`);
const HINDI = /\b(hai|hain|nahi|chahiye|karo|bhej\w*|denge|kar\w*|hum|aap|unka|wapas|jaldi|wala)\b/i;

/** Puts one line into a message, before the greeting at the end. */
export const withLine = (body: string, line: string) => (/\n\nRegards/.test(body) ? body.replace(/\n\nRegards/, `\n\n${line}\n\nRegards`) : `${body}\n\n${line}`);

/** A new amount in a step and in its own message. Amounts before GST move with it. */
export function setAmount(a: PlanAction, amount: number) {
  const old = a.amount, base = Math.round(old / 1.18), swap = (t: string) => t.replaceAll(inr(old), inr(amount)).replaceAll(`the remaining ${inr(base)} plus GST`, `${inr(Math.round(amount / 1.18))} plus GST`).replaceAll(`${inr(base)} plus GST`, `${inr(Math.round(amount / 1.18))} plus GST`);
  a.title = a.kind === 'pay_part' && !a.title.includes(inr(old)) ? `Pay ${inr(amount)} now` : swap(a.title);
  a.body = swap(a.body); a.subject = swap(a.subject); a.amount = amount;
  a.changed = [a.changed, `Amount changed from ${inr(old)} to ${inr(amount)}`].filter(Boolean).join('. ');
}

export function planFromWords(item: ItemDetail, note: string, userName = '', step = false): RawPlan {
  const open = item.actions.filter((a) => a.status === 'proposed'), one = open.length === 1 ? open[0] : null, teams = Object.entries(company().teams), names = teams.flatMap(([t, p]) => [t, p.split(' ')[0]]).join('|');
  let list = open.map((a) => keep(a));
  const said: string[] = [], missed: string[] = [], warn: string[] = [], workings: string[] = [], added: PlanAction[] = [];
  let paused = false, back = '';
  const fresh = (a: Partial<PlanAction> & Pick<PlanAction, 'kind' | 'title'>): PlanAction => ({ from: null, amount: 0, to: '', subject: '', body: '', when: 'now', changed: 'New', ...a });
  const later = (which: (a: PlanAction) => boolean = () => true) => { list = list.map((a) => (which(a) ? { ...a, when: 'after_reply' } : a)); paused = true; };
  const own = new Set(`${item.ref} ${item.party} ${open.map((a) => a.title).join(' ')}`.toLowerCase().split(/[^a-z0-9]+/));
  /** What is left of a clause when everything known is taken out. A reason (“because…”) is not an instruction. */
  const rest = (c: string, ...known: RegExp[]) => { let t = c.toLowerCase().replace(/(?:[,:]?\s*\b(?:because|kyunki|kyuki|since|so that|as we|as they|as the)\b|,\s*(?:we|hum)\b).*$/, ''); for (const k of known) t = t.replace(k, ' '); return t.split(/[^a-z']+/).filter((x) => x.length > 1 && !FILLER.has(x) && !own.has(x)); };

  for (const c of clauses(note, names)) {
    const n = c.toLowerCase();
    const ask = new RegExp(`\\b(?:ask|check with|check from|confirm with|talk to)\\s+(?:first\\s+)?(?:the\\s+)?(${names})\\b|\\b(${names})(?:\\s+team)?\\s+(?:se|ko)\\s+(?:pehle\\s+)?(?:poo?ch\\w*|puch\\w*|confirm|check|baat)`, 'i').exec(c), team = ask && teams.find(([t, p]) => [t, p.split(' ')[0]].some((x) => x.toLowerCase() === (ask[1] ?? ask[2]).toLowerCase()));
    if (team) {
      if (team[1] === userName) { back = `${team[0]} is you. Tell me what you decide.`; break; }
      later();
      added.push(fresh({ kind: 'ask_colleague', title: `Ask ${team[0]} (${team[1]})`, to: team[0], subject: `${item.ref}, ${item.party}`, body: `Dear ${team[1].split(' ')[0]},\n\nBefore we decide on ${item.ref} from ${item.party}, please help us:\n\n${question(c, team[0], team[1])}\n\nWhat we found so far: ${item.finding?.finding ?? item.headline}\n\nRegards,\nAccounts team, ${company().name}` }));
      said.push(`Ask ${team[1]} in ${team[0]} first. ${one ? 'This step' : 'The rest'} waits for the answer.`);
      continue;
    }
    // “Send it to the CFO”
    const top = boss();
    if (top && new RegExp(`\\b(?:cfo|${top.name.split(' ')[0]})\\b`, 'i').test(c) && !rest(c, new RegExp(`\\b(?:cfo|${top.name.split(' ')[0]}|send|forward|bhej\\w*|decide\\w*|approv\\w*|ask|pooch\\w*|puch\\w*|ask|give|let)\\b`, 'gi')).length) {
      if (item.approver === top.id) { back = `${top.name} is you. Tell me what you decide.`; break; }
      added.push(fresh({ kind: 'cfo_approval', title: `Send to ${top.name} for approval` })); said.push(`${top.name} should decide on this.`);
      continue;
    }
    // A line for the message: “tell the supplier we need it by Monday”, “ask them to send it by Monday”
    const to = /\bask\s+(?:them|him|her|(?:the\s+)?(?:supplier|customer|vendor))\s+(to|if|whether|why|when|how|what)\s+(.{4,300})$/i.exec(c), tell = to ? null : /\b(?:tell\s+(?:them|him|her|(?:the\s+)?(?:supplier|customer|vendor))|(?:supplier|customer|vendor|unko|unhe)\s+ko?\s*(?:bol\w*|bata\w*|likh\w*)|unhe\s+(?:bol\w*|bata\w*|likh\w*)|(?:add|write|mention|say)(?:\s+in\s+(?:the\s+)?(?:mail|email|message))?|(?:mail|email|message)\s+(?:me|mein)\s+(?:likh\w*|bol\w*|add\s+kar\w*))\s*(?:that\b|ki\b|:|,)?\s*(.{4,300})$/i.exec(c);
    if (to || tell) {
      const mails = list.filter((a) => a.kind === 'claim_money' || a.kind === 'message');
      if (!mails.length) { back = one ? `This step sends no message. Use the step that writes to ${item.party}, or tell me to wait.` : `No open step here writes to ${item.party}.`; break; }
      if (mails.length > 1) { back = `${mails.length} messages go to ${item.party}. Open the line you mean and tell me there.`; break; }
      const line = sentence(to ? (to[1].toLowerCase() === 'to' ? `please ${to[2]}` : `please tell us ${to[1].toLowerCase()} ${to[2]}`) : english(tell![1])), mail = mails[0];
      mail.body = withLine(mail.body, line); mail.changed = [mail.changed, 'One line added to the message'].filter(Boolean).join('. ');
      said.push(`Add to the message to ${item.party}: “${line}”`);
      if (HINDI.test(line)) warn.push('The line goes into an English message in your own words. Read it once, or write it in English.');
      if (/\bpay|payment\b/i.test(line) && /\bpayment|paying\b/i.test(mails[0].body.replace(line, ''))) warn.push('The message already says something about the payment. Check that both fit together.');
      continue;
    }
    // “Do not send it”, “leave this out”
    const no = /\b(?:dont|don't|do not|no need|leave (?:it|this) out|skip|remove|cancel|drop|without|mat|nahi|na)\b/i.test(n), about = /\b(?:mail|email|message|letter)\b/.test(n) ? isMail : /\b(?:pay|payment|paid|paisa|paise)\b/.test(n) ? null : /\bclaim|credit note|dispute\b/.test(n) ? (k: ActionKind) => k === 'claim_money' : undefined;
    if (no && !new RegExp(`\\b(?:${STOP})\\b`).test(n)) {
      const hit = about === null ? list.filter(isPayment) : about ? list.filter((a) => about(a.kind)) : one ? list : [], left = rest(c, /\b(?:dont|don't|do not|no need|leave|out|skip|remove|cancel|drop|without|mat|nahi|na|send\w*|bhej\w*|do|claim\w*|dispute\w*|credit|note)\b/g);
      if (!left.length && about === null && hit.length) { later((a) => isPayment(a)); said.push('Do not pay for now. The payment waits.'); continue; }
      if (!left.length && hit.length && hit.length < list.length + 1) {
        list = list.filter((a) => !hit.includes(a)); said.push(`Leave out: ${hit.map((a) => a.title).join('; ')}.`);
        const lost = hit.filter((a) => a.kind === 'claim_money').reduce((a, x) => a + x.amount, 0); if (lost) warn.push(`${inr(lost)} will not be claimed.`);
        if (hit.some(isPayment)) warn.push(`${item.ref} is not passed on for payment. The supplier waits for the money.`);
        continue;
      }
    }
    // “Wait until Monday”, “send it on Monday”
    const day = new RegExp(`\\b(${DAY})\\b`, 'i').exec(c), until = /\b(?:until|till)\s+([^,;]{3,60})/i.exec(c)?.[1] ?? new RegExp(`((?:${DAY})|(?:[a-z]+\\s+){1,4}?)\\s*(?:aane\\s+|milne\\s+)?tak\\b`, 'i').exec(c)?.[1] ?? null, sends = /\b(?:send|bhej\w*|pay|do it|kar\w*)\b/.test(n);
    if (new RegExp(`\\b(?:${STOP})\\b|\\btak\\b`).test(n) || (sends && day && !no && !/\d{3}/.test(n.replace(day[0].toLowerCase(), '')))) {
      const left = rest(c, new RegExp(`\\b(?:until|till)\\s+.*$`, 'gi'), new RegExp(`\\b(?:${DAY})\\b`, 'gi'), new RegExp(`\\b(?:${STOP}|send|bhej\\w*|jao|jaye|dena|rakho|rakh|keep|put|me|baad|kar\\w*)\\b`, 'gi'), ...(until ? [new RegExp(until.trim().toLowerCase().replace(/[^\w\s]/g, '.'), 'g')] : []));
      if (!left.length) {
        const when = (until ?? day?.[1] ?? '').trim(), end = ENGLISH[when.toLowerCase()] ?? when, tail = end ? ` until ${end}` : '', money = /\b(?:payment|pay|paisa|paise)\b/.test(n) && !one, held = money ? list.filter(isPayment) : list;
        if (money && !held.length) { back = 'There is no open payment step here. Tell me which step should wait.'; break; }
        later((a) => held.includes(a));
        if (money || (step && isPayment(list[0]))) added.push(fresh({ kind: 'hold', title: `Keep the payment of ${item.ref} on hold${tail}` })); else if (!step) added.push(fresh({ kind: 'hold', title: `Keep ${item.ref} on hold${tail}` }));
        said.push(`${money ? 'The payment waits' : one ? 'This step waits' : `${item.ref} waits`}${tail}.${money && held.length < list.length ? ' The other steps go on.' : ' Nothing goes out for now.'}`);
        if (end) warn.push('I do not start it again by myself. It stays on your list until you approve it.');
        continue;
      }
    }
    // “then send it” after a question or a hold
    if (paused && !rest(c, /\b(?:then|phir|after|baad|send|bhej\w*|continue|go ahead|rest|baaki|approve)\b/g).length) continue;
    // “Pay only 2,00,000”, “1,000 less”, “full amount”
    const nums = [...n.replace(new RegExp(`\\b(?:${DAY})\\b`, 'gi'), ' ').matchAll(MONEY)].map((m) => ({ v: Number(m[1].replace(/,/g, '')) * (SIZE[(m[2] ?? '').toLowerCase()] ?? 1), pct: /^(%|percent)$/i.test(m[2] ?? ''), at: m.index + m[0].length, text: m[0] })), full = /\b(?:full|poora|pura|whole)\b/.test(n), less = /\b(?:less|reduce|lower|minus|kam|discount|deduct|cut)\b/.test(n), more = /\b(?:more|increase|plus|zyada|jyada|badha\w*)\b/.test(n);
    const unit = nums.length === 1 && /^\s*(?:kg|pcs|pieces?|sets?|bags?|sheets?|panels?|bins?|litres?|m|metres?|cartons?|days?)\b/.test(n.slice(nums[0].at));
    if (unit) { back = item.job === 'orders' ? 'You name a quantity. It comes from the material plan, so I do not change it on my own. Tell me to ask Planning first, or to leave this step out.' : 'You name a quantity. It comes from the receipt and the quality report, so the count has to be corrected there first. Tell me the amount in rupees, or tell me to ask Stores or Quality.'; break; }
    if ((nums.length === 1 && (nums[0].pct || nums[0].v >= 100)) || (full && !nums.length)) {
      const pays = /\b(?:pay|payment|bhugtan|paisa|paise)\b/.test(n), claims = /\b(?:claim|credit|recover|wapas|dispute)\b/.test(n), fits = list.filter((a) => a.amount > 0 && ['pay_part', 'claim_money'].includes(a.kind) && (pays && !claims ? a.kind === 'pay_part' : claims && !pays ? a.kind === 'claim_money' : true));
      const left = rest(c, MONEY, /\b(?:full|poora|pura|whole|less|reduce|lower|minus|kam|discount|deduct|cut|more|increase|plus|zyada|jyada|badha\w*|claim|credit|note|recover|wapas|dispute|make|change|set|give|lakh|percent|bhugtan)\b/g);
      if (!left.length) {
        if (fits.length !== 1) { back = fits.length ? 'More than one step has an amount. Open the line you mean and tell me there, or say “pay” or “claim” with the amount.' : one ? `This step is “${one.title}”. The amount you name belongs to another step.` : 'No open step here has an amount I can change.'; break; }
        const a = fits[0], was = a.amount, x = nums[0], amount = full ? item.amount : Math.round(x.pct ? was * (more ? 1 + x.v / 100 : less ? 1 - x.v / 100 : x.v / 100) : less ? was - x.v : more ? was + x.v : x.v);
        if (amount <= 0) { back = `That leaves nothing of ${inr(was)}. Tell me the amount you want.`; break; }
        if (amount === was) { back = `It already is ${inr(was)}. Then you can approve it as it is.`; break; }
        workings.push(String(amount)); setAmount(a, amount); said.push(`${a.kind === 'claim_money' ? 'Claim' : 'Pay'} ${inr(amount)} instead of ${inr(was)}.`);
        continue;
      }
    }
    if (/^(?:yes|ok|okay|haan|ha|theek|thik|sahi|approve|go ahead|done|good)\b/.test(n) && c.split(/\s+/).length <= 5) { back = 'Then nothing has to change. Close this and press Approve.'; break; }
    if (/^(?:why|what|how|when|who|which|where|kyu\w*|kya|kab|kaise|kitn\w*|kaun)\b/.test(n)) { back = 'This is a question. “Ask AI” at the top answers it. Here you tell me what I should do differently.'; break; }
    if (/\b(?:call|phone)\b/.test(n)) { back = 'I cannot make phone calls here. I can write a message, or wait until you have called.'; break; }
    missed.push(c);
  }
  if (back) return { understood: '', question: back, actions: [] };
  if (missed.length) return { understood: '', question: `${said.length ? `${said.join(' ')} But I` : 'I'} did not understand “${missed.join('”, “')}”. ${said.length ? 'So I change nothing yet. Please say that part differently.' : UNCLEAR.replace('I am not sure what you want. ', '')}`, actions: [] };
  if (!said.length) return { understood: '', question: UNCLEAR, actions: [] };
  // A question to a colleague and a hold for the same thing: the question comes first.
  return { understood: said.join(' '), question: '', actions: [...added, ...list], warn, workings };
}
