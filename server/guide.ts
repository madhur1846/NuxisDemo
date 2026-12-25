// A person tells the agent in their own words what to do. The agent first says what it understood. It acts only after a yes.
import { addAction, audit, getItem, getSetting, markAction, setSetting, updateItem } from './db.ts';
import { company, people } from './data.ts';
import { KIND, permissions } from './permissions.ts';
import { NotAllowed, carryOut } from './actions.ts';
import { inr } from './rules.ts';
import { changed } from './events.ts';
import { Numbers, sum } from './agent/tools.ts';
import { liveModel, planLive, type RawPlan } from './agent/live.ts';
import { AGENTS } from '../shared/systems.ts';
import type { Action, ActionKind, ItemDetail, Person, Plan, PlanAction } from '../shared/types.ts';

const key = (id: string) => `plan:${id}`;
const isMail = (k: ActionKind) => ['message', 'claim_money', 'ask_colleague'].includes(k);
const keep = (a: Action, when: PlanAction['when'] = 'now'): PlanAction => ({ from: a.id, kind: a.kind, title: a.title, amount: a.amount, to: a.to, subject: a.subject, body: a.body, when, changed: '' });
const cfo = () => people().find((p) => p.limit === null);

function mayGuide(id: string, userId: string) {
  const item = getItem(id), user = people().find((p) => p.id === userId);
  if (!item || !user) throw new NotAllowed('Item or person not found.');
  if (!['needs_you', 'sent_back', 'waiting'].includes(item.status) || !item.approver) throw new NotAllowed('This item is not waiting for approval.');
  if (item.approver !== user.id) throw new NotAllowed(`This one is for ${people().find((p) => p.id === item.approver)?.name}.`);
  return { item, user };
}

const UNCLEAR = 'I am not sure what you want. Tell me to hold it, to ask someone, to change an amount, to add a line to the message, or to send it to the CFO.';

/** “Ask Quality first if the 20 kg can be used” becomes “Can you tell us if the 20 kg can be used?” */
function question(note: string, team: string, person: string) {
  const who = `(?:the\\s+)?(?:${team}|${person.split(' ')[0]})(?:\\s+team)?`;
  const rest = note.trim()
    .replace(new RegExp(`^.*?\\b(?:ask|check with|confirm with|talk to|call)\\s+${who}(?:\\s+first)?[\\s,:]*`, 'i'), '')
    .replace(new RegExp(`^.*?\\b${who}\\s+(?:se|ko)\\s+(?:pehle\\s+)?(?:poo?ch\\w*|puch\\w*|confirm|check)(?:\\s+(?:lo|karo|kar lo|ki|ke))*[\\s,:]*`, 'i'), '')
    .split(/(?:^|,?\s+)(?:and tell|(?:aur|and)\s+(?:supplier|customer|unko|unhe))\b/i)[0].trim().replace(/[.?!]+$/, '');
  if (!rest) return 'Please check this and tell us if you agree.';
  return /^(if|whether|why|when|how|what|which|who)\b/i.test(rest) ? `Can you tell us ${rest[0].toLowerCase()}${rest.slice(1)}?` : `The question from Accounts: “${rest}”`;
}

/** Free reading of common instructions, in English or Hinglish. Anything else comes back as a question. */
export function planFromWords(item: ItemDetail, note: string): RawPlan {
  const n = ` ${note.toLowerCase().replace(/[’']/g, '')} `;
  const open = item.actions.filter((a) => a.status === 'proposed');
  let list = open.map((a) => keep(a));
  const said: string[] = [];
  const later = (kinds: (a: PlanAction) => boolean = () => true) => { list = list.map((a) => (a.from !== null && kinds(a) ? { ...a, when: 'after_reply' } : a)); };

  // “Do not send the email”
  if (/\b(dont|do not|no|without|skip|remove|mat|nahi|na)\b[^.]{0,25}\b(e?mail|message|letter|reply)\b|\b(e?mail|message)\b[^.]{0,20}\b(mat|nahi|na bhej\w*)\b/.test(n) && list.some((a) => isMail(a.kind))) {
    list = list.filter((a) => !isMail(a.kind));
    said.push('You do not want a message to go out.');
  }
  // “Pay only 2,00,000”
  const amounts = [...n.matchAll(/(?:₹|\brs\.?|\binr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(lakh|lac|crore|cr|k)?\b/g)].map((m) => Number(m[1].replace(/,/g, '')) * ({ lakh: 1e5, lac: 1e5, crore: 1e7, cr: 1e7, k: 1e3 }[m[2] as 'k'] ?? 1)).filter((x) => x >= 100 && !(x >= 2020 && x <= 2035));
  if (amounts.length === 1 && /\b(pay|claim|amount|credit|only|deduct|recover|change|sirf|kar\s?do|bhugtan)\b/.test(n)) {
    const want = /claim|credit|recover|wapas/.test(n) ? 'claim_money' : 'pay_part';
    const same = list.filter((a) => a.kind === want);
    // With several claims it is not clear which one is meant, so the agent asks back.
    const target = same.length > 1 ? undefined : same[0] ?? (list.filter((a) => a.amount > 0).length === 1 ? list.find((a) => a.amount > 0) : undefined);
    if (target && target.amount !== amounts[0]) {
      const old = target.amount;
      Object.assign(target, { amount: amounts[0], title: target.title.replaceAll(inr(old), inr(amounts[0])), body: target.body.replaceAll(inr(old), inr(amounts[0])), changed: `Amount changed from ${inr(old)} to ${inr(amounts[0])}` });
      said.push(`${target.kind === 'claim_money' ? 'Claim' : 'Use'} ${inr(amounts[0])} instead of ${inr(old)}.`);
    }
  }
  // “Ask Stores first”
  const teams = Object.entries(company().teams), team = teams.find(([t, p]) => n.includes(t.toLowerCase()) || n.includes(p.split(' ')[0].toLowerCase()));
  if (team && /\b(ask|check with|check from|confirm|talk|call|pooch\w*|puch\w*|puc?ho|baat)\b/.test(n)) {
    later();
    list.unshift({ from: null, kind: 'ask_colleague', title: `Ask ${team[0]} (${team[1]})`, amount: 0, to: team[0], subject: `${item.ref}, ${item.party}`, body: `Dear ${team[1].split(' ')[0]},\n\nBefore we decide on ${item.ref} from ${item.party}, please help us:\n\n${question(note, team[0], team[1])}\n\nWhat we found so far: ${item.finding?.finding ?? item.headline}\n\nRegards,\nAccounts team, ${company().name}`, when: 'now', changed: 'New' });
    said.push(`Ask ${team[1]} in ${team[0]} first. The rest waits for the answer.`);
  } else if (/\b(hold|wait|pause|stop|rok\w*|ruk\w*|baad me\w*|later|dont pay|do not pay|not pay|pay mat|payment mat)\b/.test(n)) {
    const until = note.match(/\b(?:until|till|tak|by)\s+([^.,;]{3,40})/i)?.[1] ?? note.match(/([^.,;]{3,25}?)\s+tak\b/i)?.[1];
    later();
    list.unshift({ from: null, kind: 'hold', title: `Keep ${item.ref} on hold${until ? ` until ${until.trim()}` : ''}`, amount: 0, to: '', subject: '', body: '', when: 'now', changed: 'New' });
    said.push(`Hold ${item.ref}${until ? ` until ${until.trim()}` : ''}. Nothing else happens for now.`);
  }
  // “Send it to the CFO”
  const boss = cfo();
  if (boss && item.approver !== boss.id && (/\bcfo\b/.test(n) || n.includes(boss.name.split(' ')[0].toLowerCase()))) {
    list.unshift({ from: null, kind: 'cfo_approval', title: `Send to ${boss.name} for approval`, amount: 0, to: '', subject: '', body: '', when: 'now', changed: 'New' });
    said.push(`${boss.name} should decide on this.`);
  }
  // “Add that we need it by Monday”
  const extra = note.match(/\b(?:add|mention|write|tell (?:them|the supplier|supplier|the customer|customer)|say|likh\w*|bol\w*|bata\w*)\b\s*(?:in (?:the )?(?:mail|email|message)\s*)?(?:that|ki|:|,)?\s+(.{6,300})$/i)?.[1];
  const mail = list.find((a) => a.kind === 'claim_money' || a.kind === 'message');
  if (extra && mail && (!team || /\btell (the )?(supplier|customer|them)\b|\b(supplier|customer) ko (bol|bata|likh)/.test(n))) {
    // “credit note 5 January tak chahiye” goes into an English message.
    const line = extra.trim().replace(/^(?:hume?|hamein|humko)?\s*(.{3,60}?)\s+(\d{1,2}\s+[a-z]+|kal|(?:mon|tues|wednes|thurs|fri|satur)day)\s+tak\s+(?:chahiye|bhej\w*.*|de\w*.*)$/i, (_m, what, day) => `we need the ${what} by ${/^kal$/i.test(day) ? 'tomorrow' : day}`).replace(/^./, (c) => c.toUpperCase()).replace(/([^.!?])$/, '$1.');
    mail.body = /\n\nRegards/.test(mail.body) ? mail.body.replace(/\n\nRegards/, `\n\n${line}\n\nRegards`) : `${mail.body}\n\n${line}`;
    mail.changed = [mail.changed, 'One line added to the message'].filter(Boolean).join('. ');
    said.push(`Add to the message to ${item.party}: “${line}”`);
  }
  return { understood: said.join(' '), question: said.length && list.length ? '' : UNCLEAR, actions: said.length ? list : [] };
}

/** Everything a plan must pass before a person sees it, whoever wrote it. */
function check(item: ItemDetail, user: Person, note: string, raw: RawPlan & { workings?: string[] }, by: Plan['by']): Plan {
  const plan: Plan = { note, understood: raw.understood, question: raw.question, actions: raw.actions, dropped: [], then: '', by };
  if (plan.question || !plan.actions.length) return { ...plan, question: plan.question || UNCLEAR, actions: [] };
  const open = item.actions.filter((a) => a.status === 'proposed');
  const off = plan.actions.find((a) => permissions().find((p) => p.key === KIND[a.kind].permission)?.mode === 'off');
  if (off) return { ...plan, question: `I may not do this: ${KIND[off.kind].label.toLowerCase()}. It is switched off on the AI control page.`, actions: [] };
  const numbers = new Numbers();
  numbers.add(JSON.stringify([item.record, { ...item.finding, marks: undefined }, item.steps, item.actions, note]));
  numbers.add(String(item.amount));
  for (const a of plan.actions) if (a.amount >= 100000) numbers.add(note.replace(/(\d+(?:\.\d+)?)\s*(lakh|lac|crore|cr)\b/gi, (_m, v, u) => String(Number(v) * (/^l/i.test(u) ? 1e5 : 1e7))));
  for (const w of raw.workings ?? []) { try { numbers.add(String(sum(w))); } catch { /* not a sum */ } }
  const loose = plan.actions.find((a) => !numbers.has(a.amount));
  if (loose) return { ...plan, question: `I could not trace ${inr(loose.amount)} to a record or to your words. Please tell me the exact amount.`, actions: [] };
  plan.dropped = open.filter((a) => !plan.actions.some((x) => x.from === a.id)).map((a) => a.title);
  const boss = cfo();
  if (boss && user.id !== boss.id) {
    const over = plan.actions.some((a) => a.when === 'now' && a.amount > (user.limit ?? Infinity));
    if (over || plan.actions.some((a) => a.kind === 'cfo_approval')) plan.then = boss.name;
  }
  return plan;
}

export async function guide(id: string, userId: string, note: string, live: boolean): Promise<Plan> {
  const { item, user } = mayGuide(id, userId);
  const model = liveModel();
  let plan = live ? check(item, user, note, await planLive(model, item, note, company().teams), model === 'claude' ? 'ai' : 'qwen') : check(item, user, note, planFromWords(item, note), 'words');
  // The small model sometimes understands an instruction but writes down no steps. The fixed reading helps out.
  if (live && model === 'qwen' && !plan.actions.length) { const plain = check(item, user, note, planFromWords(item, note), 'words'); if (plain.actions.length) plan = plain; }
  setSetting(key(id), plan.question ? null : { ...plan, user: userId });
  audit(user.name, 'Guided the agent', item.ref, note);
  audit(AGENTS[item.job], plan.question ? 'Asked back' : 'Said what it understood', item.ref, plan.question || plan.understood);
  changed(id);
  return plan;
}

export function decidePlan(id: string, userId: string, yes: boolean) {
  const { item, user } = mayGuide(id, userId);
  const plan = getSetting<(Plan & { user: string }) | null>(key(id), null);
  if (!plan || plan.user !== userId) throw new NotAllowed('There is no plan to decide on. Tell the agent again.');
  setSetting(key(id), null);
  if (!yes) { audit(user.name, 'Rejected the plan of the agent', item.ref, plan.understood); changed(id); return; }

  const open = item.actions.filter((a) => a.status === 'proposed');
  if (open.some((a) => !plan.actions.some((x) => x.from === a.id) && !plan.dropped.includes(a.title)) || plan.actions.some((x) => x.from !== null && !open.some((a) => a.id === x.from))) throw new NotAllowed('The item changed in the meantime. Tell the agent again.');
  audit(user.name, 'Approved the plan of the agent', item.ref, plan.understood);
  // The old steps make room for the ones the person approved.
  for (const a of open) if (!plan.actions.some((x) => x.from === a.id && !x.changed)) markAction(a.id, 'skipped', user.name, a.subject, a.body);
  const before = new Set(getItem(id)!.actions.map((a) => a.id));
  for (const x of plan.actions) if (x.from === null || x.changed) { if (x.kind !== 'cfo_approval' || !plan.then) addAction(id, { kind: x.kind, title: x.title, amount: x.amount, to: x.to, subject: x.subject, body: x.body, mode: 'ask', status: 'proposed' }); }
  const added = getItem(id)!.actions.filter((a) => !before.has(a.id)), fresh = plan.actions.filter((x) => (x.from === null || x.changed) && (x.kind !== 'cfo_approval' || !plan.then));
  const actionOf = (x: PlanAction) => (x.from !== null && !x.changed ? open.find((a) => a.id === x.from)! : added[fresh.indexOf(x)]);

  if (plan.then) {
    const boss = cfo()!;
    updateItem(id, { status: 'needs_you', approver: boss.id, note: plan.note });
    audit(AGENTS[item.job], 'Sent for approval', item.ref, `To ${boss.name}`);
    changed(id);
    return;
  }
  const now = plan.actions.filter((x) => x.when === 'now');
  for (const x of now) carryOut(item, actionOf(x), user.name);
  const waits = now.some((x) => x.kind === 'ask_colleague' || x.kind === 'hold') || plan.actions.some((x) => x.when === 'after_reply');
  updateItem(id, { status: waits ? 'waiting' : 'done', decided_by: waits ? '' : user.name, note: plan.note });
  changed(id);
}
