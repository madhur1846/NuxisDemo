import { Router } from 'express';
import { z } from 'zod';
import { checkAudit, listAudit } from '../db.ts';
import { canGoLive, chatAbout, explain, liveModel } from '../agent/live.ts';
import { addEnquiry, answerCase, approveQuote, caseOf, changeQuote, closeCase, engineerSays, hearCase, nextReminder, replyCase, resetSales, stockCase, salesState, sendQuestions, startCase, theSales, writeOld } from './desk.ts';
import { answerSales, salesBrief } from './ask.ts';

export const sales = Router();
const Id = z.string().max(40), Text = z.string().trim().min(2).max(4000), ok = { ok: true };
sales.get('/state', (_req, res) => { res.json(salesState()); });
sales.post('/start', async (req, res) => { const b = z.object({ id: Id }).parse(req.body); await startCase(b.id); res.json(ok); });
sales.post('/new', async (req, res) => { const b = z.object({ customer: z.string().trim().max(80).default(''), person: z.string().trim().max(80).default(''), text: z.string().trim().min(10).max(4000) }).parse(req.body); res.json({ id: await addEnquiry(b.customer, b.person, b.text) }); });
sales.post('/ask-customer', (req, res) => { const b = z.object({ id: Id, user: Id, text: Text }).parse(req.body); sendQuestions(b.id, b.user, b.text); res.json(ok); });
sales.post('/reply', async (req, res) => { const b = z.object({ id: Id, text: Text }).parse(req.body); await replyCase(b.id, b.text); res.json(ok); });
sales.post('/engineer', (req, res) => { const b = z.object({ id: Id, user: Id, code: Id.default(''), note: z.string().trim().min(3).max(600) }).parse(req.body); engineerSays(b.id, b.user, b.code, b.note); res.json(ok); });
sales.post('/quote', (req, res) => { const b = z.object({ id: Id, user: Id, set: z.object({ qty: z.number().int().min(1).max(100_000).optional(), disc: z.number().min(0).max(100).optional(), freight: z.number().min(0).max(1_000_000).optional(), valid: z.number().int().min(1).max(90).optional() }) }).parse(req.body); changeQuote(b.id, b.user, b.set); res.json(ok); });
sales.post('/approve', (req, res) => { const b = z.object({ id: Id, user: Id }).parse(req.body); approveQuote(b.id, b.user); res.json(ok); });
sales.post('/next', (req, res) => { const b = z.object({ id: Id }).parse(req.body); nextReminder(b.id); res.json(ok); });
sales.post('/hear', (req, res) => { const b = z.object({ id: Id, text: Text }).parse(req.body); hearCase(b.id, b.text); res.json(ok); });
sales.post('/answer', (req, res) => { const b = z.object({ id: Id, user: Id, text: z.string().trim().max(4000).default(''), again: z.boolean().default(false) }).parse(req.body); answerCase(b.id, b.user, b.text, b.again); res.json(ok); });
sales.post('/stock', (req, res) => { const b = z.object({ id: Id, user: Id, text: Text }).parse(req.body); stockCase(b.id, b.user, b.text); res.json(ok); });
sales.post('/close', (req, res) => { const b = z.object({ id: Id, user: Id }).parse(req.body); caseOf(b.id); closeCase(b.id, b.user); res.json(ok); });
sales.post('/old', (req, res) => { const b = z.object({ id: Id, user: Id, text: Text }).parse(req.body); writeOld(b.id, b.user, b.text); res.json(ok); });
sales.post('/reset', (_req, res) => { resetSales(); res.json(ok); });
sales.post('/ask', async (req, res) => {
  const b = z.object({ question: z.string().trim().min(2).max(500), work: Id.optional(), live: z.boolean().default(false), before: z.array(z.object({ who: z.enum(['me', 'agent']), text: z.string().max(4000) })).max(20).default([]) }).parse(req.body);
  if (!b.live || !canGoLive()) return void res.json(answerSales(b.question, b.work));
  const model = liveModel();
  try { res.json({ who: 'agent', by: model === 'claude' ? 'ai' : 'qwen', known: true, text: await chatAbout(model, b.question, b.before, salesBrief(b.work)) }); } catch (e) { res.json({ who: 'agent', known: true, text: explain(e, model) }); }
});
sales.get('/audit', (_req, res) => { const run = `s${theSales().run}:`; res.json({ rows: listAudit().filter((r) => r.ref?.startsWith(run)), check: checkAudit() }); });
