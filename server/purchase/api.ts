import { Router } from 'express';
import { z } from 'zod';
import { approveWork, choose, makeHappen, nextDay, play, resetDesk, setLimit, setOn, setPlay, stateOf, theDesk, without } from './desk.ts';
import { NotAllowed } from '../actions.ts';
import { checkAudit, listAudit } from '../db.ts';
import { canGoLive, chatAbout, explain, liveModel } from '../agent/live.ts';
import { answerPurchase, briefFor } from './ask.ts';
import { letIn } from './outside.ts';
import { decideGuide, guideWork } from './guide.ts';

export const purchase = Router();
const Id = z.string().max(80), ok = { ok: true };
purchase.get('/state', (_req, res) => { res.json(stateOf()); });
purchase.post('/run', (req, res) => { const b = z.object({ on: z.boolean(), user: Id }).parse(req.body); setOn(b.on, b.user); res.json(ok); });
purchase.post('/next-day', (req, res) => { const b = z.object({ user: Id }).parse(req.body); void b; nextDay('Demo'); res.json(ok); });
purchase.post('/choose', (req, res) => { const b = z.object({ id: Id, pick: z.number().int().min(0).max(5) }).parse(req.body); choose(b.id, b.pick); res.json(ok); });
purchase.post('/approve', (req, res) => { const b = z.object({ id: Id, user: Id, skip: z.array(Id).max(200).default([]) }).parse(req.body); approveWork(b.id, b.user, b.skip); res.json(ok); });
purchase.post('/without', (req, res) => { const b = z.object({ id: Id, option: z.string().max(300), user: Id }).parse(req.body); without(b.id, b.option, b.user); res.json(ok); });
purchase.post('/guide', async (req, res) => {
  const b = z.object({ id: Id, user: Id, note: z.string().trim().min(3).max(600), option: z.string().max(300).default(''), live: z.boolean().default(false), choices: z.object({ wait: z.number().int().min(0).max(10), cost: z.number().min(0).max(1_000_000).nullable(), from: Id }).optional() }).parse(req.body);
  try { res.json(await guideWork(b.id, b.user, b.note, b.option, b.live, b.choices)); } catch (e) { if (e instanceof NotAllowed) throw e; throw new NotAllowed(explain(e, liveModel())); }
});
purchase.post('/guide/decide', (req, res) => { const b = z.object({ id: Id, user: Id, yes: z.boolean() }).parse(req.body); decideGuide(b.id, b.user, b.yes); res.json(ok); });
purchase.post('/reply', async (req, res) => { const b = z.object({ id: Id, ask: Id, text: z.string().trim().min(2).max(600) }).parse(req.body); res.json(await play(b.id, b.ask, b.text)); });
purchase.post('/play', (req, res) => { const b = z.object({ on: z.boolean() }).parse(req.body); setPlay(b.on); res.json(ok); });
purchase.post('/limit', (req, res) => { const b = z.object({ limit: z.number().min(0).max(1_000_000), user: Id }).parse(req.body); setLimit(b.limit, b.user); res.json(ok); });
purchase.post('/happen', (req, res) => {
  const b = z.object({ user: Id, type: z.enum(['count', 'demand', 'late']), part: Id.optional(), plant: z.number().int().optional(), product: Id.optional(), delivery: Id.optional(), qty: z.number().min(-10_000_000).max(500), hold: z.boolean().default(false) }).parse(req.body), s = stateOf();
  const known = b.type === 'count' ? s.stock.some((x) => x.part === b.part && x.plant === b.plant) && b.qty < 0 : b.type === 'demand' ? s.products.some((x) => x.code === b.product) && b.qty > 0 : s.deliveries.some((x) => x.id === b.delivery && !x.sent) && b.qty > 0 && b.qty <= 20;
  if (!known) return void res.status(400).json({ error: 'Choose what changes first.' });
  const { user, hold, ...e } = b; res.json(makeHappen(e, user, hold));
});
purchase.post('/outside', (req, res) => { const b = z.object({ id: Id, user: Id, hold: z.boolean().default(false) }).parse(req.body); res.json(letIn(b.id, b.user, undefined, b.hold)); });
// The side panel. Free answers come from the case. The live AI answers only when a person chose it.
purchase.post('/ask', async (req, res) => {
  const b = z.object({ question: z.string().trim().min(2).max(500), user: Id, work: Id.optional(), live: z.boolean().default(false), before: z.array(z.object({ who: z.enum(['me', 'agent']), text: z.string().max(4000) })).max(20).default([]) }).parse(req.body);
  if (!b.live || !canGoLive()) return void res.json(answerPurchase(b.question, b));
  const model = liveModel();
  try { res.json({ who: 'agent', by: model === 'claude' ? 'ai' : 'qwen', known: true, text: await chatAbout(model, b.question, b.before, briefFor(b.user, b.work)) }); } catch (e) { res.json({ who: 'agent', known: true, text: explain(e, model) }); }
});
purchase.post('/reset', (_req, res) => { resetDesk(); res.json(ok); });
// The log of this run. Older runs stay in the sealed log, but their cases are gone.
purchase.get('/audit', (_req, res) => { const all = listAudit(), run = `p${theDesk().run}:`; res.json({ rows: all.map((r, i) => ({ ...r, before: all[i + 1]?.hash ?? '' })).filter((r) => r.ref?.startsWith(run)), check: checkAudit() }); });
