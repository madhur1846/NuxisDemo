// “Tell the agent”: Claude reads any sentence and tries plans, the buttons need no AI. A stand-in plays Claude here, so nothing is paid.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';

type Call = { name: string; input: Record<string, unknown> };
/** What the stand-in answers, one entry for each request. "fail" is a broken connection. */
let script: (Call[] | 'fail')[] = [], requests: { messages: { role: string; content: unknown }[]; tools: { name: string }[]; system: string }[] = [];
const mock = createServer((req, res) => {
  let body = ''; req.on('data', (x) => { body += x; }); req.on('end', () => {
    requests.push(JSON.parse(body)); const now = script.shift() ?? 'fail';
    if (now === 'fail') { res.writeHead(400, { 'content-type': 'application/json' }); return void res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'no' } })); }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 100 }, content: now.map((c, i) => ({ type: 'tool_use', id: `t${requests.length}${i}`, ...c })) }));
  });
});
await new Promise<void>((r) => { mock.listen(0, '127.0.0.1', r); });
const dir = mkdtempSync(path.join(tmpdir(), 'nuxis-t-'));
Object.assign(process.env, { STORE_DIR: path.join(dir, 's'), OUTBOX_DIR: path.join(dir, 'o'), ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: `http://127.0.0.1:${(mock.address() as { port: number }).port}`, DATA_DIR: 'data' });
after(() => mock.close());
const K = await import('../server/purchase/desk.ts'), G = await import('../server/purchase/guide.ts');
const { letIn } = await import('../server/purchase/outside.ts');
const { ledgers } = await import('../server/purchase/engine.ts');

let d = K.theDesk();
const settle = () => { let n = 0; while (K.busy(d) && n++ < 500) K.tick(d); assert.ok(n < 500, 'the agents come to rest'); };
const tape = () => d.work.find((w) => w.part === 'FT-08')!, plan = () => tape().ways[tape().pick];
beforeEach(() => { K.resetDesk(); d = K.theDesk(); letIn('mail', 'arun', d); settle(); script = []; requests = []; });
const choose = (wait: number, cost: number | null, from = '', user = 'arun') => G.guideWork(tape().id, user, 'buttons', '', false, { wait, cost, from });
const say = (note: string, ...s: typeof script) => { script = s; requests = []; return G.guideWork(tape().id, 'arun', note, '', true); };
const ways = { try_plan: (input: Record<string, unknown>): Call => ({ name: 'try_plan', input }), show: (input: Record<string, unknown>): Call => ({ name: 'show_plan', input }) };
const result = (n: number) => JSON.stringify(requests[n].messages.at(-1));

test('later without extra cost: four working days are enough, by hand and by the plan', async () => {
  const a = await choose(4, 0), late = a.way!.chosen[0].late!;
  assert.equal(a.question, ''); assert.equal(a.way!.cost, 0); assert.ok(a.way!.covers); assert.equal(a.way!.buy, 0);
  assert.deepEqual(late.map((x) => [x.customer, x.qty, x.promised, x.made, x.days]), [['Apex Motors', 8000, '2026-12-30', '2027-01-04', 4], ['Apex Motors', 8000, '2026-12-31', '2027-01-05', 4], ['Apex Motors', 8000, '2027-01-01', '2027-01-06', 4]]);
  assert.equal(a.then, 'Meera Iyer', 'a late customer is a decision of the CFO');
});

test('later: too few days are refused with the shortest delay that works, and without a delay nothing changes', async () => {
  const a = await choose(2, 0); assert.match(a.question, /not enough without extra cost/); assert.match(a.question, /Apex Motors can wait 4 working days/); assert.equal(a.way, null);
  const b = await choose(0, 0); assert.match(b.question, /works for ₹0 extra if Apex Motors can wait 4 working days/);
  const c = await choose(0, null, 'Orbit Tapes'); assert.ok(c.question || !c.way!.covers || c.way!.chosen.every((x) => x.supplier === 'Orbit Tapes'));
  await assert.rejects(choose(0, null, 'Quickfix Traders'), /may not supply/); assert.match((await choose(0, null)).question, /Choose first/);
});

test('later: Planning is asked, the check adds it up again, the CFO says yes, and only then the days move', async () => {
  const before = JSON.stringify(d.world.plan); await choose(4, 0); assert.equal(JSON.stringify(d.world.plan), before, 'the preview changes nothing');
  G.decideGuide(tape().id, 'arun', true); settle(); assert.equal(JSON.stringify(d.world.plan), before);
  const w = tape(); assert.equal(w.status, 'needs_you'); assert.equal(w.approver, 'meera'); assert.ok(w.checks!.list.every((c) => c.ok)); assert.ok(w.checks!.list.some((c) => c.text === 'Goods are late only as much as you allowed'));
  assert.ok(d.messages.some((m) => m.work === w.id && m.with === 'Planning' && /tell Apex Motors/.test(m.text)));
  assert.throws(() => K.approveWork(w.id, 'arun'), /Meera/); K.approveWork(w.id, 'meera'); settle();
  assert.deepEqual(d.world.plan.filter((r) => r.product === 'EM-90').map((r) => r.date).slice(0, 3), ['2027-01-04', '2027-01-05', '2027-01-06']);
  assert.equal(new Set(d.world.plan.map((r) => `${r.line}${r.date}`)).size, d.world.plan.length, 'one product a day on every line');
  assert.ok(!d.world.deliveries.some((x) => x.supplier === 'Eastgate Adhesives'), 'nothing is bought'); const l = ledgers(d.world).find((x) => x.key === 'FT-08|1')!; assert.ok(l.stop < 0 || l.days[l.stop] > '2027-01-08');
});

test('Claude: the sentence from the screen, with its typing mistake, becomes a plan', async () => {
  const a = await say('we can delay for 4 days but dont incrase the cost', [ways.try_plan({ customer_can_wait_days: 4, max_extra_cost: 0 })], [ways.show({ plan: 1, message: 'Apex Motors gets the emblems 4 working days later. It costs nothing extra.' })]);
  assert.equal(a.by, 'ai'); assert.equal(a.near, false); assert.equal(a.way!.cost, 0); assert.match(a.says, /4 working days later/); assert.ok(a.paid > 0);
  assert.deepEqual(a.understood, ['The customer can wait up to 4 working days.', 'It may cost nothing extra.']); assert.equal(a.tried.length, 1); assert.match(result(1), /goods_late/);
  assert.deepEqual(requests[0].tools.map((t) => t.name), ['try_plan', 'show_plan']); assert.match(requests[0].system, /Eastgate Adhesives/);
  G.decideGuide(tape().id, 'arun', true); settle(); assert.equal(tape().approver, 'meera'); assert.equal(plan().cost, 0);
});

test('Claude: when it is not possible, the closest plan is shown and marked as such', async () => {
  const a = await say('2 din late chalega, kharcha nahi badhna chahiye', [ways.try_plan({ customer_can_wait_days: 2, max_extra_cost: 0 })], [ways.try_plan({ customer_can_wait_days: 4, max_extra_cost: 0 })], [ways.show({ plan: 2, exact: true, message: '2 din mein nahi hoga. 4 din chahiye.' })]);
  assert.match(result(1), /not enough/); assert.equal(a.near, true, 'also when Claude calls it exact'); assert.ok(a.way!.covers); assert.deepEqual(a.tried.map((t) => t.ok), [false, true]);
});

test('Claude: made-up numbers, facts and names do not get through', async () => {
  const a = await say('customer can wait a bit', [ways.try_plan({ customer_can_wait_days: 10 })], [ways.show({ plan: 1, message: 'You save ₹77,123.' })]), worst = Math.max(...a.way!.chosen[0].late!.map((x) => x.days));
  assert.equal(a.says, ''); assert.deepEqual(a.understood, [`The customer can wait up to ${worst} working days.`]); assert.equal(a.near, false);
  await say('Eastgate sends it', [ways.try_plan({ supplier_told_me: { supplier: 'Eastgate Adhesives', lots: [{ amount: 9999, leaves: '2026-12-29' }] } }), ways.try_plan({ buy: [{ supplier: 'Nobody Ltd', amount: 5 }] }), ways.try_plan({ buy: [{ supplier: 'Quickfix Traders', amount: 3000 }] }), ways.try_plan({ customer_can_wait_days: -3 })], [ways.show({ plan: 0, question: 'How much does Eastgate send?' })]);
  assert.match(result(1), /did not say this amount/); assert.match(result(1), /no supplier called/); assert.match(result(1), /may not supply/); assert.match(result(1), /does not fit/);
});

test('Claude: a question comes back, and nothing can be approved then', async () => {
  const a = await say('hmm', [ways.show({ plan: 0, question: 'What should be different?' })]); assert.equal(a.question, 'What should be different?'); assert.throws(() => G.decideGuide(tape().id, 'arun', true), /nothing to decide/);
});

test('without Claude the simple sentences and the buttons still work', async () => {
  const a = await say('Buy 2,600 m from Eastgate', 'fail'); assert.equal(a.by, 'words'); assert.ok(a.offline); assert.equal(a.way!.chosen[0].qty, 2600);
  const b = await say('make it so that everybody is happy', 'fail'); assert.match(b.question, /buttons/); assert.ok(b.offline); assert.equal((await choose(4, 0)).way!.cost, 0);
});
