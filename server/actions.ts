// Carries out an action. In this demo that means writing a file to outbox/: nothing leaves this computer.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import { audit, getItem, markAction, updateItem } from './db.ts';
import { people } from './data.ts';
import { KIND } from './permissions.ts';
import { inr } from './rules.ts';
import { changed } from './events.ts';
import { AGENTS } from '../shared/systems.ts';
import type { Action, Item, ItemDetail } from '../shared/types.ts';

const cell = (v: string | number) => {
  let s = String(v);
  if (/^[=+\-@]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function carryOut(item: Item, a: Action, by: string, subject = a.subject, body = a.body) {
  const name = by === 'Agent' ? AGENTS[item.job] : by;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  if (body && ['message', 'claim_money', 'ask_colleague'].includes(a.kind)) {
    const dir = path.join(config.outboxDir, 'messages');
    mkdirSync(dir, { recursive: true });
    const file = `${stamp} ${a.id} ${item.party}`.replace(/[^\w .-]/g, '');
    writeFileSync(path.join(dir, `${file}.txt`), `To: ${a.to}\nSubject: ${subject}\nAbout: ${item.ref}\nApproved by: ${name}\n\n${body}\n`);
  }
  if (a.kind === 'ims_list') {
    mkdirSync(config.outboxDir, { recursive: true });
    const file = path.join(config.outboxDir, 'ims_list.csv');
    if (!existsSync(file)) writeFileSync(file, 'time,bill,supplier,answer,added_by\n');
    appendFileSync(file, [new Date().toISOString(), item.ref, item.party, a.title, name].map(cell).join(',') + '\n');
  } else if (a.kind !== 'message' && a.kind !== 'ask_colleague') {
    mkdirSync(config.outboxDir, { recursive: true });
    const file = path.join(config.outboxDir, 'erp_changes.csv');
    if (!existsSync(file)) writeFileSync(file, 'time,item,party,action,detail,amount,approved_by\n');
    appendFileSync(file, [new Date().toISOString(), item.ref, item.party, KIND[a.kind].label, a.title, a.amount, name].map(cell).join(',') + '\n');
  }
  markAction(a.id, 'done', by, subject, body);
  // The title often repeats the kind of action. Then the company says more.
  const about = a.title === KIND[a.kind].label ? item.party : a.title;
  audit(name, KIND[a.kind].label, item.ref, about + (a.amount ? `, ${inr(a.amount)}` : ''));
}

/** Who decides on this item. Above that person's limit, or when the agent asks for it, it goes to the CFO. */
export function approverFor(item: Pick<ItemDetail, 'job' | 'actions'>): string {
  const all = people();
  const owner = all.find((p) => p.decides.includes(item.job)) ?? all[0];
  const top = Math.max(0, ...item.actions.map((a) => a.amount));
  const cfo = all.find((p) => p.limit === null);
  const tooBig = owner.limit !== null && top > owner.limit;
  return (item.actions.some((a) => a.kind === 'cfo_approval') || tooBig) && cfo ? cfo.id : owner.id;
}

export class NotAllowed extends Error {}

export function approve(id: string, userId: string, edits: Record<string, { subject?: string; body?: string; skip?: boolean }>, only?: number[]) {
  const item = getItem(id), user = people().find((p) => p.id === userId);
  if (!item || !user) throw new NotAllowed('Item or person not found.');
  const all = item.actions.filter((a) => a.status === 'proposed'), ready = all.filter((a) => !a.held), open = only ? all.filter((a) => only.includes(a.id)) : ready.length ? ready : all;
  // An item that waits for an answer can still have steps a person may approve.
  if (!['needs_you', 'sent_back'].includes(item.status) && !(item.status === 'waiting' && open.length)) throw new NotAllowed('This item is not waiting for approval.');
  if (item.approver !== user.id) throw new NotAllowed(`This one is for ${people().find((p) => p.id === item.approver)?.name}.`);
  if (!open.length) throw new NotAllowed('There is nothing to approve here.');
  for (const a of open) {
    const e = edits[a.id] ?? {};
    if (e.skip) { markAction(a.id, 'skipped', user.name, a.subject, a.body); audit(user.name, 'Left out', item.ref, a.title); }
    else carryOut(item, a, user.name, e.subject?.slice(0, 300) ?? a.subject, e.body?.slice(0, 5000) ?? a.body);
  }
  // One step at a time: the item stays open until the last step is decided.
  const left = all.filter((a) => !open.includes(a));
  if (left.length) { if (left.every((a) => a.held)) updateItem(id, { status: 'waiting', note: left[0].held }); return changed(id); }
  updateItem(id, { status: 'done', decided_by: user.name });
  audit(user.name, 'Approved', item.ref, item.headline);
  changed(id);
}
