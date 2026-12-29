import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync, mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ROOT, config } from './config.ts';
import { imsRows } from './ims.ts';
import { allActions, audit, checkAudit, getItem, getSetting, listAudit, listItems, setSetting } from './db.ts';
import { shown } from './marks.ts';
import { caughtOn } from './caught.ts';
import { company, findRecords, kindOf, listFiles, parseCsv, people, readText, safePath } from './data.ts';
import { approve, NotAllowed } from './actions.ts';
import { permissions, rules, setPermission, DEFAULT_RULES } from './permissions.ts';
import { changed, subscribe } from './events.ts';
import { JOBS, doNext, isPaused, reset, running, sendBack, setPaused, setRunning, start } from './worker.ts';
import { NAMES, canGoLive, chatLive, engine, explain, hasKey, liveModel, spendLimit } from './agent/live.ts';
import { qwenState, startQwen, stopQwen } from './agent/local.ts';
import { decidePlan, guide } from './guide.ts';
import { JOB_NAMES, answerFromData } from './talk.ts';
import { purchase } from './purchase/api.ts';
import { sales } from './sales/api.ts';
import { resetSales, theSales } from './sales/desk.ts';
import { resetDesk, startDesk } from './purchase/desk.ts';
import type { AppState } from '../shared/types.ts';

const app = express();
app.disable('x-powered-by');

// Only this computer may use the app, and only from its own page.
app.use((req, res, next) => {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) return void res.status(403).send('Open this app on http://localhost.');
  if (req.method !== 'GET' && req.headers['x-nuxis'] !== '1') return void res.status(403).json({ error: 'Not allowed.' });
  next();
});
app.use('/api/upload', express.raw({ type: () => true, limit: '12mb' }));
app.use(express.json({ limit: '1mb' }));

const who = (id: unknown) => people().find((p) => p.id === id)?.name ?? 'Someone';
/** Permissions and limits belong to IT and the CFO. */
const mayControl = (id: string) => { const p = people().find((x) => x.id === id); if (!p || !(id === 'sanjay' || p.limit === null)) throw new NotAllowed('Only the CFO and the IT administrator can change this.'); };
const Job = z.enum(['bills', 'payments', 'statements', 'orders']);
const body = <T extends z.ZodType>(schema: T, req: Request): z.infer<T> => schema.parse(req.body ?? {});

app.get('/api/events', (_req, res) => subscribe(res));

app.get('/api/state', (_req, res) => {
  const c = company(), u = getSetting('usage', { in: 0, out: 0, cost: 0, calls: 0 });
  const state: AppState = {
    company: { name: c.name, note: c.note, today: c.today, plants: c.plants }, people: people(), items: listItems(), ims: imsRows(), running: running(), paused: isPaused(),
    permissions: permissions(), rules: rules(),
    ai: { engine: engine(), hasKey: hasKey(), qwen: qwenState(), qwenModel: config.qwen.model.split('/').pop()!, spendLimit: spendLimit(), model: config.model, tokensIn: u.in, tokensOut: u.out, cost: u.cost, calls: u.calls, lastError: getSetting('last_error', '') },
  };
  res.json(state);
});

app.get('/api/item', (req, res) => {
  const item = getItem(String(req.query.id));
  if (!item) return void res.status(404).json({ error: 'Item not found.' });
  res.json({ ...item, finding: shown(item), caught: item.status === 'working' ? caughtOn(item.id) : undefined });
});

app.post('/api/run', (req, res) => {
  const b = body(z.object({ jobs: z.array(Job).min(1).default(JOBS), on: z.boolean(), user: z.string() }), req);
  setRunning(b.jobs, b.on, who(b.user));
  res.json({ ok: true });
});
app.post('/api/pause', (req, res) => {
  const b = body(z.object({ on: z.boolean(), user: z.string() }), req);
  setPaused(b.on, who(b.user));
  res.json({ ok: true });
});
app.post('/api/next', (req, res) => {
  const b = body(z.object({ id: z.string(), user: z.string(), live: z.boolean().default(false) }), req);
  if (b.live && !canGoLive()) throw new NotAllowed('Add the API key to the .env file first.');
  doNext(b.id, who(b.user), b.live);
  res.json({ ok: true });
});

app.post('/api/approve', (req, res) => {
  const b = body(z.object({ id: z.string(), user: z.string(), edits: z.record(z.string(), z.object({ subject: z.string().optional(), body: z.string().optional(), skip: z.boolean().optional() })).default({}), only: z.array(z.number()).optional() }), req);
  approve(b.id, b.user, b.edits, b.only);
  res.json({ ok: true });
});
app.post('/api/send-back', (req, res) => {
  const b = body(z.object({ id: z.string(), user: z.string(), note: z.string().trim().min(3).max(500) }), req);
  const item = getItem(b.id);
  if (!item || !['needs_you', 'sent_back'].includes(item.status)) throw new NotAllowed('This item is not waiting for approval.');
  if (item.approver !== b.user) throw new NotAllowed('This one is for someone else.');
  sendBack(b.id, b.note, who(b.user));
  res.json({ ok: true });
});

// The side panel. Free answers come from the records. The live AI answers only when a person chose it.
app.post('/api/ask', async (req, res) => {
  const b = body(z.object({
    question: z.string().trim().min(2).max(500), user: z.string(), job: Job, item: z.string().optional(), plant: z.string().max(3).optional(), live: z.boolean().default(false),
    before: z.array(z.object({ who: z.enum(['me', 'agent']), text: z.string().max(4000) })).max(20).default([]),
  }), req);
  if (!b.live || !canGoLive()) return void res.json(answerFromData(b.question, b));
  const items = listItems().filter((i) => !b.plant || String(i.plant) === b.plant);
  const others = JOBS.filter((j) => j !== b.job).map((j) => { const l = items.filter((i) => i.job === j); return `${JOB_NAMES[j]}: ${l.length} items, ${l.filter((i) => i.status === 'needs_you').length} need approval`; }).join('. ');
  const model = liveModel();
  try { res.json({ who: 'agent', by: model === 'claude' ? 'ai' : 'qwen', known: true, text: await chatLive(model, b.question, b.before, { userName: who(b.user), jobName: JOB_NAMES[b.job], items: items.filter((i) => i.job === b.job), others, item: b.item ? getItem(b.item) : null }) }); }
  catch (e) { res.json({ who: 'agent', known: true, text: explain(e, model) }); }
  finally { changed(); }
});

app.post('/api/guide', async (req, res) => {
  const b = body(z.object({ id: z.string(), user: z.string(), note: z.string().trim().min(3).max(600), live: z.boolean().default(false), only: z.number().int().nullable().default(null) }), req);
  try { res.json(await guide(b.id, b.user, b.note, b.live && canGoLive(), b.only)); }
  catch (e) { if (e instanceof NotAllowed) throw e; throw new NotAllowed(explain(e, liveModel())); }
});
app.post('/api/guide/decide', (req, res) => {
  const b = body(z.object({ id: z.string(), user: z.string(), yes: z.boolean() }), req);
  decidePlan(b.id, b.user, b.yes);
  res.json({ ok: true });
});

app.post('/api/permission', (req, res) => {
  const b = body(z.object({ key: z.string(), mode: z.enum(['auto', 'ask', 'off']), user: z.string() }), req);
  mayControl(b.user);
  const p = setPermission(b.key, b.mode);
  audit(who(b.user), 'Changed what the agent may do', p.label, { auto: 'By itself', ask: 'After approval', off: 'Off' }[b.mode]);
  changed();
  res.json({ ok: true });
});
// Anyone may choose who does the reading. It only changes what the next items and questions use.
app.post('/api/engine', (req, res) => {
  const b = body(z.object({ user: z.string(), engine: z.enum(['saved', 'qwen', 'claude']) }), req);
  if (b.engine === 'claude' && !hasKey()) throw new NotAllowed('Add the API key to the .env file first, then start the demo again.');
  if (b.engine === 'qwen' && qwenState() === 'missing') throw new NotAllowed('Qwen is not set up on this computer. See “Qwen” in README.md.');
  setSetting('engine', b.engine);
  setSetting('last_error', '');
  audit(who(b.user), 'Chose who does the reading', 'AI', b.engine === 'saved' ? 'Demo answers' : NAMES[b.engine]);
  if (b.engine === 'qwen') startQwen().catch((e) => { if (engine() !== 'qwen') return; setSetting('last_error', (e as Error).message); setSetting('engine', 'saved'); changed(); });
  else stopQwen();
  changed();
  res.json({ ok: true });
});
app.post('/api/ai', (req, res) => {
  const b = body(z.object({ user: z.string(), limit: z.number().min(0).max(100) }), req);
  mayControl(b.user);
  setSetting('spend_limit', b.limit);
  audit(who(b.user), 'Changed the limit for Claude', 'AI', '');
  changed();
  res.json({ ok: true });
});
app.post('/api/rules', (req, res) => {
  const b = body(z.object({ user: z.string(), qtyPct: z.number().min(0).max(5), roundOff: z.number().min(0).max(1000), autoLimit: z.number().min(0).max(10_000_000), msmeDays: z.number().int().min(1).max(45) }), req);
  mayControl(b.user);
  const { user, ...next } = b, old = rules();
  setSetting('rules', next);
  const diff = (Object.keys(DEFAULT_RULES) as (keyof typeof next)[]).filter((k) => old[k] !== next[k]).map((k) => `${k}: ${old[k]} to ${next[k]}`);
  if (diff.length) audit(who(user), 'Changed a rule', 'Rules', diff.join(', '));
  changed();
  res.json({ ok: true });
});

app.get('/api/files', (_req, res) => { res.json(listFiles().filter((f) => !/(^|\/)(README\.md|demo_order\.json|simulated_replies\.json|company\.json)$/.test(f.path))); });
app.get('/api/file', (req, res) => {
  const file = String(req.query.path), kind = kindOf(file);
  if (kind === 'image' || kind === 'pdf') return void res.sendFile(safePath(file));
  res.json(kind === 'csv' ? { kind, rows: parseCsv(readText(file)) } : { kind, text: readText(file) });
});
const freeName = (dir: string, name: string) => {
  const ext = path.extname(name), stem = path.basename(name, ext).replace(/[^\w .-]/g, '').slice(0, 80) || 'file';
  let out = `${stem}${ext}`;
  for (let i = 2; existsSync(path.join(dir, out)); i++) out = `${stem} ${i}${ext}`;
  return out;
};
const inbox = () => { const d = safePath('inbox/bills'); mkdirSync(d, { recursive: true }); return d; };
app.post('/api/upload', (req, res) => {
  const name = path.basename(String(req.query.name ?? ''));
  if (!/\.(jpe?g|png|webp|pdf)$/i.test(name)) throw new NotAllowed('Use a JPG, PNG, WEBP or PDF file.');
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new NotAllowed('The file is empty.');
  const file = freeName(inbox(), name);
  writeFileSync(path.join(inbox(), file), req.body);
  setSetting('added_files', [...getSetting<string[]>('added_files', []), file]);
  res.json({ ok: true, file });
});
app.post('/api/sample-bill', (_req, res) => {
  const used = new Set(listItems().map((i) => i.file));
  const sample = listFiles('try-these').find((f) => !used.has(`inbox/bills/${f.name}`) && !existsSync(path.join(inbox(), f.name)));
  if (!sample) throw new NotAllowed('Both sample bills are already in the inbox.');
  copyFileSync(safePath(sample.path), path.join(inbox(), sample.name));
  res.json({ ok: true, file: sample.name });
});

app.get('/api/audit', (_req, res) => { res.json({ rows: listAudit().filter((r) => !r.ref), check: checkAudit() }); });
app.get('/api/actions', (_req, res) => { res.json(allActions()); });
app.get('/api/records', (req, res) => { res.json(findRecords('vendors', String(req.query.q ?? ''))); });
app.use('/api/p', purchase);
app.use('/api/s', sales);
app.post('/api/reset', (_req, res) => { reset(); resetDesk(); resetSales(); res.json({ ok: true }); });

app.use('/api', (_req, res) => { res.status(404).json({ error: 'Not found.' }); });
const dist = path.join(ROOT, 'web', 'dist');
app.use(express.static(dist));
app.get('/{*path}', (_req, res) => { res.sendFile(path.join(dist, 'index.html')); });

app.use((e: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (e instanceof z.ZodError) return void res.status(400).json({ error: 'Something in the request is missing or wrong.' });
  if (e instanceof NotAllowed) return void res.status(409).json({ error: e.message });
  const message = (e as Error).message ?? 'Error';
  if (!/ENOENT|outside the data folder/.test(message)) console.error(e);
  res.status(/ENOENT/.test(message) ? 404 : 400).json({ error: message });
});

start();
startDesk();
theSales();
app.listen(config.port, '127.0.0.1', () => {
  console.log(`\n  NuxisAI demo is ready:  http://localhost:${config.port}\n`);
  console.log(`  AI: starts with demo answers. Qwen ${qwenState() === 'missing' ? 'is not set up' : 'can be chosen'}. Claude ${hasKey() ? `can be chosen (${config.model})` : 'needs ANTHROPIC_API_KEY in the .env file'}.`);
  console.log(`  Data folder: ${config.dataDir}\n  Press Control + C to stop.\n`);
}).on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `\n  Port ${config.port} is already in use. The demo may already be open at http://localhost:${config.port}. Close it first, or set PORT=4001 in .env.\n` : e);
  process.exit(1);
});
