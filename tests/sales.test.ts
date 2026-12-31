// The AI Sales Executive: reading, the castor, the sums, the rights and the follow-up. No AI here.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
let answer: unknown = null;
const mock = createServer((req, res) => { req.resume(); req.on('end', () => { if (!answer) { res.writeHead(400, { 'content-type': 'application/json' }); return void res.end('{"type":"error","error":{"type":"invalid_request_error","message":"no"}}'); } res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(answer) }] })); }); });
await new Promise<void>((r) => { mock.listen(0, '127.0.0.1', r); }); after(() => mock.close());
Object.assign(process.env, { STORE_DIR: mkdtempSync(path.join(os.tmpdir(), 'nuxis-')), OUTBOX_DIR: mkdtempSync(path.join(os.tmpdir(), 'nuxis-o-')), DATA_DIR: 'data', ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: `http://127.0.0.1:${(mock.address() as { port: number }).port}` });
const K = await import('../server/sales/desk.ts'), S = await import('../shared/sales.ts'), { setSetting, checkAudit } = await import('../server/db.ts');
const c = (id = 'E-201') => K.caseOf(id);
beforeEach(() => { setSetting('engine', 'saved'); answer = null; K.resetSales(); });
const toQuote = async (reply = c().ready) => { await K.startCase('E-201'); K.sendQuestions('E-201', 'neha', c().draft); await K.replyCase('E-201', reply); };

test('reads what is said, and leaves out what is not', async () => {
  await K.startCase('E-201'); const f = c().first!;
  assert.deepEqual(Object.entries(f).map(([k, x]) => [k, x!.v]), [['qty', 100], ['mat', 'PU'], ['load', 300]]);
  assert.equal(S.questions(f).length, 7); assert.equal(c().phase, 'ask');
  for (const x of Object.values(f)) assert.ok(c().mail.includes(x!.said), x!.said);
  const g = S.readMail('Need 200 nos 5 inch nylon castors with brake, 2 tons per trolley, trolley weight 150 kg, six wheels per trolley, bolt hole. Dispatch to Pune. 45°C, pulled by hand, rough floor.');
  assert.deepEqual([g.qty, g.dia, g.mat, g.brake, g.load, g.tare, g.wheels, g.fit, g.place, g.temp, g.move, g.floor].map((x) => x?.v), [200, 125, 'Nylon', 'yes', 2000, 150, 6, 'stem', 'Pune', 45, 'by hand', 'rough or outdoor']);
  assert.equal(S.readMail('4 castors per trolley. 100 mm PU').qty, undefined, 'castors on a trolley are not the quantity'); assert.equal(S.readMail('Ravi, Pune office').place, undefined, 'a signature is not a delivery place');
});
test('the main case: 120 kg, one castor, and the total by hand', async () => {
  await toQuote(); const x = c(), t = K.sums(x);
  assert.equal(x.need, 120); assert.equal(x.quote!.code, 'NC-100-PU-S'); assert.deepEqual(x.fits.filter((y) => y.ok).map((y) => y.code), ['NC-100-PU-S']);
  assert.deepEqual([t.gross, t.less, t.net, t.tax, t.gst, t.total, t.inter], [85000, 4250, 80750, 82250, 14805, 97055, true]); assert.deepEqual(x.quote!.part!.qty, 60);
});
test('a vehicle or heat stops the quotation, and only the engineer goes on', async () => {
  await toQuote(c().ready.replace('are pushed by hand', 'are pulled by an electric tug')); assert.equal(c().phase, 'engineer'); assert.equal(c().quote, null); assert.throws(() => K.approveQuote('E-201', 'neha'));
  assert.throws(() => K.engineerSays('E-201', 'neha', 'NC-150-PU-S', 'fine'), /Anil/); assert.throws(() => K.engineerSays('E-201', 'anil', 'NC-75-PU-S', 'fine'), /carries 100 kg/);
  K.engineerSays('E-201', 'anil', 'NC-150-PU-S', 'Below 4 km an hour'); assert.equal(c().phase, 'quote'); assert.equal(c().quote!.code, 'NC-150-PU-S');
  await K.replyCase('E-201', c().ready); assert.equal(c().quote!.code, 'NC-100-PU-S', 'a corrected answer is worked out from the start');
  assert.equal(c('E-203').phase, 'engineer'); assert.match(c('E-203').risks[0], /140 °C/);
});
test('a complete enquiry goes straight to the quotation, with CGST and SGST in the same state', () => { const x = c('E-202'), t = K.sums(x); assert.equal(x.phase, 'quote'); assert.equal(t.inter, false); assert.deepEqual([x.need, t.total], [160, 53454]); });
test('the discount limit', async () => {
  await toQuote(); K.changeQuote('E-201', 'neha', { disc: 8 }); assert.equal(c().approver, 'vikram'); assert.throws(() => K.approveQuote('E-201', 'neha'), /Vikram/); assert.throws(() => K.changeQuote('E-201', 'vikram', { disc: 20 }), /15%/);
  K.approveQuote('E-201', 'vikram'); assert.equal(c().phase, 'sent'); assert.throws(() => K.approveQuote('E-201', 'vikram'), /already done/);
  assert.deepEqual(S.readTell('3% discount de do, free freight and 120 castors').set, { disc: 3, freight: 0, qty: 120 }); assert.deepEqual(S.readTell('make it nicer').missed, ['make it nicer']);
});
test('reminders stop when the customer answers, and three without an answer ask for a call', async () => {
  await toQuote(); K.approveQuote('E-201', 'neha'); K.nextReminder('E-201'); K.hearCase('E-201', 'Delivery is too late for us.'); assert.match(c().heard!.draft, /60 castors are in stock/); assert.throws(() => K.nextReminder('E-201')); assert.equal(c().plan.filter((x) => x.sent).length, 1);
  K.answerCase('E-201', 'neha', c().heard!.draft, false); assert.equal(c().phase, 'sent'); for (let i = 0; i < 3; i++) K.nextReminder('E-201'); assert.equal(c().phase, 'call'); K.closeCase('E-201', 'neha'); assert.equal(c().phase, 'closed'); assert.ok(checkAudit().ok);
});
test('what the customer may answer', async () => {
  const hear = async (t: string) => { K.resetSales(); await toQuote(); K.approveQuote('E-201', 'neha'); K.hearCase('E-201', t); return c(); };
  let x = await hear('Please go ahead. Our purchase order: 100 nos at ₹790 each.'); assert.deepEqual(x.heard!.rows.map((r) => r.ok), [true, false, false, false]); assert.match(x.heard!.draft, /₹807.5/); assert.match(x.heard!.warn!, /₹1,750.*7\.06%.*5%.*Vikram Rao/); K.answerCase('E-201', 'neha', x.heard!.draft, false); assert.notEqual(c().phase, 'won');
  K.hearCase('E-201', 'Purchase order: 100 nos at ₹807.50 each.'); K.answerCase('E-201', 'neha', c().heard!.draft, false); assert.equal(c().phase, 'stock'); K.stockCase('E-201', 'neha', c().stock!.draft); assert.equal(c().phase, 'won');
  x = await hear('Your price is high.'); assert.throws(() => K.answerCase('E-201', 'neha', 'x', false), /Vikram/); K.answerCase('E-201', 'vikram', '', true); assert.equal(c().phase, 'quote'); assert.equal(c().quote!.no, 'Q-1201-R1');
  x = await hear('The project is postponed by 2 months.'); assert.equal(x.heard!.kind, 'postponed'); K.answerCase('E-201', 'neha', x.heard!.draft, false); assert.equal(c().phase, 'later');
  assert.equal((await hear('Please do not write to us again.')).heard!.draft, ''); assert.equal((await hear('Hmm okay')).heard!.kind, 'other');
});
test('old quotations: only the two that make sense', () => { const o = K.theSales().old; assert.deepEqual(o.filter((x) => x.advice === 'write').map((x) => x.id), ['Q-0912', 'Q-0874']); K.writeOld('Q-0912', 'neha', o[0].draft); assert.throws(() => K.writeOld('Q-0912', 'neha', 'again')); assert.throws(() => K.writeOld('Q-0894', 'neha', 'hello')); });
test('Claude reads: a value without its words in the email is dropped, and a failure falls back to the rules', async () => {
  setSetting('engine', 'claude'); const none = Object.fromEntries(S.FIELDS.map(([k]) => [k, null]));
  answer = { ...none, qty: { value: 100, words: '100 heavy duty' }, dia: { value: 125, words: '125 mm' } }; await K.startCase('E-201'); assert.deepEqual(Object.keys(c().first!), ['qty']); assert.equal(c().reader, 'Claude');
  K.resetSales(); answer = null; await K.startCase('E-201'); assert.equal(c().first!.load!.v, 300); assert.match(c().reader, /rules/);
});
test('the story the Live agent plays by itself: late, an order with a wrong rate, the right order, won', async () => {
  await K.startCase('E-201'); K.sendQuestions('E-201', c().approver, c().draft); await K.replyCase('E-201', c().ready); K.approveQuote('E-201', 'neha');
  K.nextReminder('E-201'); K.nextReminder('E-201'); assert.equal(c().plan.filter((x) => x.sent).length, 2);
  K.hearCase('E-201', 'Sir, quotation mil gaya, thank you. But the delivery is too late for us. We need them this week.'); assert.equal(c().heard!.kind, 'late'); K.answerCase('E-201', c().approver, c().heard!.draft, false); assert.equal(c().phase, 'sent');
  K.hearCase('E-201', 'Okay, two deliveries are fine. Please go ahead. Our purchase order: 100 nos NC-100-PU-S at ₹790.00 each, payment 45 days.'); assert.deepEqual(c().heard!.rows.map((r) => [r.what, r.ok]), [['Castor', true], ['Quantity', true], ['Rate for one', false], ['Order value before GST', false], ['Agreed discount', false], ['Payment terms', false]]); assert.match(c().heard!.draft, /Payment terms: your order says 45 days, our quotation says 30 days/); K.answerCase('E-201', c().approver, c().heard!.draft, false); assert.equal(c().phase, 'sent');
  K.hearCase('E-201', 'Sorry, our mistake. Corrected purchase order: 100 nos NC-100-PU-S at ₹807.50 each, payment 30 days.'); assert.equal(c().heard!.means, 'The order matches our quotation'); assert.equal(c().heard!.rows.length, 6); assert.equal(c().heard!.warn, undefined); assert.match(c().heard!.draft, /60 castors leave on .*, the other 40 on/); K.answerCase('E-201', c().approver, c().heard!.draft, false);
  // Only 60 are in the store: they are kept, and 40 go to production after a yes.
  assert.equal(c().phase, 'stock'); assert.deepEqual([c().stock!.have, c().stock!.short], [60, 40]); assert.match(c().stock!.draft, /Dear Rakesh,[\s\S]*In the store: 60[\s\S]*Short: 40/); assert.throws(() => K.stockCase('E-201', 'anil', 'x'), /decides/);
  K.stockCase('E-201', c().approver, c().stock!.draft); assert.equal(c().phase, 'won'); assert.ok(c().steps.some((x) => x.text === 'Message sent to Rakesh Verma, Production head')); assert.match(c().steps.find((x) => x.text === 'Updated the records')!.detail, /SO-1201[\s\S]*₹97,055[\s\S]*60 kept[\s\S]*request for 40/); assert.ok(c().steps.some((x) => x.text === 'Accepted the order against Q-1201')); assert.ok(checkAudit().ok);
});
