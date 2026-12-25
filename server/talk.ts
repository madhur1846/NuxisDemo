// Free answers for the Ask AI panel. They are put together from the records in this app, so they cost nothing and cannot be made up.
import { allActions, getItem, listItems } from './db.ts';
import { company, findRecords, people } from './data.ts';
import { permissions } from './permissions.ts';
import { inr } from './rules.ts';
import { imsRows } from './ims.ts';
import { canGoLive } from './agent/live.ts';
import type { ChatMessage, Item, ItemDetail, Job } from '../shared/types.ts';

export const JOB_NAMES: Record<Job, string> = { bills: 'Supplier bills', payments: 'Customer payments', statements: 'Supplier statements', orders: 'Order checks' };
const label = (i: Item) => (i.kind === 'statement' ? i.party : i.ref);
const open = (i: Item) => ['needs_you', 'sent_back', 'failed'].includes(i.status);
const nameOf = (id: string) => people().find((p) => p.id === id)?.name ?? '';
const bare = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
const say = (text: string, items: Item[] = []): ChatMessage => ({ who: 'agent', by: 'data', known: true, text, items: items.slice(0, 6).map((i) => ({ id: i.id, name: `${label(i)}${i.kind === 'statement' ? '' : `, ${i.party}`}` })) });
const list = (items: Item[]) => items.slice(0, 6).map((i) => `• ${label(i)}: ${i.headline || i.reason}`).join('\n') + (items.length > 6 ? `\nand ${items.length - 6} more.` : '');

function find(question: string, items: Item[]): Item[] {
  const named = (ref: string) => new RegExp(`(?<![a-z0-9])${ref.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join('[^a-z0-9]*')}(?![a-z0-9])`).test(question.toLowerCase());
  const byRef = items.filter((i) => i.kind !== 'statement' && (named(i.ref) || (bare(i.ref).match(/\d{3,}$/)?.[0] ?? '-').length > 2 && new RegExp(`\\b${i.ref.match(/\d{3,}$/)?.[0]}\\b`).test(question)));
  if (byRef.length) return byRef;
  const words = question.toLowerCase().split(/[^a-z]+/);
  return items.filter((i) => { const first = i.party.toLowerCase().split(' ')[0]; return first.length > 3 && words.includes(first); });
}

function aboutItem(i: ItemDetail, q: string): ChatMessage {
  if (!i.finding) return say(`${label(i)} from ${i.party} is ${i.status === 'working' ? 'being checked right now' : 'still in line'}. It is here because: ${i.reason}.`, [i]);
  const todo = i.actions.filter((a) => a.status === 'proposed'), done = i.actions.filter((a) => a.status === 'done');
  const next = todo.length ? `Next step, after ${nameOf(i.approver)} approves:\n${todo.map((a) => `• ${a.title}${a.amount ? `, ${inr(a.amount)}` : ''}`).join('\n')}` : done.length ? `Done:\n${done.map((a) => `• ${a.title}${a.amount ? `, ${inr(a.amount)}` : ''}`).join('\n')}` : '';
  if (/\b(proof|evidence|prove|source|kahan se|saboot|document|paper)/.test(q)) return say(`Proof for ${label(i)}:\n${i.finding.evidence.map((e) => `• ${e.file.split('/').at(-1)}: ${e.says}`).join('\n')}`, [i]);
  if (/\b(who|whose|kaun|kiska|approver)\b/.test(q) && i.approver) return say(`${nameOf(i.approver)} decides on ${label(i)}. ${i.finding.headline}`, [i]);
  if (/\b(how sure|sure|confiden|pakka)/.test(q)) return say(`How sure: ${i.finding.sure}. ${i.finding.sure_why}`, [i]);
  return say(`${i.finding.headline}\n\n${i.finding.finding}\n\n${next}`.trim(), [i]);
}

export function answerFromData(question: string, ctx: { user: string; job: Job; item?: string; plant?: string }): ChatMessage {
  const q = ` ${question.toLowerCase()} `, all = listItems().filter((i) => !ctx.plant || String(i.plant) === ctx.plant), mine = all.filter((i) => i.job === ctx.job), me = people().find((p) => p.id === ctx.user), job = JOB_NAMES[ctx.job];
  const hits = find(question, all);
  if (hits.length === 1) return aboutItem(getItem(hits[0].id)!, q);
  if (hits.length > 1) return say(`${hits.length} items match:\n${list(hits)}`, hits);
  const here = ctx.item ? getItem(ctx.item) : null;
  if (here && (/\b(this|it|yeh?|is(ka|ko|me)?|why|kyu\w*|proof|evidence|next|sure|explain|samjha\w*)\b/.test(q))) return aboutItem(here, q);

  if (/\b(may|allowed|permission|can the agent|can you do|alone|khud)\b/.test(q)) { const p = permissions(); const l = (m: string) => p.filter((x) => x.mode === m).map((x) => `• ${x.label}`).join('\n'); return say(`By itself:\n${l('auto')}\n\nOnly after approval:\n${l('ask')}\n\nNever:\n${l('off')}`); }
  if (/\b(ims|2b|gst (portal|credit)|itc)\b/.test(q)) {
    const rows = imsRows().filter((r) => r.say && all.some((i) => i.id === r.id)), of = (s: string) => rows.filter((r) => r.say === s), item = (id: string) => all.find((i) => i.id === id)!;
    const part = (s: string) => (of(s).length ? `${s}, ${of(s).length}: ${of(s).map((r) => item(r.id).ref).join(', ')}` : '');
    return say(rows.length ? `Suggested answers in GST IMS, for the tax team:\n${['Reject', 'Keep pending', 'Not in IMS', 'Accept'].map(part).filter(Boolean).map((t) => `• ${t}`).join('\n')}\n\nThe GST IMS page has the reason for each bill.` : 'No bill on hold is checked yet, so there is nothing to suggest for GST IMS.', [...of('Reject'), ...of('Keep pending')].map((r) => item(r.id)));
  }
  if (/\b(recover|claim|money back|saved?|bacha\w*|wapas|found)\b/.test(q)) { const ids = new Set(mine.map((i) => i.id)), a = allActions().filter((x) => ids.has(x.item) && x.kind === 'claim_money' && x.status !== 'skipped' && x.amount > 0); const total = a.reduce((t, x) => t + x.amount, 0); return say(total ? `${job}: ${inr(total)} to ask back so far, ${inr(a.filter((x) => x.status === 'done').reduce((t, x) => t + x.amount, 0))} of it approved.` : `${job}: no money to ask back so far.`, mine.filter((i) => a.some((x) => x.item === i.id))); }
  if (/\b(biggest|largest|highest|top|sabse bad\w*)\b/.test(q)) { const l = mine.filter(open).sort((a, b) => b.amount - a.amount).slice(0, 3); return say(l.length ? `The largest open items in ${job}:\n${l.map((i) => `• ${label(i)}, ${inr(i.amount)}: ${i.headline}`).join('\n')}` : `Nothing is open in ${job} right now.`, l); }
  if (/\b(due|urgent|late|first|deadline|pehle|jaldi)\b/.test(q)) { const l = mine.filter((i) => i.due && i.status !== 'done').sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4); return say(l.length ? `Due first in ${job}:\n${l.map((i) => `• ${i.due.split('-').reverse().join('-')}: ${label(i)}, ${i.party}, ${inr(i.amount)}`).join('\n')}` : `No open item in ${job} has a due date.`, l); }
  if (/\b(decision|decide|approve|approval|need\w*|waiting for me|my work|mera|mujhe|karna)\b/.test(q)) { const l = mine.filter((i) => open(i) && i.approver === ctx.user); const other = all.filter((i) => i.job !== ctx.job && open(i) && i.approver === ctx.user).length; return say(l.length ? `${l.length} ${l.length === 1 ? 'item needs' : 'items need'} your approval in ${job}:\n${list(l)}` : `Nothing in ${job} needs ${me?.name ?? 'you'} right now.${other ? ` There ${other === 1 ? 'is 1 item' : `are ${other} items`} for you with the other agents.` : ''}`, l); }
  if (/\b(status|summary|pending|how many|count|today|progress|done|kitn\w*|aaj)\b/.test(q)) { const c = (f: (i: Item) => boolean) => mine.filter(f).length; return say(`${job}: ${mine.length} items. ${c((i) => i.status === 'done' && i.decided_by === 'Agent')} finished by the agent, ${c((i) => i.status === 'done' && i.decided_by !== 'Agent')} approved by people, ${c(open)} need approval, ${c((i) => i.status === 'waiting')} waiting for an answer, ${c((i) => i.status === 'new' || i.status === 'working')} pending.`); }
  const vendor = findRecords('vendors', '').find((v) => { const w = v.vendor.toLowerCase().split(' ')[0]; return w.length > 3 && q.includes(` ${w} `); });
  if (vendor) { const po = findRecords('purchase_orders', vendor.vendor), bills = findRecords('vendor_invoices', vendor.vendor); return say(`${vendor.vendor}, ${vendor.city}. Payment terms ${vendor.payment_terms_days} days${vendor.msme && vendor.msme !== 'No' ? `, ${vendor.msme} enterprise` : ''}. ${po.length} orders and ${bills.length} bills in the ${company().name} export.`); }
  return { who: 'agent', by: 'data', known: false, text: 'I cannot answer this from the records alone. ' + (canGoLive() ? 'Claude can read the papers and answer it.' : 'Choose Qwen or Claude at the top for this question.') };
}
