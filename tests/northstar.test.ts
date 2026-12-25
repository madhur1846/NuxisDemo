// The demo story itself: one supplier email about FT-08, from the first count to the closed case.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, test } from 'node:test';
const dir = mkdtempSync(path.join(tmpdir(), 'nuxis-n-'));
Object.assign(process.env, { STORE_DIR: path.join(dir, 's'), OUTBOX_DIR: path.join(dir, 'o'), ANTHROPIC_API_KEY: 'none', DATA_DIR: 'data' });
const K = await import('../server/purchase/desk.ts');
const { dispatch } = await import('../server/purchase/day.ts');
const { letIn, outsideOf } = await import('../server/purchase/outside.ts');
const { answerPurchase } = await import('../server/purchase/ask.ts');
const { checkAudit, listAudit } = await import('../server/db.ts');
const { ACTS, actOf } = await import('../shared/live.ts');

let d = K.theDesk();
beforeEach(() => { K.resetDesk(); d = K.theDesk(); });
const settle = () => { let n = 0; while (K.busy(d) && n++ < 500) K.tick(d); assert.ok(n < 500, 'the agents come to rest'); };
const go = (...ids: string[]) => { for (const id of ids) { letIn(id, 'arun', d); settle(); } };
const tape = () => d.work.find((w) => w.part === 'FT-08')!;
const approve = () => { const w = tape(); K.approveWork(w.id, w.approver); };
const kinds = () => tape().trail.map((t) => t.kind).join(' ');
const orders = () => d.world.deliveries.filter((x) => x.supplier === 'Eastgate Adhesives').length;

test('the start: a list with a history, the tape waits for the supplier, and nothing moves by itself', () => {
  assert.equal(d.world.day, '2026-12-28'); assert.equal(K.busy(d), false);
  assert.deepEqual([tape().kind, tape().status, tape().supplier], ['confirm', 'waiting', 'Meridian Tapes']);
  const old = d.work.find((w) => w.status === 'done' && w.kind === 'rescue')!; assert.deepEqual(old.trail.map((t) => t.kind), ['order', 'erp', 'accepted', 'arrived', 'quality', 'closed']);
  const before = JSON.stringify(d.work); for (let i = 0; i < 20; i++) K.tick(d); assert.equal(JSON.stringify(d.work), before);
});

test('the numbers of the email: short on 31 Dec, 2,100 m from Eastgate for Rs 37,800, Rs 6,300 more than usual', () => {
  go('mail'); const w = tape(), at = (l: number[]) => l.slice(0, 5).map(Math.round), way = w.ways[w.pick];
  assert.equal(w.status, 'needs_you'); assert.equal(w.approver, 'arun');
  assert.deepEqual(at(w.before!.balance), [900, 900, 1900, -100, -2100]); assert.equal(w.before!.paperStop, -1);
  assert.equal(w.before!.heldUp, 537600); assert.deepEqual([way.buy, way.cost, way.covers], [37800, 6300, true]);
  assert.deepEqual(way.chosen.map((c) => [c.supplier, c.qty]), [['Eastgate Adhesives', 2100]]); assert.deepEqual(at(way.balance), [900, 900, 1900, 2000, 0]);
  assert.match(w.options.find((o) => o.supplier === 'Orbit Tapes')!.why!, /1,050 cheaper.*1 Jan.*100 m are missing/);
  assert.ok(w.options.find((o) => o.supplier === 'Quickfix Traders')!.no); assert.ok(w.checks!.list.every((c) => c.ok)); assert.equal(orders(), 0);
});

test('a yes only sends the order: ERP, supplier, goods and quality each need their own proof', () => {
  go('mail'); approve(); settle(); assert.equal(kinds(), 'order'); assert.equal(tape().status, 'watching');
  const x = d.world.deliveries.find((y) => y.supplier === 'Eastgate Adhesives')!; assert.deepEqual([x.ack, x.confirmed], ['sent', false]);
  assert.throws(() => letIn('accept', 'arun', d), /cannot happen now/);
  go('erp'); assert.equal(kinds(), 'order erp'); assert.equal(x.ack, 'erp'); assert.throws(() => letIn('erp', 'arun', d), /cannot happen now/);
  go('accept'); assert.equal(kinds(), 'order erp accepted'); assert.equal(x.confirmed, true);
  go('day', 'day'); assert.equal(d.world.day, '2026-12-30'); assert.equal(kinds(), 'order erp accepted arrived'); assert.equal(tape().status, 'watching');
  go('day'); assert.equal(kinds(), 'order erp accepted arrived quality closed'); assert.deepEqual([tape().status, tape().closed], ['done', '2026-12-31']); assert.equal(orders(), 0);
});

test('an order that the supplier has not accepted never leaves, and the next day is not offered before that', () => {
  go('mail'); approve(); settle(); const left = (ack: 'sent' | 'erp' | 'accepted') => { const w = structuredClone(d.world), x = w.deliveries.find((y) => y.supplier === 'Eastgate Adhesives')!; x.ack = ack; w.day = '2026-12-29'; dispatch(w); return !!x.sent; };
  assert.deepEqual([left('sent'), left('erp'), left('accepted')], [false, false, true]);
  assert.equal(outsideOf(d).next!.id, 'erp'); assert.throws(() => letIn('day', 'arun', d), /cannot happen now/); go('erp'); assert.equal(outsideOf(d).next!.id, 'accept');
});

test('the same email twice changes nothing', () => {
  go('mail'); approve(); settle(); const all = () => JSON.stringify([d.work.map((w) => [w.status, w.trail, w.ways]), d.world.deliveries, d.world.stock]), before = all();
  go('again'); assert.equal(all(), before); assert.equal(orders(), 1);
});

test('an unclear reply counts nothing, and the agent asks again', () => {
  const asked = () => d.messages.filter((m) => m.work === tape().id && m.side === 'us').length, n = asked(); go('unclear');
  assert.equal(tape().status, 'waiting'); assert.equal(tape().ways.length, 0); assert.equal(asked(), n + 1); assert.equal(d.world.deliveries.filter((x) => x.po === 'PO-2407').length, 1);
  go('mail'); assert.equal(tape().status, 'needs_you');
});

test('only half arrives: the rest is not counted, and the case closes only when all of it has passed', () => {
  go('mail'); approve(); settle(); go('erp', 'accept', 'day', 'less');
  const w = tape(), got = w.trail.filter((t) => t.kind === 'arrived'); assert.deepEqual(got.map((t) => [t.qty, t.less]), [[1050, 1050]]);
  assert.ok(w.steps.some((s) => /1,050 m are missing/.test(s.detail))); assert.notEqual(w.status, 'done');
  go('day'); assert.notEqual(tape().status, 'done'); go('day'); assert.equal(tape().status, 'done'); assert.match(tape().headline, /^2,100 m/);
});

test('goods on hold in quality are not counted, and the case opens again', () => {
  go('mail'); approve(); settle(); go('erp', 'accept', 'day', 'day', 'hold');
  const w = tape(); assert.notEqual(w.status, 'done'); assert.notEqual(w.status, 'watching'); assert.ok(w.before!.balance.some((b) => b < 0)); assert.equal(w.trail.some((t) => t.kind === 'closed'), false);
});

test('the new supplier is late: the old order stays, and a plan with missing pieces goes to the CFO', () => {
  go('mail'); approve(); settle(); go('erp', 'accept', 'late'); const w = tape();
  assert.equal(w.status, 'needs_you'); assert.equal(orders(), 1); assert.equal(w.ways[w.pick].covers, false); assert.notEqual(w.approver, 'arun');
});

test('the demo control offers only what can really happen next', () => {
  assert.equal(outsideOf(d).next!.id, 'mail'); assert.throws(() => letIn('erp', 'arun', d), /cannot happen now/);
  go('mail'); assert.equal(outsideOf(d).next, null); approve(); settle(); assert.equal(outsideOf(d).next!.id, 'erp');
});

test('a simulation says what the problem is and which agent starts, and with hold the agents wait', () => {
  const from = Object.fromEntries(d.work.map((w) => [w.id, w.steps.length])), h = letIn('mail', 'arun', d, true), w = tape(), n = w.steps.length;
  assert.equal(h.bad, true); assert.equal(h.title, '3,000 m of foam tape 0.8 mm come late'); assert.match(h.text, /ordered 6,000 m from Meridian Tapes\. Only 3,000 m leave today\. The other 3,000 m leave on 2 Jan/); assert.equal(h.work, w.id); assert.match(answerPurchase('What is the problem?', { user: 'arun' }, d).text, /come late[\s\S]*not counted yet/);
  assert.equal(h.agent, 'Follow-up agent'); assert.deepEqual(h.from, from); assert.equal(h.held, true); assert.equal(d.on, false); assert.equal(n, from[w.id] + 1);
  d.on = true; settle(); assert.deepEqual([...new Set(tape().steps.slice(h.from[w.id]).map((s) => s.who))], ['Follow-up agent', 'Shortage agent', 'Ordering agent']);
  approve(); settle(); const erp = letIn('erp', 'arun', d, true); assert.deepEqual([erp.bad, erp.held, erp.agent], [false, false, 'Ordering agent']);
});

test('the Live agent page: every logged step has its part, in the order in which it is told', () => {
  go('mail'); approve(); settle(); go('erp', 'accept', 'day', 'day', 'day'); const w = tape(), parts = w.steps.map((s, i) => actOf(s, w.steps.slice(0, i)));
  assert.equal(w.status, 'done'); assert.deepEqual([...new Set(parts)].sort(), [...ACTS].filter((a) => a !== 'orders').sort());
  const of = (a: string) => w.steps.filter((_, i) => parts[i] === a).map((s) => s.text);
  assert.equal(of('ask').length, 4); assert.deepEqual(of('send'), ['Order PO-2502 sent to Eastgate Adhesives', 'The ERP has taken over PO-2502', 'Eastgate Adhesives accepted PO-2502']);
  for (const a of ['email', 'line', 'ways', 'check', 'decide'] as const) assert.ok(parts.indexOf(a) < parts.indexOf('send'), a);
});

test('Ask AI answers from the case, calculates a refusal on a copy, and changes nothing', () => {
  const ask = (q: string) => answerPurchase(q, { user: 'arun' }, d);
  assert.match(ask('What is the problem?').text, /No problem is known yet/);
  go('mail'); const before = JSON.stringify([d.work, d.world]);
  const nobody = ask('what if case agents dont find any solution in this case'); assert.match(nobody.text, /do not invent a plan/); assert.match(nobody.text, /2,100 m stay missing/); assert.match(nobody.text, /Meera Iyer/); assert.equal(nobody.items![0].to, '#/p/live/ways');
  assert.match(ask('What if Eastgate says no?').text, /Buy 2,100 m from Orbit Tapes[\s\S]*₹5,250[\s\S]*100 m still stay missing/);
  assert.match(ask('what if Orbit refuses').text, /Nothing changes/); assert.match(ask('why not quickfix?').text, /Apex Motors has not approved/);
  assert.match(ask('kitna kharcha hoga').text, /₹6,300[\s\S]*₹37,800/); assert.match(ask('Who approves this?').text, /Arun Desai, Purchase head, decides/);
  assert.match(ask('buy 2000 m from orbit').text, /change nothing/); assert.equal(ask('what is the capital of France').known, false);
  assert.equal(JSON.stringify([d.work, d.world]), before);
});

test('the audit log has one line for every step, points to it, and stays sealed', () => {
  const run = `p${d.run}:`, lines = () => listAudit().filter((r) => r.ref!.startsWith(run)).reverse(), steps = () => d.work.flatMap((w) => w.steps.map((s, i) => ({ s, ref: `${run}${w.id}:${i}:${s.day} ${s.at}` })));
  assert.deepEqual(lines().map((r) => r.ref).sort(), steps().map((x) => x.ref).sort()); assert.ok(lines().some((r) => r.who === 'Arun Desai' && r.what === 'Approved'));
  go('mail'); approve(); settle(); go('erp', 'accept', 'day');
  for (const { s, ref } of steps()) { const l = lines().filter((r) => r.ref === ref); assert.equal(l.length, 1, s.text); if (s.who !== 'Person') assert.deepEqual([l[0].who, l[0].what], [s.who, s.text]); }
  assert.equal(lines().filter((r) => r.who === 'Demo control').length, 4); assert.equal(checkAudit().ok, true);
  const old = lines().length; K.resetDesk(); assert.notEqual(K.theDesk().run, d.run); assert.equal(lines().length, old);
});
