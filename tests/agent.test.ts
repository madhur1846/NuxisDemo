import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

// A stand-in for the Claude API: it plays back the saved cases as tool calls and checks the shape of each request.
const seen: Record<string, any>[] = [];
let mode: 'ok' | 'refuse' | 'badkey' = 'ok';
let planReply = (_text: string): unknown => ({});
const mock = createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => { raw += d; }).on('end', () => {
    const body = JSON.parse(raw);
    seen.push({ ...body, beta: req.headers['anthropic-beta'], auth: `${req.headers.authorization} ${req.headers['x-api-key']}` });
    const reply = (status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (mode === 'badkey') return reply(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    const base = { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
    if (mode === 'refuse') return reply(200, { ...base, stop_reason: 'refusal', content: [] });
    // A question from the side panel looks something up first. An instruction comes back as a plan in JSON.
    const text = (t: string) => reply(200, { ...base, stop_reason: 'end_turn', content: [{ type: 'text', text: t }] });
    if (body.output_config?.format) return text(JSON.stringify(planReply(JSON.stringify(body.messages))));
    if (!body.tools.some((t: any) => t.name === 'finish_case')) return body.messages.at(-1).role === 'user' && typeof body.messages.at(-1).content === 'string'
      ? reply(200, { ...base, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'toolu_q', name: 'find_records', input: { why: 'Looking.', table: 'vendors', search: 'Pune' } }] }) : text('Because 20 kg failed.');
    const first = JSON.stringify(body.messages[0].content), key = Object.keys(CASES).find((k) => first.includes(k))!;
    const turn = body.messages.filter((m: any) => m.role === 'assistant').length, c = CASES[key], step = c.steps[turn];
    reply(200, { ...base, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `toolu_${turn}`, name: step ? step[0] : 'finish_case', input: step ? step[1] : c.finish }] });
  });
});
await new Promise<void>((r) => { mock.listen(0, '127.0.0.1', r); });
Object.assign(process.env, { STORE_DIR: mkdtempSync(path.join(os.tmpdir(), 'nuxis-')), OUTBOX_DIR: mkdtempSync(path.join(os.tmpdir(), 'nuxis-out-')), STEP_MS: '0', HOLD_MS: '0', ANTHROPIC_API_KEY: 'test-key', QWEN_URL: `http://127.0.0.1:${(mock.address() as { port: number }).port}`, ANTHROPIC_BASE_URL: `http://127.0.0.1:${(mock.address() as { port: number }).port}` });

const { CASES } = await import('../server/practice/cases.ts');
const db = await import('../server/db.ts');
const worker = await import('../server/worker.ts');
const { approve } = await import('../server/actions.ts');
const { setPermission } = await import('../server/permissions.ts');
const { chatLive } = await import('../server/agent/live.ts');
const { decidePlan, guide } = await import('../server/guide.ts');
const { answerFromData } = await import('../server/talk.ts');
const { sum } = await import('../server/agent/tools.ts');
const until = async (ok: () => boolean) => { for (let i = 0; i < 400; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 25)); } throw new Error('Took too long.'); };
const item = (ref: string) => db.getItem(db.listItems().find((i) => i.ref === ref || i.party === ref)!.id)!;
const amounts = (ref: string) => item(ref).actions.map((a) => a.amount);
const settled = () => db.listItems().every((i) => !['new', 'working'].includes(i.status));
after(() => { worker.stopAll(); mock.close(); setTimeout(() => process.exit(), 100).unref(); });

test('with a key, the app still starts on free saved answers', async () => {
  worker.start();
  worker.setRunning(['orders'], true, 'Test');
  await until(() => db.listItems().filter((i) => i.job === 'orders').every((i) => !['new', 'working'].includes(i.status)));
  assert.equal(seen.length, 0);
  assert.equal(item('PO-2').by, 'practice');
  worker.doNext(item('PO-2').id, 'Test', true);
  await until(() => item('PO-2').by === 'ai' && item('PO-2').status === 'needs_you');
  const calls = seen.length;
  assert.ok(calls > 0);
  worker.doNext(item('PO-3').id, 'Test');
  await until(() => item('PO-3').status === 'needs_you');
  assert.equal(seen.length, calls);
});

test('Claude stops at the spending limit', async () => {
  const calls = seen.length;
  db.setSetting('spend_limit', 0.0001);
  worker.doNext(item('PO-2').id, 'Test', true);
  await until(() => item('PO-2').by === 'practice' && item('PO-2').status === 'needs_you');
  assert.equal(seen.length, calls);
  assert.match(item('PO-2').steps.map((s) => s.detail).join(), /reached its limit/);
  db.setSetting('spend_limit', 100);
  worker.reset();
});

test('the live agent works through the whole list', async () => {
  db.setSetting('engine', 'claude');
  worker.setRunning(worker.JOBS, true, 'Test');
  await until(settled);
  assert.deepEqual(db.listItems().filter((i) => i.status === 'failed'), []);
  assert.equal(item('PRP-1').by, 'ai');
  assert.deepEqual(amounts('PRP-1'), [208152, 4248, 0]);
  assert.deepEqual(amounts('PO-28'), [82600, 0]);
  assert.equal(item('SGF-1').by, 'rules');
  assert.equal(item('SGF-1').status, 'done');
  assert.equal(item('CCS-01').status, 'done');
  assert.equal(item('RCPT-1').approver, 'meera');
  assert.equal(item('PO-8').approver, 'meera');
  assert.equal(item('PO-2').approver, 'arun');
});

test('requests to Claude have the right shape', () => {
  const r = seen[0];
  assert.equal(r.model, 'claude-sonnet-5-6');
  assert.equal(r.fallbacks, 'default');
  assert.equal(r.tool_choice, undefined);
  assert.match(String(r.beta), /server-side-fallback-2026-07-01/);
  const withPicture = seen.some((x) => JSON.stringify(x.messages).includes('"type":"image"'));
  assert.ok(withPicture, 'pictures are sent to Claude');
});

test('only the right person can approve, and only once', () => {
  const i = item('PRP-1');
  assert.throws(() => approve(i.id, 'meera', {}), /for Rohan/);
  approve(i.id, 'rohan', {});
  assert.equal(item('PRP-1').status, 'done');
  assert.throws(() => approve(i.id, 'rohan', {}), /not waiting/);
});

test('a permission change takes effect, and the audit log stays intact', async () => {
  setPermission('reject', 'ask');
  worker.doNext(item('CCS-01').id, 'Test');
  await until(() => item('CCS-01').status === 'needs_you');
  assert.throws(() => setPermission('pay', 'auto'));
  assert.equal(db.checkAudit().ok, true);
  db.db.prepare('UPDATE audit SET what = ? WHERE id = (SELECT MAX(id) - 2 FROM audit)').run('changed by hand');
  assert.equal(db.checkAudit().ok, false);
});

test('a send-back with a note is worked on again', async () => {
  const i = item('PF-1');
  worker.sendBack(i.id, 'Ask Purchase first', 'Rohan');
  await until(() => item('PF-1').status === 'needs_you');
  assert.ok(seen.some((x) => JSON.stringify(x.messages[0]).includes('Ask Purchase first')));
});

test('if Claude cannot be reached, the saved answer is shown and labelled', async () => {
  for (const m of ['badkey', 'refuse'] as const) {
    mode = m;
    worker.doNext(item('IWC-1').id, 'Test');
    await until(() => item('IWC-1').status === 'done');
    assert.equal(item('IWC-1').by, 'practice');
    assert.match(item('IWC-1').steps[0].text, /could not finish/i);
  }
  mode = 'ok';
});

test('a question in the side panel looks things up and gets an answer', async () => {
  const text = await chatLive('claude', 'Why?', [{ who: 'me', text: 'Hello' }, { who: 'agent', text: 'Hello.' }], { userName: 'Rohan', jobName: 'Supplier bills', items: db.listItems(), others: '', item: item('PRP-1') });
  assert.equal(text, 'Because 20 kg failed.');
  assert.match(JSON.stringify(seen.at(-1)!.messages.at(-1)), /V-2101/);
  assert.equal(seen.at(-1)!.tools.some((t: any) => t.name === 'finish_case'), false);
});

test('free answers come from the records', () => {
  const ask = (q: string, job: any = 'bills', on?: string) => answerFromData(q, { user: 'rohan', job, item: on });
  assert.match(ask('Why is PRP-1 on hold?').text, /20 kg/);
  assert.match(ask('proof?', 'bills', item('PRP-1').id).text, /QC-027/);
  assert.match(ask('GST IMS mein kya karna hai', 'bills').text, /Reject, 2: .*IWC-2/);
  assert.match(ask('What needs my decision?').text, /need/);
  assert.match(ask('what may the agent do alone?').text, /Never:\n• Send money/);
  assert.match(ask('which bill is due first').text, /Due first/);
  assert.equal(ask('Who won the cricket match?').known, false);
});

test('the agent says what it understood, and acts only after a yes', async () => {
  worker.reset();
  worker.setRunning(worker.JOBS, true, 'Test');
  await until(settled);
  const calls = seen.length, id = item('PRP-1').id;
  await assert.rejects(guide(id, 'meera', 'hold it', false), /for Rohan/);
  assert.match((await guide(id, 'rohan', 'make it nice', false)).question, /did not understand/);
  assert.throws(() => decidePlan(id, 'rohan', true), /no plan/);

  let plan = await guide(id, 'rohan', 'Ask Quality first if the 20 kg can be used', false);
  assert.deepEqual(plan.actions.map((a) => [a.kind, a.when]), [['ask_colleague', 'now'], ['pay_part', 'after_reply'], ['claim_money', 'after_reply'], ['ims_list', 'after_reply']]);
  assert.match(plan.actions[0].body, /Can you tell us if the 20 kg can be used\?/);
  const hinglish = await guide(item('PRP-1').id, 'rohan', 'pehle Quality se poocho if the 20 kg can be used', false);
  assert.match(hinglish.actions[0].body, /Can you tell us if the 20 kg can be used\?/);
  assert.equal(item('PRP-1').actions.length, 3, 'nothing happens before the yes');
  decidePlan(id, 'rohan', false);
  assert.equal(item('PRP-1').status, 'needs_you');
  plan = await guide(id, 'rohan', 'Ask Quality first if the 20 kg can be used', false);
  decidePlan(id, 'rohan', true);
  assert.equal(item('PRP-1').status, 'waiting');
  assert.deepEqual(item('PRP-1').actions.map((a) => a.status).sort(), ['done', 'proposed', 'proposed', 'proposed']);
  approve(id, 'rohan', {});
  assert.equal(item('PRP-1').status, 'done');
  assert.equal(seen.length, calls, 'plain instructions cost nothing');
});

test('a changed amount, a hold and the CFO', async () => {
  const pf = item('PF-1').id;
  const plan = await guide(pf, 'rohan', 'pay only ₹3,50,000', false);
  assert.equal(plan.actions.find((a) => a.kind === 'pay_part')!.amount, 350000);
  assert.equal((await guide(pf, 'rohan', 'isko 2 January tak rok do', false)).actions[0].kind, 'hold');
  const both = await guide(item('SNP-2').status === 'needs_you' ? item('SNP-2').id : item('IWC-2').id, 'rohan', 'ask Quality first, and tell the supplier we need the credit note by 5 January', false);
  assert.equal(both.actions[0].kind, 'ask_colleague');
  assert.match(both.actions.find((a) => a.kind === 'message' || a.kind === 'claim_money')!.body, /We need the credit note by 5 January\./);
  const mixed = await guide(item('IWC-2').id, 'rohan', 'pehle Quality se confirm karo, aur supplier ko bolo credit note 5 January tak chahiye', false);
  assert.match(mixed.actions[0].body, /help us:\n\nPlease check this and tell us if you agree\./);
  assert.match(mixed.actions.find((a) => a.kind === 'message' || a.kind === 'claim_money')!.body, /We need the credit note by 5 January\./);
  assert.equal((await guide(pf, 'rohan', 'send to CFO', false)).then, 'Meera Iyer');
  decidePlan(pf, 'rohan', true);
  assert.equal(item('PF-1').approver, 'meera');
  assert.equal(item('PF-1').actions.find((a) => a.kind === 'pay_part')!.status, 'proposed');
  approve(pf, 'meera', {});
});

test('a plan from Claude is checked before a person sees it', async () => {
  const i = item('IWC-2'), a = i.actions[0];
  const good = { from: a.id, kind: a.kind, title: a.title, amount: a.amount, to: a.to, subject: a.subject, body: a.body, when: 'now', changed: '' };
  planReply = () => ({ understood: 'Send it.', question: '', actions: [good, { ...good, from: 0, kind: 'pay_part', title: 'Pay', amount: 777777, body: '' }], workings: [] });
  assert.match((await guide(i.id, 'rohan', 'do it', true)).question, /7,77,777/);
  planReply = () => ({ understood: 'Send it.', question: '', actions: [good], workings: [] });
  const plan = await guide(i.id, 'rohan', 'do it', true);
  assert.equal(plan.by, 'ai');
  assert.equal(plan.actions[0].changed, '');
  assert.equal(seen.at(-1)!.output_config.format.type, 'json_schema');
  decidePlan(i.id, 'rohan', true);
  assert.equal(item('IWC-2').actions[0].status, 'done');
  assert.equal(db.checkAudit().ok, true);
});

test('with Qwen chosen, nothing goes to Claude and nothing is charged', async () => {
  db.setSetting('engine', 'qwen');
  const from = seen.length, cost = db.getSetting('usage', { cost: 0 }).cost;
  worker.doNext(item('PO-2').id, 'Test', true);
  await until(() => item('PO-2').by === 'qwen' && item('PO-2').status === 'needs_you');
  await chatLive('qwen', 'Why?', [], { userName: 'Rohan', jobName: 'Supplier bills', items: [], others: '', item: null });
  const sent = seen.slice(from);
  assert.ok(sent.length > 2);
  for (const r of sent) { assert.match(r.model, /Qwen/); assert.match(r.auth, /local/); assert.doesNotMatch(r.auth, /test-key/); assert.equal(r.fallbacks, undefined); assert.equal(r.beta, undefined); }
  assert.equal(db.getSetting('usage', { cost: 0 }).cost, cost);
  const id = item('PO-2').id;
  planReply = () => ({ understood: 'Hold it.', question: 'No action taken yet.', actions: [], workings: [] });
  const helped = await guide(id, 'arun', 'Keep it on hold until Monday', true);
  assert.equal(helped.by, 'words');
  assert.equal(helped.actions[0].kind, 'hold');
  db.setSetting('engine', 'saved');
});

test('sums are arithmetic only', () => {
  assert.equal(sum('980 * 180 * 1.18'), 208152);
  assert.throws(() => sum('process.exit()'));
});

test('every place the agent points at is really on the paper', async () => {
  const { MARKS } = await import('../server/practice/marks.ts');
  const { place } = await import('../server/marks.ts');
  for (const [key, marks] of Object.entries(MARKS)) {
    assert.ok(CASES[key], `${key} has no saved case`);
    const at = marks.map((m) => ({ ...m, file: m.file.replace('inbox/bills/Bill ', 'try-these/Bill ') })), found = place(at);
    assert.equal(found.length, marks.length, `${key}: a paper is missing`);
    marks.forEach((m, i) => { assert.equal(found[i].on, m.on, `${key}: "${m.on}" is not on ${m.file}`); if (/\.jpg$/.test(m.file)) assert.ok(!m.on || found[i].box); });
  }
  // Text that is not there turns into a note above the paper.
  assert.equal(place([{ file: 'vendors', on: 'no such text', tone: 'problem', title: 'x', why: 'y' }])[0].on, '');
});

test('PO-1 does not find PO-10', async () => {
  const { findRecords } = await import('../server/data.ts');
  assert.deepEqual(findRecords('purchase_orders', 'PO-1').map((r) => r.po), ['PO-1']);
});

test('the stages: every step is in one of them, in order, and a second look does not go back', async () => {
  const { stagesOf } = await import('../shared/flow.ts');
  const step = (by: string, tool: string, file = '') => ({ id: 0, n: 0, by, tool, text: '', detail: '', file, rows: [], at: '' }) as any;
  const count = (item: any, steps: any[]) => stagesOf(item, steps).map((s) => `${s.key} ${s.steps.length}`).join(', ');
  const bill = 'inbox/bills/PRP-1 Pune Resins.jpg';
  assert.equal(count({ job: 'bills', kind: 'bill', file: bill }, [step('rules', 'open_paper', bill), step('rules', 'find_records', 'erp/purchase_orders.csv'), step('rules', 'match_bill', 'erp/goods_receipts.csv'), step('practice', 'open_paper', bill), step('practice', 'search_papers'), step('practice', 'open_paper', 'quality/QC-027.jpg'), step('practice', 'calculate')]), 'read 2, match 2, reason 2, sum 1');
  assert.equal(count({ job: 'bills', kind: 'bill', file: bill }, [step('rules', 'open_paper', bill), step('rules', 'match_bill'), step('person', 'reply'), step('rules', 'match_bill')]), 'read 1, match 1, reason 0, sum 0, again 2');
  assert.equal(count({ job: 'bills', kind: 'paid_check', file: '' }, [step('practice', 'search_papers'), step('practice', 'open_paper', 'mailbox/a.eml'), step('practice', 'find_records', 'erp/credit_notes.csv')]), 'read 2, match 1, sum 0');
  assert.equal(count({ job: 'bills', kind: 'paid_check', file: '' }, [step('practice', 'search_papers')]), 'read 1, match 0, sum 0');
  assert.equal(count({ job: 'orders', kind: 'order', file: '' }, [step('rules', 'find_records', 'erp/price_lists.csv'), step('rules', 'find_records', 'erp/material_plan.csv'), step('rules', 'search_papers'), step('practice', 'find_records', 'erp/price_lists.csv'), step('practice', 'calculate')]), 'read 1, match 1, reason 2, sum 1');
});

test('the progress of one item grows with every step and is full only at the end', async () => {
  const { progressOf } = await import('../shared/flow.ts');
  const bill = 'inbox/bills/PRP-1 Pune Resins.jpg', step = (by: string, tool: string, file = '') => ({ by, tool, file }) as any;
  const steps = [step('rules', 'open_paper', bill), step('rules', 'find_records'), step('rules', 'match_bill'), step('practice', 'open_paper', bill), step('practice', 'search_papers'), step('practice', 'calculate'), step('practice', 'open_paper', 'quality/QC-027.jpg'), step('practice', 'calculate')];
  const seen = steps.map((_, i) => progressOf({ job: 'bills', kind: 'bill', file: bill }, steps.slice(0, i + 1)));
  assert.ok(seen.every((v, i) => v < 1 && v >= (seen[i - 1] ?? 0.1)), seen.join(' '));
});

test('every line of a saved answer has a place on a paper, and the groups add up', async () => {
  const { CASES } = await import('../server/practice/cases.ts'), { LINKS } = await import('../server/practice/links.ts'), { MARKS } = await import('../server/practice/marks.ts'), { groupsOf, toneOf } = await import('../shared/lines.ts');
  for (const [key, c] of Object.entries(CASES)) {
    const titles = new Set((MARKS[key] ?? []).map((m) => m.title)), lines = c.finish.lines;
    for (const [what, [places, action]] of Object.entries(LINKS[key] ?? {})) {
      assert.ok(lines.some((l) => l.what === what), `${key}: no line ${what}`);
      for (const p of places) assert.ok(titles.has(p), `${key}, ${what}: no mark ${p}`);
      assert.ok(action === undefined || c.finish.actions[action], `${key}, ${what}: no action ${action}`);
    }
    for (const l of lines) if (toneOf(l.result) !== 'ok') assert.ok(LINKS[key]?.[l.what]?.[0].length, `${key}: ${l.what} leads nowhere`);
  }
  const apex = groupsOf(CASES['RCPT-1'].finish.lines.filter((l) => !l.extra));
  assert.deepEqual(apex.map((g) => [g.result, g.lines, g.amount]), [['Dispute', 4, 100600], ['Ask for proof', 2, 105800], ['Accept', 2, 35400], ['Tax credit', 1, 10000]]);
});

test('one step can be approved alone, and the item closes with the last one', async () => {
  const id = item('RCPT-1').id, open = () => item('RCPT-1').actions.filter((a) => a.status === 'proposed'), n = open().length, one = open().find((a) => a.title.includes('5106'))!;
  assert.throws(() => approve(id, 'rohan', {}, [one.id]), /This one is for/);
  approve(id, 'meera', {}, [one.id]);
  assert.equal(open().length, n - 1);
  assert.equal(item('RCPT-1').status, 'needs_you');
  assert.throws(() => approve(id, 'meera', {}, [one.id]), /nothing to approve/);
  for (const a of open()) approve(id, 'meera', {}, [a.id]);
  assert.equal(item('RCPT-1').status, 'done');
});

test('each deduction has its own step, with the same amount', async () => {
  const { CASES } = await import('../server/practice/cases.ts'), { LINKS } = await import('../server/practice/links.ts'), f = CASES['RCPT-1'].finish;
  const used = f.lines.map((l) => { const a = f.actions[LINKS['RCPT-1'][l.what][1]!]; assert.equal(a.amount, l.amount, l.what); return a.title; });
  assert.equal(new Set(used).size, f.actions.length);
  for (const [k, lines] of Object.entries(LINKS)) for (const [w, l] of Object.entries(lines)) assert.ok(l[2]?.length > 20, `${k}, ${w}: nothing to prove`);
});

test('GST IMS: each checked bill gets an answer, and the agent only writes a list', async () => {
  const { imsRows } = await import('../server/ims.ts'), rows = imsRows(), of = (ref: string) => rows.find((r) => r.id === `bill-${ref}`)!;
  assert.deepEqual(['IWC-2', 'CCS-01', 'BPC-2', 'AR-3'].map((r) => of(r).say), ['Reject', 'Reject', 'Keep pending', 'Not in IMS']);
  assert.equal(of('IWC-2').gst, 45000);
  assert.match(of('CCS-01').why, /CCS\/1/);
  for (const r of rows) assert.ok(!r.say || r.why, `${r.id} has no reason`);
  const { imsAction } = await import('../server/ims.ts');
  assert.equal(imsAction(item('SGF-1'), [{ kind: 'ask_colleague', title: 'Ask Stores', amount: 0 }]), null, 'no answer while Stores has to reply');
  assert.equal(imsAction(item('SGF-1'), [{ kind: 'rematch', title: 'Pass', amount: 318600 }])!.title, 'Put SGF-1 on the GST IMS list as Accept');
  const paid = db.listItems().filter((i) => i.kind !== 'bill').map((i) => i.id);
  assert.ok(!rows.some((r) => paid.includes(r.id)), 'only bills on hold');
});

test('only the wrong part of a deduction counts as disputed', async () => {
  const { CASES } = await import('../server/practice/cases.ts'), { disputedOf } = await import('../shared/lines.ts');
  assert.equal(disputedOf(CASES['RCPT-1'].finish.lines), 100600);
  assert.equal(disputedOf([{ what: 'Payment', record: '', found: '', amount: 4000, result: 'TDS only' }]), 0);
});

test('a mistake is marked while the agent works, and only after it has seen the proof', async () => {
  const { knownBy } = await import('../server/caught.ts'), { place } = await import('../server/marks.ts'), { MARKS } = await import('../server/practice/marks.ts');
  const plan = place(MARKS['PRP-1']), own = item('PRP-1').file, step = (file: string, rows: Record<string, string>[] = []) => ({ file, rows }) as any;
  const receipt = step('erp/goods_receipts.csv', [{ receipt: 'GRN-1', po: 'PO-21', received: '1000', accepted: '980', set_aside: '20' }]);
  const titles = (...steps: any[]) => knownBy('PRP-1', own, plan, steps).map((m) => m.title);
  assert.deepEqual(titles(step(own)), [], 'the bill alone does not show the mistake');
  assert.deepEqual(titles(step(own), receipt), ['20 kg too much', '20 kg set aside']);
  const { add, caughtOn, forget, lookAway } = await import('../server/caught.ts');
  assert.ok(add('x', plan[0], true));
  assert.equal(caughtOn('x')!.now, 0);
  assert.ok(!add('x', plan[0], true), 'the same place is marked once');
  lookAway('x');
  assert.deepEqual([caughtOn('x')!.marks.length, caughtOn('x')!.now], [1, null]);
  forget('x');
});
