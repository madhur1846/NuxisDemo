// The part that makes the agent work by itself: it takes the next item, checks it, finishes it or hands it over, and goes on.
import { addAction, addStep, audit, clearActions, clearProposed, clearSteps, getItem, getSetting, listItems, setSetting, updateItem, wipe } from './db.ts';
import { unlinkSync } from 'node:fs';
import { company, findRecords, listFiles, safePath, searchPapers, simulatedReplies, table, TABLES, type TableName } from './data.ts';
import { inr, matchBill, qty, toBill, type Match } from './rules.ts';
import { modeFor, rules } from './permissions.ts';
import { approverFor, carryOut } from './actions.ts';
import { imsAction } from './ims.ts';
import { intake } from './intake.ts';
import { changed } from './events.ts';
import { config } from './config.ts';
import { Numbers, runTool, type FinishInput, type ToolRun } from './agent/tools.ts';
import { NAMES, canGoLive, engine, explain, liveModel, modelFor, runLive } from './agent/live.ts';
import { stopQwen } from './agent/local.ts';
import { CASES } from './practice/cases.ts';
import { MARKS } from './practice/marks.ts';
import { billMarks, place } from './marks.ts';
import { add, forget, knownBy, lookAway } from './caught.ts';
import { AGENTS } from '../shared/systems.ts';
import type { ActionKind, Doer, Item, Job, Line, Mark, Row } from '../shared/types.ts';

export const JOBS: Job[] = ['bills', 'payments', 'statements', 'orders'];
const n = (v: string | number | undefined) => Number(v || 0);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let round = 0; // goes up on every reset, so old work stops
class Stopped extends Error {}

export const isPaused = () => getSetting('paused', false);
export const running = (): Record<Job, boolean> => ({ bills: false, payments: false, statements: false, orders: false, ...getSetting('running', {}) });

export function setRunning(jobs: Job[], on: boolean, who: string) {
  setSetting('running', { ...running(), ...Object.fromEntries(jobs.map((j) => [j, on])) });
  if (on) setSetting('paused', false);
  audit(who, on ? 'Started the agent' : 'Stopped the agent', jobs.length === JOBS.length ? 'All agents' : jobs.map((j) => AGENTS[j]).join(', '));
  changed();
}
export function setPaused(on: boolean, who: string) {
  setSetting('paused', on);
  audit(who, on ? 'Paused the agent' : 'Let the agent go on');
  changed();
}

/** Every step passes here. A paused agent stops at its next step and waits. */
async function gate(job: Job, mine: number) {
  while (mine === round && (isPaused() || !running()[job])) await sleep(200);
  if (mine !== round) throw new Stopped();
}

type StepInput = { by: Doer; tool?: string; text: string; detail?: string; file?: string; rows?: Row[] };
interface Work {
  item: Item; mine: number; pace: number; step: (s: StepInput) => Promise<void>;
  /** The places a saved answer will point at. Each one shows up as soon as the agent has seen enough. */
  plan: Mark[];
  /** Marks these places now. The screen turns to the first mistakes, one by one, and stays at each for a moment. */
  point: (marks: Mark[], show?: number) => Promise<void>;
}

function workFor(item: Item, mine: number, pace: number, slow: number): Work {
  const key = practiceKey(item);
  const w: Work = {
    item, mine, pace, plan: [],
    step: async (s) => {
      await gate(item.job, mine);
      lookAway(item.id);
      addStep(item.id, { by: s.by, tool: s.tool ?? '', text: s.text, detail: s.detail ?? '', file: s.file ?? '', rows: s.rows ?? [] });
      const known = w.plan.length ? knownBy(key, item.file, w.plan, getItem(item.id)!.steps) : [];
      for (const m of known) if (m.tone === 'proof') add(item.id, m, false);
      changed(item.id);
      await sleep(s.by === 'rules' ? w.pace : slow);
      await w.point(known);
    },
    point: async (marks, show = 2) => {
      for (const m of marks) {
        await gate(item.job, mine);
        const front = m.tone === 'problem' && show > 0;
        if (!add(item.id, m, front)) continue;
        changed(item.id);
        if (!front) continue;
        show--;
        await sleep(config.stepMs * 2.2);
      }
    },
  };
  return w;
}

interface Outcome { by: Doer; headline: string; finding: string; lines: Line[]; actions: { kind: ActionKind; title: string; amount: number; to?: string; subject?: string; body?: string }[]; sure?: 'high' | 'medium' | 'low'; sure_why?: string; evidence?: { file: string; says: string }[]; marks?: Mark[] }

/** Applies the permissions: does what is allowed alone, and hands the rest to a person. */
function finish(item: Item, o: Outcome) {
  const ims = imsAction(item, o.actions);
  if (ims) o = { ...o, actions: [...o.actions, ims] };
  clearProposed(item.id);
  const finding = { headline: o.headline, finding: o.finding, lines: o.lines, sure: o.sure ?? 'high', sure_why: o.sure_why ?? 'Checked with fixed rules.', evidence: (o.evidence ?? []).map((e) => ({ ...e, file: TABLES[e.file as TableName] ?? e.file })), marks: o.marks ?? [] };
  // If one action needs a person, actions that change money or records wait with it. A question to a colleague can go now.
  const modes = o.actions.map((a) => modeFor(a.kind, a.amount));
  const needs = modes.some((m) => m === 'ask') || o.sure === 'low';
  o.actions.forEach((a, i) => {
    const mode = modes[i] === 'auto' && needs && a.kind !== 'ask_colleague' ? 'ask' : modes[i];
    if (mode !== 'off') addAction(item.id, { kind: a.kind, title: a.title, amount: a.amount, to: a.to ?? '', subject: a.subject ?? '', body: a.body ?? '', mode, status: 'proposed' });
  });
  const full = getItem(item.id)!;
  let asked = false;
  for (const a of full.actions.filter((x) => x.status === 'proposed' && x.mode === 'auto')) { carryOut(item, a, 'Agent'); if (a.kind === 'ask_colleague') asked = true; }
  const nothing = !full.actions.some((a) => a.status !== 'skipped');
  const status = needs || nothing ? 'needs_you' : asked ? 'waiting' : 'done';
  updateItem(item.id, { status, by: o.by, headline: o.headline, finding, approver: status === 'needs_you' ? approverFor(full) : '', decided_by: status === 'done' ? 'Agent' : '' });
  audit(AGENTS[item.job], { done: 'Finished alone', waiting: 'Waiting for a reply', needs_you: 'Sent for approval' }[status], item.ref, o.headline);
}

// ------------------------------------------------------------------ items the fixed rules can finish

const billLines = (r: Row, m: Match): Line[] => [
  { what: 'Quantity', record: `${qty(m.accepted)} ${r.unit} accepted`, found: `${qty(n(r.qty))} ${r.unit} billed`, amount: 0, result: m.accepted === n(r.qty) ? 'Agrees' : m.code === 'SMALL_DIFFERENCE' ? 'Within your limit' : 'Differs' },
  { what: 'Rate', record: `₹${m.expected_rate}`, found: `₹${r.rate}`, amount: 0, result: m.expected_rate === n(r.rate) ? 'Agrees' : 'Differs' },
  { what: 'GST', record: `${m.order?.gst_pct}%`, found: `${r.gst_pct}%`, amount: 0, result: m.order?.gst_pct === r.gst_pct ? 'Agrees' : 'Differs' },
];

async function checkBill(w: Work): Promise<Outcome | null> {
  const record = getItem(w.item.id)!.record, bill = toBill(record);
  const extra = getSetting<Record<string, { rows: Row[]; confirmed: boolean }>>('replies', {})[bill.po];
  const own = company().plants[String(w.item.plant)]?.gstin;
  const m = matchBill(bill, rules(), { ownGstin: own, extraReceipts: extra?.rows, confirmedCount: extra?.confirmed });
  const order = findRecords('purchase_orders', bill.po), ims = findRecords('gst_ims_december', bill.invoice), gst = findRecords('gst_2b_november', bill.invoice);
  await w.step({ by: 'rules', tool: 'open_paper', text: `Getting bill ${bill.invoice}.`, detail: `${qty(bill.qty)} ${record.unit} at ₹${bill.rate}, total ${inr(bill.total)}`, file: w.item.file });
  await w.step({ by: 'rules', tool: 'find_records', text: `Getting order ${bill.po}.`, detail: order[0] ? `${qty(n(order[0].qty))} ${record.unit} at ₹${order[0].rate}` : 'No such order.', file: 'erp/purchase_orders.csv', rows: order });
  if (ims.length) await w.step({ by: 'rules', tool: 'find_records', text: `Looking for bill ${bill.invoice} in GST IMS.`, detail: `It is there, with GST of ${inr(n(ims[0].gst))}. Nobody has acted on it yet.`, file: 'gst/ims_2026-12.csv', rows: ims });
  else await w.step({ by: 'rules', tool: 'find_records', text: `Checking if ${w.item.party} reported the bill for GST.`, detail: gst.length ? 'Yes, it is in GSTR-2B.' : 'No, it is not in GSTR-2B for November.', file: 'gst/gstr2b_2026-11.csv', rows: gst });
  await w.step({ by: 'rules', tool: 'match_bill', text: `Comparing bill ${bill.invoice} with its order and receipt.`, detail: m.text, file: 'erp/goods_receipts.csv', rows: m.receipts });
  const lines = m.order ? billLines(record, m) : [], marks = billMarks(record, w.item.file, m);
  // A saved answer brings its own places. For all others, what the fixed rules see is marked right away.
  if (!w.plan.length) await w.point(place(marks));
  const base = { by: 'rules' as const, lines, evidence: [{ file: 'goods_receipts', says: `${qty(m.accepted)} ${record.unit} accepted for ${bill.po}` }], marks };
  if (['MATCH', 'LATE_RECEIPT', 'SMALL_DIFFERENCE'].includes(m.code))
    return { ...base, headline: { MATCH: 'Everything agrees now.', LATE_RECEIPT: 'The receipt was entered late. It matches now.', SMALL_DIFFERENCE: 'Small weighing difference, within your limit.' }[m.code as 'MATCH']!, finding: m.text + ' The bill goes to your normal payment run.', actions: [{ kind: 'rematch', title: 'Match again and pass to the payment run', amount: bill.total }] };
  if (m.code === 'NO_RECEIPT' && /service/i.test(record.hold_reason)) return null;
  if (m.code === 'NO_RECEIPT' || (m.code === 'SHORT' && !extra?.confirmed)) {
    const none = m.code === 'NO_RECEIPT';
    return { ...base, headline: none ? 'No goods receipt yet. Asked Stores.' : `${qty(bill.qty - m.accepted)} ${record.unit} short. Asked Stores to count again.`, finding: m.text + ' Stores has to say what arrived, so the agent asked them.',
      actions: [{ kind: 'ask_colleague', title: none ? 'Ask Stores if the goods arrived' : 'Ask Stores to confirm the count', amount: 0, to: 'Stores', subject: `Bill ${bill.invoice}`, body: none ? `${w.item.party} billed ${qty(bill.qty)} ${record.unit} on order ${bill.po}, but there is no goods receipt. Did the goods arrive?` : `${w.item.party} billed ${qty(bill.qty)} ${record.unit} on order ${bill.po}. The receipt says ${qty(m.accepted)}. Can you confirm the count?` }] };
  }
  if (m.code === 'SHORT') {
    const email = findRecords('vendors', bill.vendor ?? '')[0]?.email ?? '', gap = bill.qty - m.accepted;
    return { ...base, headline: `${qty(gap)} ${record.unit} never arrived. Pay for ${qty(m.accepted)}.`, finding: `${m.text} Pay ${inr(m.payable)} and ask for a credit note of ${inr(m.difference)}.`,
      actions: [{ kind: 'pay_part', title: `Pay for the ${qty(m.accepted)} ${record.unit} that arrived`, amount: m.payable }, { kind: 'claim_money', title: `Ask ${w.item.party} for a credit note`, amount: m.difference, to: email, subject: `Bill ${bill.invoice}: ${qty(gap)} ${record.unit} short`, body: `Dear ${w.item.party} team,\n\nYour bill ${bill.invoice} is for ${qty(bill.qty)} ${record.unit}. We received ${qty(m.accepted)}, and our stores counted twice.\n\nPlease send a GST credit note for ${inr(m.difference)}.\n\nRegards,\nAccounts team, ${company().name}` }] };
  }
  if (m.code === 'GST_RATE') {
    const email = findRecords('vendors', bill.vendor ?? '')[0]?.email ?? '';
    return { ...base, headline: `Billed ${bill.gst_pct}% GST. The order says ${m.order!.gst_pct}%.`, finding: `${m.text} Quantity and rate are fine. The supplier should send a corrected bill.`,
      actions: [{ kind: 'message', title: `Ask ${w.item.party} for a corrected bill`, amount: 0, to: email, subject: `Bill ${bill.invoice}: GST rate`, body: `Dear ${w.item.party} team,\n\nYour bill ${bill.invoice} charges ${bill.gst_pct}% GST. Our order ${bill.po} has ${m.order!.gst_pct}%.\n\nPlease cancel it and send a corrected bill. Quantity and rate are fine.\n\nRegards,\nAccounts team, ${company().name}` }] };
  }
  return null;
}

async function checkPayment(w: Work): Promise<Outcome | null> {
  const r = getItem(w.item.id)!.record, gap = n(r.billed) - n(r.received), tds = Math.round((n(r.billed) / 1.18) * 0.001);
  const bills = findRecords('customer_invoices', w.item.party);
  await w.step({ by: 'rules', tool: 'find_records', text: `Getting the payment from ${w.item.party}.`, detail: `${inr(n(r.received))} received on ${r.date.split('-').reverse().join('-')}`, file: 'erp/customer_payments.csv', rows: [r] });
  if (bills.length) await w.step({ by: 'rules', tool: 'find_records', text: `Getting our open bills to ${w.item.party}.`, detail: `${bills.length} bills`, file: 'erp/customer_invoices.csv', rows: bills });
  await w.step({ by: 'rules', tool: 'match_receipt', text: `Comparing the money received from ${w.item.party} with our bills.`, detail: gap ? `Billed ${inr(n(r.billed))}, received ${inr(n(r.received))}. ${inr(gap)} less.` : 'Billed and received amounts are the same.', file: 'erp/customer_payments.csv', rows: [r] });
  if (gap && Math.abs(gap - tds) > 1) return null;
  const lines = [{ what: 'Payment', record: inr(n(r.billed)), found: inr(n(r.received)), amount: gap, result: gap ? 'TDS only' : 'Agrees' }];
  return { by: 'rules', lines, headline: gap ? `Paid in full after TDS of ${inr(gap)}.` : 'Paid in full.', finding: gap ? `The difference of ${inr(gap)} is exactly 0.1% TDS on the value before GST. It is a tax credit, not a loss.` : 'The receipt covers the bills completely.', evidence: [{ file: 'customer_payments', says: `${r.payment}, ${r.date}` }],
    actions: [{ kind: 'book_receipt', title: gap ? 'Match the receipt and book the TDS' : 'Match the receipt to the bills', amount: gap }] };
}

async function checkStatement(w: Work): Promise<Outcome | null> {
  const r = getItem(w.item.id)!.record, says = n(r.supplier_says), ours = n(r.our_ledger), gap = says - ours;
  await w.step({ by: 'rules', tool: 'supplier_balance', text: `Getting the statement of ${w.item.party}.`, detail: `Their balance is ${inr(says)}.`, file: r.statement_file || 'erp/vendor_balances.csv', rows: r.statement_file ? [] : [r] });
  await w.step({ by: 'rules', tool: 'compare_balance', text: `Comparing the statement of ${w.item.party} with our ledger.`, detail: gap ? `They say ${inr(says)}. Our ledger says ${inr(ours)}. The difference is ${inr(Math.abs(gap))}.` : `Both say ${inr(says)}.`, file: 'erp/vendor_balances.csv', rows: [r] });
  const lines = [{ what: 'Balance', record: inr(ours), found: inr(says), amount: Math.abs(gap), result: gap ? 'Timing' : 'Agrees' }];
  const confirm = (headline: string, finding: string): Outcome => ({ by: 'rules', headline, finding, lines, evidence: [{ file: 'vendor_balances', says: `${inr(says)} against ${inr(ours)}` }], actions: [{ kind: 'confirm_balance', title: 'Confirm the balance', amount: 0 }] });
  if (!gap) return confirm('Agrees to the rupee.', 'The supplier’s balance and our ledger are the same.');
  const paid = table('bank_payments_sent').find((b) => b.beneficiary === r.vendor && b.date >= r.statement_date && n(b.amount) === gap);
  if (!paid) return null;
  await w.step({ by: 'rules', tool: 'find_records', text: 'Looking for a payment that was on its way.', detail: `${inr(gap)} left our bank on ${paid.date.split('-').reverse().join('-')}, after the statement.`, file: 'bank/payments_sent.csv', rows: [paid] });
  return confirm('Our payment crossed their statement.', `We paid ${inr(gap)} on ${paid.date} (${paid.utr}). It will show on their next statement. Nothing is open.`);
}

async function checkOrder(w: Work): Promise<Outcome | null> {
  const r = getItem(w.item.id)!.record;
  const price = table('price_lists').find((p) => p.vendor === r.vendor && p.item === r.item);
  await w.step({ by: 'rules', tool: 'find_records', text: `Checking the rate on ${r.po} against the price list.`, detail: !price ? 'No price list for this supplier and item.' : n(price.rate) === n(r.rate) ? `₹${r.rate} is the same as ${price.ref}.` : `The order says ₹${r.rate}. ${price.ref} says ₹${price.rate}.`, file: 'erp/price_lists.csv', rows: price ? [price] : [] });
  const plan = table('material_plan').find((p) => p.item === r.item && p.type === 'To order');
  await w.step({ by: 'rules', tool: 'find_records', text: 'Checking the quantity against the material plan.', detail: !plan ? 'This item is not in the plan.' : n(plan.qty) === n(r.qty) ? `The plan needs ${qty(n(r.qty))} ${r.unit}.` : `The plan needs ${qty(n(plan.qty))} ${r.unit}. The order is for ${qty(n(r.qty))}.`, file: 'erp/material_plan.csv', rows: plan ? [plan] : [] });
  const vendor = table('vendors').find((v) => v.vendor === r.vendor);
  const name = r.vendor.split(' ').slice(0, 2).join(' ').toLowerCase();
  const newer = searchPapers(name).filter((p) => /^(mailbox|contracts)/.test(p.path) && `${p.path} ${p.about}`.toLowerCase().includes(name));
  const termsOk = !vendor || !['Micro', 'Small'].includes(vendor.msme) || n(vendor.payment_terms_days) <= rules().msmeDays;
  await w.step({ by: 'rules', tool: 'search_papers', text: 'Looking for emails and contracts that say something else.', detail: newer.length ? `Found ${newer.length}. Someone has to read ${newer.length === 1 ? 'it' : 'them'}.` : 'Nothing newer than the price list.', rows: newer.map((p) => ({ paper: p.path.split('/').at(-1)! })) });
  if (!price || n(price.rate) !== n(r.rate) || !plan || n(plan.qty) !== n(r.qty) || newer.length || !termsOk) return null;
  return { by: 'rules', headline: 'Price, quantity and supplier are right.', finding: 'The rate is the same as the price list, the quantity is what the plan needs, and no email or contract says otherwise. It goes on to your normal approval.',
    lines: [{ what: 'Rate', record: `₹${price.rate}, ${price.ref}`, found: `₹${r.rate}`, amount: 0, result: 'Agrees' }, { what: 'Quantity', record: `${qty(n(plan.qty))} ${r.unit}, ${plan.reference}`, found: `${qty(n(r.qty))} ${r.unit}`, amount: 0, result: 'Agrees' }, { what: 'Emails and contracts', record: 'None newer', found: '', amount: 0, result: 'Fine' }],
    evidence: [{ file: 'price_lists', says: `${price.ref}, ₹${price.rate}` }], actions: [{ kind: 'confirm_order', title: 'Pass the order to normal approval', amount: 0 }] };
}

// ------------------------------------------------------------------ items that need the AI

const practiceKey = (item: Item) => (item.kind === 'statement' ? item.party : item.ref);

/** What a saved case found on one paper, so the screen can show it when the paper is opened. */
const foundOn = (key: string, file: string) => CASES[key]?.finish.evidence.find((e) => e.file === file)?.says ?? MARKS[key]?.find((m) => m.file === file)?.title;

async function investigate(w: Work): Promise<Outcome> {
  const numbers = new Numbers();
  const item = getItem(w.item.id)!;
  numbers.add(JSON.stringify(item.record));
  numbers.add(String(item.amount));
  const model = modelFor(item.id);
  let by: Doer = model === 'claude' ? 'ai' : model ?? 'practice';
  const onStep = (tool: string, run: ToolRun) => w.step({ by, tool, ...run.step! });
  let result: FinishInput | undefined;
  if (model) {
    try {
      result = await runLive(model, item, numbers, onStep, () => gate(item.job, w.mine));
      setSetting('last_error', '');
    } catch (e) {
      if (e instanceof Stopped) throw e;
      const reason = explain(e, model);
      setSetting('last_error', reason);
      audit('System', `${NAMES[model]} could not finish an item`, item.ref, reason);
      if (!CASES[practiceKey(item)]) throw new Error(reason);
      by = 'practice';
      clearSteps(item.id);
      forget(item.id);
      w.plan = place(MARKS[practiceKey(item)] ?? []);
      await w.step({ by: 'practice', text: `${NAMES[model]} could not finish this one. Showing the saved run for this item.`, detail: reason });
    }
  }
  if (!result) {
    const saved = CASES[practiceKey(item)];
    if (!saved) throw new Error('There is no demo answer for this item. Choose Qwen or Claude at the top, then try again.');
    for (const [tool, input] of saved.steps) {
      const run = runTool(tool, input, item, numbers);
      if (run.isError) throw new Error(`Saved run, ${tool}: ${run.content}`);
      await w.step({ by: 'practice', tool, ...run.step!, ...(tool === 'open_paper' && { detail: foundOn(practiceKey(item), run.step!.file) ?? run.step!.detail }) });
    }
    const end = runTool('finish_case', saved.finish, item, numbers);
    if (end.isError) throw new Error(String(end.content));
    result = { ...end.finish!, marks: MARKS[practiceKey(item)] };
  }
  // Claude and Qwen name their places at the end. They come up one by one, before the decision.
  await w.point(place(result.marks ?? []), 4);
  return { by, ...result };
}

const CHECKS: Record<Job, (w: Work) => Promise<Outcome | null>> = { bills: checkBill, payments: checkPayment, statements: checkStatement, orders: checkOrder };

async function workOn(item: Item, mine: number) {
  const t0 = Date.now();
  const again = !!item.note;
  clearSteps(item.id);
  clearProposed(item.id);
  forget(item.id);
  updateItem(item.id, { status: 'working', by: null, headline: '', finding: null });
  changed(item.id);
  // Routine items go fast. Items that need reading go at a pace people can follow.
  const w = workFor(item, mine, config.stepMs * 0.7, config.stepMs);
  if (!modelFor(item.id)) w.plan = place(MARKS[practiceKey(item)] ?? []);
  try {
    const skipRules = item.kind === 'new_bill' || item.kind === 'paid_check' || again;
    const outcome = (skipRules ? null : await CHECKS[item.job](w)) ?? (await investigate(w));
    await gate(item.job, mine);
    updateItem(item.id, { seconds: Math.round((Date.now() - t0) / 100) / 10 });
    if (item.kind === 'new_bill') nameNewBill(item.id, outcome);
    finish(getItem(item.id)!, outcome);
  } catch (e) {
    if (e instanceof Stopped) return;
    updateItem(item.id, { status: 'failed', headline: (e as Error).message, approver: '' });
    audit(AGENTS[item.job], 'Could not finish', item.ref, (e as Error).message);
  }
  changed(item.id);
}

/** A new file has no record yet. Take supplier and amount from the order the agent found. */
function nameNewBill(id: string, o: Outcome) {
  const steps = getItem(id)!.steps, po = steps.flatMap((s) => s.rows).find((r) => r.po)?.po;
  const order = po ? table('purchase_orders').find((x) => x.po === po) : undefined;
  if (order) updateItem(id, { party: order.vendor, plant: n(order.plant), amount: Math.round(n(order.qty) * n(order.rate) * (1 + n(order.gst_pct) / 100)) || o.actions[0]?.amount || 0 });
}

// ------------------------------------------------------------------ replies and the main loop

const replyTimers = new Map<string, number>();
async function checkReplies(mine: number) {
  const { after_seconds, replies } = simulatedReplies();
  for (const item of listItems().filter((i) => i.status === 'waiting' && replies[i.ref])) {
    const since = replyTimers.get(item.id) ?? Date.now();
    replyTimers.set(item.id, since);
    if (Date.now() - since < after_seconds * 1000 || isPaused() || !running()[item.job]) continue;
    replyTimers.delete(item.id);
    const reply = replies[item.ref], record = getItem(item.id)!.record;
    const all = getSetting<Record<string, { rows: Row[]; confirmed: boolean }>>('replies', {});
    const rows = reply.receipt ? [{ receipt: reply.receipt.receipt, po: record.po, arrived: '', entered: company().today, received: String(reply.receipt.received), accepted: String(reply.receipt.accepted), set_aside: '0', note: 'Entered after the agent asked' }] : [];
    setSetting('replies', { ...all, [record.po]: { rows, confirmed: !!reply.confirms_count } });
    audit(reply.from, 'Replied (simulated)', item.ref, reply.text);
    updateItem(item.id, { status: 'new', ord: -2 });
    const t0 = Date.now();
    forget(item.id);
    updateItem(item.id, { status: 'working' });
    addStep(item.id, { by: 'person', tool: 'reply', text: `${reply.from} replied: “${reply.text}”`, detail: 'Simulated reply', file: '', rows: [] });
    changed(item.id);
    await sleep(config.stepMs);
    if (mine !== round) return;
    try {
      const w = workFor(item, mine, config.stepMs * 0.45, config.stepMs * 0.45);
      const outcome = await checkBill(w);
      if (outcome) { updateItem(item.id, { seconds: item.seconds + Math.round((Date.now() - t0) / 100) / 10 }); finish(getItem(item.id)!, outcome); }
    } catch (e) { if (!(e instanceof Stopped)) updateItem(item.id, { status: 'failed', headline: (e as Error).message }); }
    changed(item.id);
  }
}

async function loop(job: Job, mine: number) {
  while (mine === round) {
    if (!isPaused() && running()[job]) {
      const next = listItems().find((i) => i.job === job && i.status === 'new');
      if (next) {
        // A mistake in one item must never stop the agent: the item is marked failed and the agent goes on.
        try { await workOn(next, mine); } catch (e) { console.error('Agent step failed:', (e as Error).message); try { updateItem(next.id, { status: 'failed', headline: (e as Error).message, approver: '' }); changed(next.id); } catch { /* the next round tries again */ } await sleep(1000); continue; }
        // Leave a finished investigation on the screen for a moment before the next one starts.
        const by = getItem(next.id)?.by;
        await sleep(by && by !== 'rules' ? config.holdMs : config.stepMs / 3);
        continue;
      }
    }
    await sleep(300);
  }
}

async function watch(mine: number) {
  while (mine === round) {
    try {
      if (intake()) changed();
      await checkReplies(mine);
    } catch (e) { console.error('Could not read the data folder:', (e as Error).message); }
    await sleep(1500);
  }
}

export function start() {
  const mine = ++round;
  replyTimers.clear();
  // New sample data starts from an empty list. The permissions, the limits and the cost counter stay.
  const version = company().version ?? 1;
  if (listItems().length && getSetting('data_version', 1) !== version) wipe(KEEP);
  setSetting('data_version', version);
  if (!listItems().length) { intake(true); audit('System', 'Loaded the data folder', '', `${listItems().length} items`); }
  // Items that were in progress when the program stopped go back to the list. After a restart the agent waits for a person to start it.
  for (const i of listItems().filter((x) => x.status === 'working')) updateItem(i.id, { status: 'new' });
  setSetting('running', {});
  setSetting('paused', false);
  setSetting('engine', 'saved');
  stopQwen();
  setSetting('live_ids', []);
  JOBS.forEach((j) => void loop(j, mine));
  void watch(mine);
}
export function stopAll() { round++; }

/** Takes away the files the app itself put in the inbox, so the demo starts clean. Files people copied there by hand stay. */
function clearAddedFiles() {
  const samples = new Map(listFiles('try-these').map((f) => [f.name, f.size]));
  const added = new Set(getSetting<string[]>('added_files', []));
  for (const f of listFiles('inbox/bills')) if (added.has(f.name) || samples.get(f.name) === f.size) unlinkSync(safePath(f.path));
}

const KEEP = ['permissions', 'rules', 'usage', 'spend_limit'];
export function reset(keepSettings = true) {
  stopAll();
  clearAddedFiles();
  wipe(keepSettings ? KEEP : []);
  start();
  changed();
}

export function sendBack(id: string, note: string, who: string) {
  const live = !!modelFor(id);
  audit(who, 'Sent back to the agent', getItem(id)?.ref, note);
  if (live) clearProposed(id);
  updateItem(id, { note, status: live ? 'new' : 'sent_back', ord: -3, headline: live ? '' : 'Sent back. The live AI can work on it again with your note.' });
  changed(id);
}

/** Moves an item to the front. An item that was already handled is worked on again from the start. */
export function doNext(id: string, who: string, live = false) {
  const item = getItem(id);
  if (!item || item.status === 'working') return;
  if (item.status !== 'new') { clearActions(id); audit(who, live ? `Asked ${NAMES[liveModel()]} to check it live` : 'Asked the agent to do it again', item.ref); }
  setSetting(`plan:${id}`, null);
  const ids = getSetting<string[]>('live_ids', []).filter((x) => x !== id);
  setSetting('live_ids', live ? [...ids, id] : ids);
  updateItem(id, { ord: Math.min(0, ...listItems().map((i) => i.ord)) - 1, status: 'new', headline: '', finding: null, approver: '', decided_by: '', note: live ? item.note : '' });
  changed(id);
}
