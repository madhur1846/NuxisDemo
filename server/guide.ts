// A person tells the agent in their own words what to do. The agent first says what it understood. It acts only after a yes.
import { addAction, audit, changeAction, getItem, getSetting, heldKey, markAction, setSetting, updateItem } from './db.ts';
import { company, people } from './data.ts';
import { KIND, permissions } from './permissions.ts';
import { NotAllowed, carryOut } from './actions.ts';
import { inr } from './rules.ts';
import { changed } from './events.ts';
import { Numbers, sum } from './agent/tools.ts';
import { explain, liveModel, planLive, type RawPlan } from './agent/live.ts';
import { UNCLEAR, boss as cfo, isMail, isPayment, keep, planFromWords } from './words.ts';
import { AGENTS } from '../shared/systems.ts';
import type { ItemDetail, Person, Plan, PlanAction } from '../shared/types.ts';

const key = (id: string) => `plan:${id}`;

function mayGuide(id: string, userId: string) {
  const item = getItem(id), user = people().find((p) => p.id === userId);
  if (!item || !user) throw new NotAllowed('Item or person not found.');
  if (!['needs_you', 'sent_back', 'waiting'].includes(item.status) || !item.approver) throw new NotAllowed('This item is not waiting for approval.');
  if (item.approver !== user.id) throw new NotAllowed(`This one is for ${people().find((p) => p.id === item.approver)?.name}.`);
  return { item, user };
}

/** A message must not promise a payment that the plan no longer makes. This corrects every open message of the item. */
function align(item: ItemDetail, plan: Plan) {
  const open = item.actions.filter((a) => a.status === 'proposed');
  for (const pay of open.filter(isPayment)) {
    const mine = plan.actions.find((a) => a.from === pay.id);
    if (!mine && plan.only !== null && plan.only !== pay.id) continue;
    const text = !mine || mine.when === 'after_reply' ? 'The payment waits for now.' : mine.amount !== pay.amount ? `We are paying ${inr(mine.amount)} now.` : '';
    if (!text) continue;
    for (const m of open.filter((a) => ['message', 'claim_money'].includes(a.kind) && a.body)) {
      const at = plan.actions.find((a) => a.from === m.id) ?? (plan.only === null ? undefined : keep(m, 'open'));
      if (!at || at.when === 'after_reply') continue;
      const body = at.body.split('\n').map((row) => row.replace(/[^.]*(?:\.\d+[^.]*)*(?:\.|$)/g, (s) => {
        if (!/\b(payment|paying)\b/i.test(s) || !(s.includes(inr(pay.amount)) || /on schedule|moving ahead|released for payment/i.test(s)) || s.includes(text)) return s;
        return ` ${/, so we are/i.test(s) ? `${s.split(/, so we are/i)[0].trim()}. ` : ''}${text}`;
      }).trim()).join('\n');
      if (body === at.body) continue;
      at.body = body; at.changed = [at.changed, 'The line about the payment was corrected'].filter(Boolean).join('. ');
      if (!plan.actions.includes(at)) plan.actions.push(at);
    }
  }
}

/** Everything a plan must pass before a person sees it, whoever wrote it. */
function check(item: ItemDetail, user: Person, note: string, raw: RawPlan & { workings?: string[] }, by: Plan['by'], only: number | null): Plan {
  const plan: Plan = { note, understood: raw.understood, question: raw.question, actions: raw.actions, dropped: [], then: '', by, warn: [...(raw.warn ?? [])], only, offline: '' };
  // No steps left can be what the person wanted. A small model that writes nothing down did not understand it.
  if (plan.question || (!plan.actions.length && (by === 'qwen' || !raw.understood))) return { ...plan, question: plan.question || UNCLEAR, actions: [] };
  const all = item.actions.filter((a) => a.status === 'proposed'), open = only === null ? all : all.filter((a) => a.id === only);
  // Another step may only get corrected words. Its money and its approval stay as they are.
  plan.actions = plan.actions.flatMap((a) => { const old = all.find((x) => x.id === a.from); return !old || open.includes(old) ? [a] : a.body.trim() === old.body.trim() ? [] : [{ ...keep(old, 'open'), subject: a.subject, body: a.body, changed: a.changed || 'Message corrected' }]; });
  const ask = (question: string): Plan => ({ ...plan, question, actions: [] });
  const off = plan.actions.find((a) => permissions().find((p) => p.key === KIND[a.kind].permission)?.mode === 'off');
  if (off) return { ...plan, question: `I may not do this: ${KIND[off.kind].label.toLowerCase()}. It is switched off on the AI control page.`, actions: [] };
  const numbers = new Numbers();
  numbers.add(JSON.stringify([item.record, { ...item.finding, marks: undefined }, item.steps, item.actions, note]));
  numbers.add(String(item.amount));
  for (const a of plan.actions) if (a.amount >= 100000) numbers.add(note.replace(/(\d+(?:\.\d+)?)\s*(lakh|lac|crore|cr)\b/gi, (_m, v, u) => String(Number(v) * (/^l/i.test(u) ? 1e5 : 1e7))));
  for (const w of raw.workings ?? []) { try { numbers.add(String(sum(w))); } catch { /* not a sum */ } }
  const loose = plan.actions.find((a) => !numbers.has(a.amount));
  if (loose) return ask(`I could not trace ${inr(loose.amount)} to a record or to your words. Please tell me the exact amount.`);
  for (const a of plan.actions.filter((x) => x.changed)) {
    for (const m of `${a.title} ${a.subject} ${a.body}`.matchAll(/₹\s?([\d,]+(?:\.\d+)?)/g)) if (!numbers.has(Number(m[1].replace(/,/g, ''))) && !byRule(a, m[1])) return ask(`I could not trace ₹${m[1]} in the message to a record or to your words. Please tell me the exact amount.`);
    if (isMail(a.kind) && a.to && !(a.to in company().teams) && !JSON.stringify([item.record, item.steps, item.actions, note]).includes(a.to)) return ask(`I have no record of the address ${a.to}. Who should get the message?`);
    const old = open.find((x) => x.id === a.from);
    if (!old || old.amount === a.amount || !old.amount) continue;
    if (['pay_part', 'claim_money'].includes(a.kind) && item.amount > 0 && a.amount > item.amount) return ask(`${inr(a.amount)} is more than the whole ${item.job === 'payments' ? 'deduction' : 'amount'} of ${inr(item.amount)}. Please check the number.`);
    const gap = Math.abs(old.amount - a.amount), low = a.amount < old.amount;
    plan.warn.push(a.kind === 'claim_money' ? (low ? `The papers show ${inr(old.amount)}. You claim ${inr(gap)} less.` : `The papers prove only ${inr(old.amount)}. For the other ${inr(gap)} there is no proof here.`) : a.kind === 'pay_part' ? `The papers show ${inr(old.amount)} to pay. You pay ${inr(gap)} ${low ? 'less' : 'more'}.` : `This was ${inr(old.amount)} before.`);
    if (a.body && [...a.body.matchAll(/₹\s?[\d,]+/g)].some((m) => m[0].replace(/,$/, '') !== inr(a.amount))) plan.warn.push('The message still explains the old calculation. Read it before you approve.');
  }
  plan.dropped = open.filter((a) => !plan.actions.some((x) => x.from === a.id)).map((a) => a.title);
  align(item, plan);
  const boss = cfo();
  if (boss && user.id !== boss.id) {
    const over = plan.actions.some((a) => a.when === 'now' && a.amount > (user.limit ?? Infinity));
    if (over || plan.actions.some((a) => a.kind === 'cfo_approval')) plan.then = boss.name;
  }
  return plan;
}

/** Amounts before GST in a message are worked out from the total by the software. */
const byRule = (a: PlanAction, text: string) => Math.abs(Number(text.replace(/,/g, '')) * 1.18 - a.amount) < 1.5;

export async function guide(id: string, userId: string, note: string, live: boolean, only: number | null = null): Promise<Plan> {
  const { item, user } = mayGuide(id, userId);
  if (only !== null && !item.actions.some((a) => a.id === only && a.status === 'proposed')) throw new NotAllowed('This step is already decided.');
  const model = liveModel(), scoped = only === null ? item : { ...item, actions: item.actions.filter((a) => a.id === only) };
  const free = () => check(item, user, note, planFromWords(scoped, note, user.name, only !== null), 'words', only);
  let plan: Plan;
  if (!live) plan = free();
  else {
    try { plan = check(item, user, note, await planLive(model, item, note, company().teams, only), model === 'claude' ? 'ai' : 'qwen', only); }
    // Without internet or credit the fixed reading still works.
    catch (e) { plan = { ...free(), offline: explain(e, model) }; }
  }
  // The small model sometimes understands an instruction but writes down no steps. The fixed reading helps out.
  if (live && model === 'qwen' && !plan.actions.length) { const plain = free(); if (plain.actions.length) plan = plain; }
  if (!plan.question && plan.then && only !== null && item.actions.filter((a) => a.status === 'proposed').length > 1) plan.warn.push(`${plan.then} gets the whole item with all its open steps, not only this one.`);
  setSetting(key(id), plan.question ? null : { ...plan, user: userId });
  audit(user.name, 'Told the agent', item.ref, only === null ? note : `${item.actions.find((a) => a.id === only)!.title}: ${note}`);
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

  const all = item.actions.filter((a) => a.status === 'proposed'), open = plan.only === null ? all : all.filter((a) => a.id === plan.only);
  if (open.some((a) => !plan.actions.some((x) => x.from === a.id) && !plan.dropped.includes(a.title)) || (plan.only !== null && !open.length) || plan.actions.some((x) => x.from !== null && !all.some((a) => a.id === x.from))) throw new NotAllowed('The item changed in the meantime. Tell the agent again.');
  audit(user.name, 'Approved the plan of the agent', item.ref, plan.understood);
  for (const a of open) if (!plan.actions.some((x) => x.from === a.id)) { markAction(a.id, 'skipped', user.name, a.subject, a.body); audit(user.name, 'Left out', item.ref, a.title); }
  const ids = plan.actions.map((x) => {
    if (x.kind === 'cfo_approval' && x.from === null && plan.then) return 0;
    if (x.from === null) { addAction(id, { kind: x.kind, title: x.title, amount: x.amount, to: x.to, subject: x.subject, body: x.body, mode: 'ask', status: 'proposed' }); return getItem(id)!.actions.at(-1)!.id; }
    if (x.changed) { const old = all.find((a) => a.id === x.from)!; changeAction(id, old, x); audit(AGENTS[item.job], 'Changed a step', item.ref, `${old.title}: ${x.changed}`); }
    return x.from;
  });
  const now = getItem(id)!;

  if (plan.then) {
    updateItem(id, { status: 'needs_you', approver: cfo()!.id, note: plan.note });
    audit(AGENTS[item.job], 'Sent for approval', item.ref, `To ${cfo()!.name}`);
    changed(id);
    return;
  }
  const held = getSetting<Record<string, string>>(heldKey(id), {});
  plan.actions.forEach((x, i) => {
    if (x.when === 'after_reply') held[ids[i]] = plan.note;
    else if (x.when === 'now') { delete held[ids[i]]; carryOut(now, now.actions.find((a) => a.id === ids[i])!, user.name); }
  });
  setSetting(heldKey(id), held);
  // Steps nobody spoke about still need their own yes.
  const left = getItem(id)!.actions.filter((a) => a.status === 'proposed'), waits = left.length > 0 || plan.actions.some((x) => x.when === 'now' && ['ask_colleague', 'hold'].includes(x.kind));
  updateItem(id, left.some((a) => !a.held) ? { status: 'needs_you' } : { status: waits ? 'waiting' : 'done', decided_by: waits ? '' : user.name, note: plan.note });
  changed(id);
}
