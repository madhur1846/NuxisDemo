import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

// “Tell the agent”: a person changes one step in their own words. No AI here, only the fixed reading.
const out = mkdtempSync(path.join(os.tmpdir(), 'nuxis-out-'));
Object.assign(process.env, { STORE_DIR: mkdtempSync(path.join(os.tmpdir(), 'nuxis-')), OUTBOX_DIR: out, STEP_MS: '0', HOLD_MS: '0', ANTHROPIC_API_KEY: 'none', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' });
const db = await import('../server/db.ts'), worker = await import('../server/worker.ts'), { approve } = await import('../server/actions.ts'), { decidePlan, guide } = await import('../server/guide.ts');
const item = (ref: string) => db.getItem(db.listItems().find((i) => i.ref === ref || i.party === ref)!.id)!;
const step = (ref: string, kind: string) => item(ref).actions.find((a) => a.kind === kind && a.status === 'proposed')!;
const tell = (ref: string, kind: string, note: string, live = false) => { const i = item(ref); return guide(i.id, i.approver, note, live, kind ? step(ref, kind).id : null); };
const fresh = async () => { worker.reset(); worker.setRunning(worker.JOBS, true, 'Test'); for (let i = 0; i < 400 && !db.listItems().every((x) => !['new', 'working'].includes(x.status)); i++) await new Promise((r) => setTimeout(r, 25)); };
after(() => { worker.stopAll(); setTimeout(() => process.exit(), 100).unref(); });
worker.start(); await fresh();

test('half an instruction about money is never carried out', async () => {
  for (const t of ['pay 2 lakh now and rest after credit note', 'stop buying from them', 'only 15 kg', 'why this amount?', 'yes go ahead', 'call the supplier', 'claim 9 lakh', 'make it more polite']) {
    const p = await tell('PRP-1', 'claim_money', t);
    assert.ok(p.question, t); assert.equal(p.actions.length, 0, t);
  }
  const p = await tell('PRP-1', '', 'pay 2 lakh only');
  assert.equal(p.actions.find((a) => a.kind === 'pay_part')!.amount, 200000);
  assert.equal(p.actions.find((a) => a.kind === 'claim_money')!.amount, 4248, 'the claim is not touched');
});

test('one step is changed, the others stay and still need a yes', async () => {
  const id = item('PRP-1').id, claim = step('PRP-1', 'claim_money');
  const p = await tell('PRP-1', 'claim_money', 'claim 10% less');
  assert.equal(p.actions.length, 1); assert.equal(p.actions[0].amount, 3823); assert.match(p.actions[0].body, /₹3,823/); assert.doesNotMatch(p.actions[0].body, /₹4,248/);
  assert.match(p.warn.join(), /₹425 less/);
  decidePlan(id, 'rohan', true);
  const now = item('PRP-1');
  assert.equal(now.status, 'needs_you');
  assert.deepEqual(now.actions.map((a) => [a.kind, a.status]), [['pay_part', 'proposed'], ['claim_money', 'done'], ['ims_list', 'proposed']]);
  assert.equal(now.actions[1].id, claim.id);
  const sent = readdirSync(path.join(out, 'messages')).map((f) => readFileSync(path.join(out, 'messages', f), 'utf8'));
  assert.ok(sent.some((t) => /credit note for ₹3,823/.test(t)));
  await assert.rejects(guide(id, 'rohan', 'hold it', false, claim.id), /already decided/);
});

test('a step that waits is not approved with the rest', async () => {
  await fresh();
  const id = item('PRP-1').id;
  await tell('PRP-1', 'claim_money', 'Quality se pucho ki 20 kg use ho sakta hai kya'); decidePlan(id, 'rohan', true);
  assert.equal(item('PRP-1').status, 'needs_you');
  assert.match(step('PRP-1', 'claim_money').held!, /Quality se pucho/);
  approve(id, 'rohan', {});
  assert.equal(item('PRP-1').status, 'waiting');
  assert.deepEqual(item('PRP-1').actions.filter((a) => a.status === 'proposed').map((a) => a.kind), ['claim_money']);
  approve(id, 'rohan', {}, [step('PRP-1', 'claim_money').id]);
  assert.equal(item('PRP-1').status, 'done');
  assert.equal(db.checkAudit().ok, true);
});

test('when the payment waits, the message no longer promises it', async () => {
  await fresh();
  const p = await tell('PRP-1', 'pay_part', 'hold payment until credit note comes');
  assert.deepEqual(p.actions.map((a) => [a.kind, a.when]), [['hold', 'now'], ['pay_part', 'after_reply'], ['claim_money', 'open']]);
  decidePlan(item('PRP-1').id, 'rohan', true);
  assert.match(step('PRP-1', 'claim_money').body, /The payment waits for now\./);
  assert.doesNotMatch(step('PRP-1', 'claim_money').body, /moving ahead/);
  // For the whole bill only the payment waits, the claim still goes out.
  const whole = await tell('PF-1', '', 'hold the payment until Purchase answers');
  assert.equal(whole.actions.find((a) => a.kind === 'message')!.when, 'now');
  assert.match(whole.actions.find((a) => a.kind === 'message')!.body, /not been approved yet\. The payment waits for now\./);
});

test('leave out, and a changed title keeps its line', async () => {
  await fresh();
  const i = item('PRP-1'), pay = step('PRP-1', 'pay_part'), line = i.finding!.lines.findIndex((l) => l.does === pay.title);
  await tell('PRP-1', 'pay_part', 'pay 2,00,000'); decidePlan(i.id, 'rohan', true);
  const now = item('PRP-1'); assert.equal(now.actions.find((a) => a.id === pay.id)!.title, 'Pay ₹2,00,000 now');
  if (line >= 0) assert.equal(now.finding!.lines[line].does, 'Pay ₹2,00,000 now');
  const p = await tell('RCPT-1', 'claim_money', 'leave it out');
  assert.equal(p.question, ''); assert.equal(p.dropped.length, 1); assert.match(p.warn.join(), /₹23,600 will not be claimed/);
  decidePlan(item('RCPT-1').id, 'meera', true);
  assert.equal(item('RCPT-1').actions.filter((a) => a.status === 'skipped').length, 1);
  assert.equal(item('RCPT-1').status, 'needs_you');
});

test('without internet the fixed reading takes over and says so', async () => {
  await fresh();
  const p = await tell('PO-4', 'change_record', 'wait until Friday', true);
  assert.equal(p.by, 'words'); assert.ok(p.offline); assert.equal(p.actions[0].when, 'after_reply');
});
