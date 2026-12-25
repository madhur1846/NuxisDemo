import assert from 'node:assert/strict';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
const dir = mkdtempSync(path.join(tmpdir(), 'nuxis-p-'));
Object.assign(process.env, { STORE_DIR: path.join(dir, 's'), OUTBOX_DIR: path.join(dir, 'o'), ANTHROPIC_API_KEY: 'none', DATA_DIR: path.join(dir, 'data') });
// These sums use a fixed set with two plants. The demo itself runs on data/purchase, which northstar.test.ts checks.
cpSync('data', path.join(dir, 'data'), { recursive: true, filter: (f) => !f.startsWith(path.join('data', 'purchase')) });
cpSync('tests/fixtures/two-plants', path.join(dir, 'data', 'purchase'), { recursive: true });
const { loadWorld } = await import('../server/purchase/load.ts');
const { ledgers, firstDays, comingOf, trust } = await import('../server/purchase/engine.ts');
const { waysFor } = await import('../server/purchase/solve.ts');
const { readReply } = await import('../server/purchase/replies.ts');
const { supplierSays, supplierHas } = await import('../server/purchase/people.ts');
const { normalDay, toOrder } = await import('../server/purchase/buying.ts');
const { applyWay } = await import('../server/purchase/rescue.ts');
const K = await import('../server/purchase/desk.ts');
const { withoutAgent } = await import('./without.ts');
import type { Ask, Ledger, Option } from '../shared/purchase.ts';

const today = '2026-12-28', ctx = { today, ordered: 6000, closed: [] as string[] };
const settle = (d: ReturnType<typeof K.useWorld>) => { let n = 0; while (K.busy(d) && n++ < 500) K.tick(d); assert.ok(n < 500, 'the agent comes to rest'); };
const yes = (d: ReturnType<typeof K.useWorld>) => { for (const w of d.work.filter((x) => x.status === 'needs_you')) if (w.kind !== 'rescue' || w.ways.length) K.approveWork(w.id, w.approver); };

test('need, stock and dates are added up by hand the same way', () => {
  const w = loadWorld(), l = ledgers(w).find((x) => x.key === 'ABS-121|2')!;
  const first = w.plan.find((r) => r.date === today && r.line === 'L3')!, b = w.bom.find((x) => x.product === first.product && x.part === 'ABS-121')!;
  assert.ok(Math.abs(l.need[0] - (first.qty * b.per) / (1 - b.scrap_pct / 100)) < 0.01);
  assert.ok(Math.abs(l.balance[0] - (l.usable - l.need[0])) < 0.02);
  const late = w.past.filter((p) => p.supplier === 'Polychem Traders'); assert.equal(late.length, 12);
  assert.equal(trust(w, 'Polychem Traders').safe, 4); // 1 2 2 2 3 3 3 3 3 4 4 4: ten of twelve are not later than 4
  assert.equal(l.stop, 4); assert.equal(l.paperStop, -1);
});

test('a lot that is stuck in quality is not counted until Quality gives a day', () => {
  const w = loadWorld(), get = () => ledgers(w).find((x) => x.key === 'FT-08|1')!, a = get();
  w.stock.find((s) => s.lot === 'AT-2290')!.ready = '2026-12-29';
  const b = get(); assert.equal(Math.round(b.balance[1] - a.balance[1]), 900); assert.ok(b.stop > a.stop);
});

test('the chosen mix is never dearer than one found by trying all amounts', () => {
  let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const w = loadWorld();
  for (let round = 0; round < 150; round++) {
    const n = 5, need = Array.from({ length: n }, () => rnd(5) + 1), start = rnd(6), bal: number[] = []; let b = start; for (const x of need) bal.push((b -= x));
    if (Math.min(...bal) >= 0) continue;
    const t = { days: need.map((_, i) => `d${i}`), need, into: need.map(() => 0), balance: bal, usable: start, part: 'x', plant: 1, key: 'x|1' } as unknown as Ledger;
    const options: Option[] = [0, 1, 2].map((i) => ({ id: `o${i}`, kind: 'other_source', title: '', detail: '', supplier: `s${i}`, from: rnd(4), until: 9999, most: rnd(12) + 1, moq: 1, pack: 1, whole: false, unitCost: rnd(5) + 1, fixedCost: rnd(3) * 7, no: '', ref: '' }));
    let best = Infinity;
    for (let x = 0; x <= options[0].most; x++) for (let y = 0; y <= options[1].most; y++) for (let z = 0; z <= options[2].most; z++) {
      const q = [x, y, z]; if (!bal.every((v, i) => v + q.reduce((a, k, j) => a + (options[j].from <= i ? k : 0), 0) >= 0)) continue;
      best = Math.min(best, q.reduce((a, k, j) => a + (k ? options[j].fixedCost + options[j].unitCost * k + 1000 : 0), 0));
    }
    const way = waysFor(w, t, options)[0];
    if (best === Infinity) { assert.ok(!way || !way.covers); continue; }
    assert.ok(way.covers, `round ${round}`);
    assert.ok(way.cost + way.chosen.length * 1000 <= best + 0.01, `round ${round}: ${way.cost + way.chosen.length * 1000} against ${best}`);
  }
});

test('supplier replies are understood in three ways of writing, and nothing is guessed', () => {
  const lots = (t: string) => readReply(t, ctx).lots.map((l) => `${l.qty}@${l.date.slice(5)}`).join(' ');
  assert.equal(lots('3,000 m ready hai, kal nikal jayega. Baaki 2 Jan ko niklega.'), '3000@12-29 3000@01-02');
  assert.equal(lots('aadha kal, baaki parso'), '3000@12-29 3000@12-30');
  assert.equal(lots('मोल्ड टी-88 टूट गया है। 4,000 पीस तैयार हैं, कल निकल सकते हैं। बाकी 6 जनवरी को निकलेगा।'), '4000@12-29 2000@01-06');
  assert.equal(lots('we can send 2000 pcs by thursday and the remaining 4000 by 4th January'), '2000@12-31 4000@01-04');
  assert.equal(lots('aaj nahi, kal sab nikal jayega'), '6000@12-29');
  for (const t of ['kal bataunga', 'ho jayega ji', 'let me check and get back to you']) { const a = readReply(t, ctx); assert.equal(a.lots.length, 0, t); assert.ok(a.unclear, t); }
  assert.equal(lots('do din mein bhej denge'), '6000@12-30'); assert.equal(lots('Machine was down for three days. 2,000 m tomorrow, rest 4 Jan'), '2000@12-29 4000@01-04');
  assert.ok(readReply('Material ready hai lekin payment ke bina nahi bhejenge', ctx).payment);
  assert.ok(readReply('stock nahi hai', ctx).no);
});

test('every reply the demo can write is read back exactly', () => {
  const w = loadWorld(); let n = 0;
  for (const d of w.deliveries) for (const how of ['whatsapp', 'email', 'phone'] as const) for (const split of [false, true]) {
    const s = w.suppliers.find((x) => x.name === d.supplier)!, unit = w.parts.find((p) => p.code === d.part)!.unit, a = { what: 'supply', to: s.name, ref: d.id, qty: d.qty } as Ask, { lots: own, truth } = supplierHas(w, a, d);
    const lots = split && d.qty > 10 ? [{ qty: Math.floor(d.qty / 3), date: '2026-12-29' }, { qty: d.qty - Math.floor(d.qty / 3), date: '2027-01-05' }] : own;
    const text = supplierSays(w, s, unit, a, lots, truth, how).text, back = readReply(text, { today: w.day, ordered: d.qty, closed: [] }); n++;
    if (truth?.payment) assert.ok(back.payment && !back.lots.length, text); else assert.deepEqual(back.lots, lots, text);
  }
  assert.ok(n > 200);
});

test('the first day: three shortages, each solved in its own way, and the answer holds in the plan', () => {
  const d = K.useWorld(loadWorld()); settle(d);
  const r = d.work.filter((x) => x.kind === 'rescue'); assert.deepEqual(r.map((x) => x.part).sort(), ['ABS-121', 'FT-08', 'SUB-90']);
  for (const x of r) {
    assert.equal(x.status, 'needs_you', x.part); assert.ok(x.ways[0].covers, x.part);
    const after = applyWay(d.world, x, x.ways[0].chosen, () => 'PO-t').world, l = ledgers(after).find((y) => y.part === x.part && y.plant === x.plant)!;
    assert.ok(firstDays(after, l, x.before!.days.length).short <= 0.01, `${x.part} is covered`);
    assert.ok(!x.ways.some((y) => y.chosen.some((c) => c.supplier === 'Prime Moulds')), 'a source without approval is never chosen');
  }
  assert.equal(d.world.deliveries.some((x) => x.kind === 'transfer'), false);
});

test('different numbers give a different answer', () => {
  const base = K.useWorld(loadWorld()); settle(base); const a = base.work.find((x) => x.part === 'ABS-121' && x.kind === 'rescue')!.ways[0];
  const more = loadWorld(); more.stock.find((s) => s.part === 'ABS-121' && s.plant === 2)!.qty += 5000; const b = K.useWorld(more); settle(b);
  assert.ok(!b.work.some((x) => x.part === 'ABS-121' && x.kind === 'rescue'), 'enough stock, no shortage');
  const dear = loadWorld(); dear.sources.find((s) => s.part === 'ABS-121' && !s.main)!.rate = 190; const c = K.useWorld(dear); settle(c);
  const w = c.work.find((x) => x.part === 'ABS-121' && x.kind === 'rescue')!.ways[0]; assert.notDeepEqual(w.chosen.map((x) => x.kind), a.chosen.map((x) => x.kind), 'a dear second source is used less');
});

test('normal orders respect the smallest order, the pack and the lead time', () => {
  const w = loadWorld(), all = ledgers(w);
  for (const o of toOrder(w, all)) {
    const s = w.sources.find((x) => x.part === o.part && x.supplier === o.supplier)!, l = all.find((x) => x.part === o.part && x.plant === o.plant)!;
    assert.ok(o.qty >= s.moq && Math.abs(o.qty / s.pack - Math.round(o.qty / s.pack)) < 1e-6); assert.equal(s.approved, 'Yes');
    assert.ok(l.balance[Math.max(0, normalDay(w, o.part, o.plant, l.days))] < l.safety || l.balance[normalDay(w, o.part, o.plant, l.days) + 1] < l.safety);
  }
});

test('a person plays the supplier: unclear words are asked again, a refusal changes the plan', async () => {
  const d = K.useWorld(loadWorld()); d.play = true; for (let i = 0; i < 12; i++) K.tick(d);
  const w = d.work.find((x) => x.part === 'ABS-121')!, a = w.asks.find((x) => x.to === 'Pune Resins Pvt Ltd')!; assert.ok(a.sent && !a.answered);
  const vague = await K.play(w.id, a.id, 'dekhte hain, kal bataunga'); assert.ok(vague.unclear); assert.equal(a.answered, false);
  await K.play(w.id, a.id, 'Sorry, no stock'); assert.ok(a.answer!.no);
  d.play = false; settle(d); assert.ok(!w.ways[0]?.chosen.some((c) => c.supplier === 'Pune Resins Pvt Ltd'));
});

test('only the right person approves, small free steps are done alone', () => {
  const d = K.useWorld(loadWorld()); settle(d); const w = d.work.find((x) => x.kind === 'rescue')!;
  assert.throws(() => K.approveWork(w.id, 'sanjay')); K.approveWork(w.id, w.approver); assert.equal(w.status, 'watching');
  assert.throws(() => K.approveWork(w.id, w.approver));
});

test('taking a step out gives another plan without it', () => {
  const d = K.useWorld(loadWorld()); settle(d); const w = d.work.find((x) => x.part === 'FT-08')!, c = w.ways[0].chosen.find((x) => x.kind === 'other_source')!;
  K.without(w.id, c.id, w.approver); settle(d); assert.ok(!w.ways[w.pick].chosen.some((x) => x.supplier === c.supplier && x.kind === c.kind));
});

test('four weeks: with the agent no line stops, without anybody acting several do', () => {
  const start = loadWorld(), alone = withoutAgent(start, '2027-01-23'), d = K.useWorld(loadWorld());
  for (let i = 0; i < 22; i++) {
    settle(d); yes(d); settle(d);
    for (const s of d.world.stock) assert.ok(s.qty >= 0);
    K.nextDay('Test', d);
  }
  assert.equal(d.news.filter((n) => n.kind === 'stop').length, 0); assert.ok(alone.stops.length >= 5);
  assert.ok(d.work.some((w) => w.kind === 'rescue' && !w.approved_by && w.status === 'done' && w.cost > 0), 'one was solved alone');
  assert.ok(d.work.some((w) => w.kind === 'replace' && w.status === 'done'), 'rejected goods were replaced');
  assert.equal(comingOf.length, 4);
});

test('a plan that cannot save everything never says the line does not stop', () => {
  const d = K.useWorld(loadWorld()); settle(d); const w = d.work.find((x) => x.part === 'FT-08')!, lot = w.ways[0].chosen.find((x) => x.kind === 'check_lot')!;
  K.without(w.id, lot.id, w.approver); settle(d); assert.equal(w.ways[w.pick].covers, false); assert.match(w.headline, /^Only part can be saved/);
  K.approveWork(w.id, w.approver); const last = d.news.findLast((n) => n.work === w.id)!;
  assert.equal(last.kind, 'bad'); assert.match(last.text, /219 m stay missing/);
});

/* ---------- a person writes a better plan ---------- */

const G = await import('../server/purchase/guide.ts');
const ready = () => { const d = K.useWorld(loadWorld()); settle(d); const of = (part: string) => d.work.find((w) => w.part === part && w.kind === 'rescue')!; return { d, ft: of('FT-08'), abs: of('ABS-121'), list: d.work.find((w) => w.kind === 'orders')! }; };
const tell = (id: string, user: string, note: string, step = '') => G.guideWork(id, user, note, step, false);

test('own plan: shown first, done only after the yes, and the amount is kept', async () => {
  const { d, ft } = ready(), before = JSON.stringify([ft.ways, d.world]);
  const a = await tell(ft.id, ft.approver, 'Tapewell se sirf 2000 m lo, baaki Adhetec se apni gaadi se');
  assert.equal(a.question, ''); assert.deepEqual(a.missed, []); assert.equal(a.way!.cost, 21100); assert.ok(a.way!.covers);
  assert.equal(JSON.stringify([ft.ways, d.world]), before, 'the preview changes nothing');
  assert.equal(ft.status, 'needs_you');
  G.decideGuide(ft.id, ft.approver, true); settle(d);
  assert.equal(ft.status as string, 'watching');
  const got = ft.ways[ft.pick].chosen.filter((c) => c.supplier === 'Tapewell India').reduce((s, c) => s + c.qty, 0); assert.equal(got, 2000);
  const l = ledgers(d.world).find((x) => x.key === 'FT-08|1')!; assert.ok(firstDays(d.world, l, 6).stop < 0, 'the line keeps running');
  assert.ok(ft.steps.some((s) => s.who === 'Person' && s.text.includes('sirf 2000 m')));
});

test('own plan: no keeps the old plan, and only the right person may write', async () => {
  const { d, ft } = ready(), old = JSON.stringify(ft.ways);
  await tell(ft.id, ft.approver, 'Nothing from Tapewell India'); G.decideGuide(ft.id, ft.approver, false);
  assert.equal(JSON.stringify(ft.ways), old); assert.equal(ft.status, 'needs_you'); assert.deepEqual(ft.refused, []);
  assert.throws(() => G.decideGuide(ft.id, ft.approver, true), /nothing to decide/);
  const wrong = (await import('../server/data.ts')).people().find((p) => p.limit !== null && p.id !== ft.approver)!;
  await assert.rejects(tell(ft.id, wrong.id, 'Nothing from Tapewell India'), /This one is for/);
  await tell(ft.id, ft.approver, 'Nothing from Tapewell India'); d.world.stock.find((s) => s.part === 'FT-08' && s.plant === 1 && s.state === 'usable')!.qty += 300;
  assert.throws(() => G.decideGuide(ft.id, ft.approver, true), /changed in the meantime/); assert.equal(ft.status, 'needs_you');
});

test('own plan: a plan that leaves pieces missing goes to the CFO, and nothing is ordered', async () => {
  const { d, ft } = ready(), cfo = (await import('../server/data.ts')).people().find((p) => p.limit === null)!, n = d.world.deliveries.length;
  const a = await tell(ft.id, ft.approver, 'Tapewell se mat lo, Adhetec se apni gaadi se mangwao'); assert.equal(a.way!.covers, false); assert.equal(a.then, cfo.name);
  G.decideGuide(ft.id, ft.approver, true); settle(d); assert.equal(ft.status, 'needs_you'); assert.equal(ft.approver, cfo.id); assert.equal(d.world.deliveries.length, n);
});

test('own plan: news from a supplier, a stock count and “call again” change the calculation', async () => {
  const { d, ft, abs } = ready();
  const a = await tell(ft.id, ft.approver, 'Prakash 4000 m kal bhej dega baaki 2 Jan ko'); assert.equal(a.way!.cost, 6600);
  G.decideGuide(ft.id, ft.approver, true); settle(d); assert.equal(ft.status, 'watching');
  const c = await tell(abs.id, abs.approver, 'Call Pune Resins again'); assert.equal(c.asks.length, 1); assert.ok(c.asks[0].text.length > 20); G.decideGuide(abs.id, abs.approver, true); assert.equal(abs.phase, 'ask'); settle(d); assert.equal(abs.status, 'needs_you');
  const s = await tell(abs.id, abs.approver, 'The store has only 100 kg'); assert.ok(s.before && s.before.usable <= 100);
});

test('own plan: what is not understood or not possible is said, never guessed', async () => {
  const { ft, list } = ready(), ask = async (t: string, w = ft) => tell(w.id, w.approver, t);
  assert.match((await ask('hmm achha theek')).question, /simple sentences/); assert.match((await ask('rate kam karwao')).question, /cannot negotiate/);
  assert.throws(() => G.decideGuide(ft.id, ft.approver, true), /nothing to decide/);
  assert.match((await ask('Not more than 10,000 extra')).understood.join(), /at most ₹10,000 extra/);
  const cheap = await ask('at most 100 rupees'); assert.ok(cheap.way!.cost <= 100); assert.equal(cheap.way!.covers, false); assert.ok(cheap.then, 'a plan that does not cover needs the CFO');
  const half = await ask('Buy only 2000 m from Tapewell and paint the wall blue'); assert.ok(half.question || half.missed.length, 'the part it did not understand is shown');
  const o = await ask('UV ink only 60 kg and aluminium sheet skip', list), n = list.orders.length; assert.equal(o.lines.length, 2);
  G.decideGuide(list.id, list.approver, true); assert.equal(list.orders.length, n - 1); assert.equal(list.orders.find((x) => x.part && o.lines.some((l) => l.id === x.id))!.qty, 60);
});

test('own plan: numbers in words are read, and a model may not bring in a new amount', async () => {
  const { d, ft } = ready(), a = await tell(ft.id, ft.approver, 'Tapewell se do hazaar meter hi lo'), b = await tell(ft.id, ft.approver, 'टेपवेल से सिर्फ दो हज़ार मीटर लो'); assert.equal(a.way!.cost, 21100); assert.equal(b.way!.cost, 21100);
  const lots = (t: string) => readReply(t, ctx).lots.map((l) => `${l.qty}@${l.date.slice(5)}`).join(' '); assert.equal(lots('dhai hazaar kal'), '2500@12-29'); assert.equal(lots('teen hazaar paanch sau kal'), '3500@12-29');
  assert.deepEqual(G.numbersIn('At most 3,000 m from Tapewell India on 4 January', d), ['3000']); assert.deepEqual(G.numbersIn('Foam tape 0.8 mm: do hazaar', d), ['2000']);
});

/* ---------- the team ---------- */

const { TEAM } = await import('../shared/team.ts');
const { checkPlan, checkList } = await import('../server/purchase/check.ts');

test('team: four agents work at the same time and hand their cases on, and nothing is ordered without the check and a yes', () => {
  const d = K.useWorld(loadWorld()); d.on = d.started = true; let most = 0, n = 0;
  while (K.busy(d) && n++ < 500) { K.tick(d); most = Math.max(most, K.teamNow(d).filter((t) => t.state === 'works').length); }
  assert.ok(most >= 3, `${most} at the same time`); assert.ok(K.teamNow(d).every((t) => t.cases > 0), 'every agent has had a case on the first day');
  const ft = d.work.find((w) => w.part === 'FT-08' && w.kind === 'rescue')!, way = d.hands.filter((h) => h.work === ft.id).map((h) => `${h.from}>${h.to}`);
  assert.deepEqual(way.slice(0, 3), ['Shortage agent>Follow-up agent', 'Follow-up agent>Shortage agent', 'Shortage agent>Ordering agent']);
  assert.ok(!d.world.deliveries.some((x) => x.po.startsWith('PO-4')), 'no order before the yes'); for (const w of d.work.filter((x) => x.status === 'needs_you')) assert.ok(w.checks?.list.every((c) => c.ok), w.title);
});

test('team: every right belongs to its own agents, the server refuses the others', () => {
  for (const right of [...new Set(TEAM.flatMap((m) => m.rights))]) for (const m of TEAM) if (m.rights.includes(right)) K.may(m.role, right); else assert.throws(() => K.may(m.role, right), /may not do this/);
  assert.deepEqual(TEAM.filter((m) => m.rights.includes('place orders')).map((m) => m.role), ['Ordering agent']);
});

test('team: the Ordering agent finds wrong plans and wrong lines by itself', () => {
  const { d, ft, list } = ready(), way = ft.ways[0], bad = (x: Partial<typeof way>) => checkPlan(d.world, ft, { ...structuredClone(way), ...x }).filter((c) => !c.ok).map((c) => c.text);
  assert.deepEqual(bad({}), []); assert.deepEqual(bad({ cost: way.cost - 500 }), ['The cost is added up right']);
  assert.ok(bad({ chosen: way.chosen.filter((c) => c.kind !== 'other_source') }).includes('The line keeps running'));
  const sub = d.world.sources.find((s) => s.part === 'FT-08' && s.supplier === 'Tapewell India')!; sub.approved = 'No'; assert.ok(bad({}).includes('Only approved suppliers')); sub.approved = 'Yes';
  const o = structuredClone(list.orders), one = o.find((x) => x.kind === 'order')!; one.rate += 5; assert.deepEqual(checkList(d.world, o).filter((c) => !c.ok).map((c) => c.text), ['Every price is the contract price']);
  // A wrong plan can not be approved, whoever says yes.
  ft.checks = null; sub.approved = 'No'; assert.throws(() => K.approveWork(ft.id, ft.approver), /Ordering agent found a mistake/); sub.approved = 'Yes';
});

test('team: rejected goods are claimed once, with the cause when it happens often', () => {
  const { d } = ready(), c = d.work.filter((w) => w.kind === 'replace'); assert.equal(c.length, 1); assert.equal(c[0].orders[0].amount, 3715);
  assert.ok(d.messages.some((m) => m.work === c[0].id && m.text.includes('the cause'))); d.checked = ''; settle(d); assert.equal(d.work.filter((w) => w.kind === 'replace').length, 1);
});

/* ---------- what an outside review found ---------- */

const { together, isReal } = await import('../server/purchase/replies.ts');
const { noDay, writePromise } = await import('../server/purchase/rescue.ts');

test('a refusal, a maybe, or a day that does not exist never becomes a promise', () => {
  const none = ['We cannot send 2000 tomorrow.', 'We might send 2000 tomorrow if the machine is repaired. Not confirmed.', '2000 ready, dispatch date is not confirmed.', 'We can send 2000 on 31 February.', '2000 on 31/02', 'kal 2000 nahi bhej payenge', '2000 kal nahi de sakte', 'shayad kal 2000 bhej denge, pakka nahi', 'कल 2000 नहीं भेज पाएंगे', 'शायद कल 2000 भेज देंगे',
    'If the machine is repaired, 2000 tomorrow', '2000 tomorrow, if the machine is repaired', '2000 tomorrow. Sorry, not possible.', 'We will try to send 2000 tomorrow', 'Can we send 2000 tomorrow?', '2000 ready hai, kal bataunga kab niklega', 'We won’t be able to dispatch 2000 by 31 Dec', '2000 ready, kal nahi', 'we cannot send 2000 today and 4000 tomorrow', '2000 on 20 December', '2000 ready', 'hopefully all of it leaves tomorrow', 'Agar payment aaya to 2000 kal',
    'Tomorrow 2000 is out of the question', '2000 tomorrow is very hard for us', '2000 kal ka plan cancel ho gaya', 'I doubt 2000 will leave tomorrow', '2000 delayed, was planned for tomorrow', '2000 kal nikal gaya', 'Between 1500 and 2000 tomorrow', '3 ton kal', '2000 tomorrow only after payment', '6000 dispatch 31 Dec se start hoga', 'No chance of 2000 tomorrow'];
  for (const t of none) { const a = readReply(t, ctx); assert.deepEqual(a.lots, [], t); assert.equal(a.no, false, t); assert.ok(a.unclear || a.payment, t); }
});

test('a clear promise next to a refusal is still read, and the rest is named as open', () => {
  const lots = (t: string) => { const a = readReply(t, ctx); return `${a.lots.map((l) => `${l.qty}@${l.date.slice(5)}`).join(' ')}${a.unclear ? ' open' : ''}`; };
  assert.equal(lots('Sorry, cannot send tomorrow. 2000 on 31 Dec.'), '2000@12-31 open');
  assert.equal(lots('2000 kal nikal jayega, baaki ka check karke batata hoon'), '2000@12-29 open');
  assert.equal(lots('2000 tomorrow, the rest might leave on 4 Jan'), '2000@12-29 open');
  assert.equal(lots('mould theek nahi hai, 4000 kal, baaki 6 Jan'), '4000@12-29 2000@01-06');
  assert.equal(lots('No problem, all of it leaves tomorrow'), '6000@12-29');
  assert.equal(lots('gaadi nahi mili thi. Poora kal nikal jayega'), '6000@12-29');
  assert.equal(lots('not today, 6000 tomorrow'), '6000@12-29');
  assert.equal(lots('we will send all by 31 Dec, no later than that'), '6000@12-31');
  assert.equal(lots('6000 on 2026-12-31'), '6000@12-31');
  assert.equal(lots('Machine kharab hai, 2000 kal bhej dunga pakka'), '2000@12-29 open');
  assert.equal(lots('Truck booked. 6000 will be dispatched on Thursday.'), '6000@12-31');
  assert.equal(lots('not 2000 but 1500 tomorrow'), '1500@12-29 open');
  assert.equal(readReply('3000 m foam tape kal nikal jayega', { ...ctx, names: 'Foam tape 0.8 mm' }).lots.length, 1);
});

test('Qwen or Claude cannot turn a refusal into a promise either', () => {
  const m = (qty: number, date: string) => ({ lots: [{ qty, date }], no: false, payment: false, unclear: '', reason: '', day: today });
  const no = readReply('We cannot send 2000 tomorrow.', ctx); assert.deepEqual(together(no, m(2000, '2026-12-29'), today).lots, []);
  const yes = readReply('2000 tomorrow, rest 4 Jan', ctx); assert.deepEqual(together(yes, m(3000, '2026-12-29'), today).lots, [], 'two readings, so it asks');
  assert.deepEqual(together(yes, { ...yes }, today).lots, yes.lots);
  const other = readReply('zwei Tausend morgen', ctx); assert.equal(together(other, m(2000, '2026-12-29'), today).lots.length, 1, 'a language the rules do not know');
  assert.deepEqual(together(other, m(2000, '2027-02-31'), today).lots, []); assert.equal(isReal('2028-02-29'), true); assert.equal(isReal('2027-02-29'), false);
});

test('a refusal typed by a person brings no material into the plan, and the agent asks again', async () => {
  const d = K.useWorld(loadWorld()); d.play = true; for (let i = 0; i < 12; i++) K.tick(d);
  const w = d.work.find((x) => x.part === 'FT-08' && x.kind === 'rescue')!, a = w.asks.find((x) => x.to === 'Tapewell India')!, tries = a.tries;
  await K.play(w.id, a.id, 'We cannot send 2000 tomorrow.'); assert.equal(a.answered, false); assert.equal(a.tries, tries + 1);
  assert.match(d.messages.at(-1)!.text, /How much is ready/);
  await K.play(w.id, a.id, '1000 tomorrow'); d.play = false; settle(d);
  assert.ok(w.ways.every((y) => y.chosen.filter((c) => c.supplier === 'Tapewell India').reduce((s, c) => s + c.qty, 0) <= 1000), 'not more than was promised');
});

test('only what somebody promised is counted', () => {
  const w = loadWorld(), x = w.deliveries.find((y) => y.po === 'PO-288')!, days = ledgers(w)[0].days;
  writePromise(w, x.id, readReply('2000 tomorrow', { today, ordered: x.qty, closed: [] }));
  const parts = w.deliveries.filter((y) => y.po === 'PO-288'), open = parts.find(noDay)!; assert.equal(parts.length, 2); assert.equal(open.qty, x.qty - 2000);
  assert.equal(comingOf(w, open, trust(w, open.supplier), days).at, days.length, 'without a day it is in no calculation');
  const d = K.useWorld(loadWorld()); settle(d);
  for (const r of d.work.filter((y) => y.kind === 'rescue')) for (const way of r.ways) for (const s of new Set(way.chosen.filter((c) => c.kind === 'other_source').map((c) => c.supplier))) {
    const said = r.asks.filter((q) => q.to === s && q.what === 'source').flatMap((q) => q.answer!.lots).reduce((n, l) => n + l.qty, 0); assert.ok(way.chosen.filter((c) => c.supplier === s).reduce((n, c) => n + c.qty, 0) <= said, s);
  }
});

test('with different packs the plan is never dearer than one found by trying all amounts', () => {
  let seed = 11; const rnd = (n: number) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n), w = loadWorld(); let n = 0;
  for (let round = 0; round < 600; round++) {
    const short = (1 + rnd(20)) * 100, balance = [-Math.round(short / 2), -short], k = 2 + rnd(2);
    const o: Option[] = Array.from({ length: k }, (_, i) => { const pack = [100, 200, 500, 1000][rnd(4)]; return { id: `o${i}`, kind: 'other_source', title: '', detail: '', supplier: `s${i}`, from: rnd(2), until: 9999, most: pack * (1 + rnd(6)), moq: pack, pack, whole: false, unitCost: 1 + rnd(12), fixedCost: rnd(3) * 2500, no: '', ref: '' }; });
    let best = Infinity; const go = (i: number, q: number[]) => { if (i === k) { if (balance.every((b, day) => b + q.reduce((a, x, j) => a + (o[j].from <= day ? x : 0), 0) >= 0)) best = Math.min(best, q.reduce((a, x, j) => a + (x ? o[j].fixedCost + o[j].unitCost * x + 1000 : 0), 0)); return; } for (let x = 0; x <= o[i].most; x += o[i].pack) go(i + 1, [...q, x]); }; go(0, []);
    if (best === Infinity) continue; n++;
    const way = waysFor(w, { days: ['a', 'b'], need: [0, 0], into: [0, 0], balance, usable: 0, part: 'x', plant: 1, key: 'x|1' } as unknown as Ledger, o)[0];
    assert.ok(way.covers); assert.ok(way.cost + way.chosen.length * 1000 <= best + 1, `round ${round}: ${way.cost + way.chosen.length * 1000} against ${best}`);
  }
  assert.ok(n > 300);
});

test('a missing, empty or cut data file stops the agents and is never read as zero', async () => {
  const fs = await import('node:fs'), { config } = await import('../server/config.ts'), old = config.dataDir, copy = path.join(dir, 'data'); (config as { dataDir: string }).dataDir = copy;
  const file = path.join(copy, 'purchase/stock.csv'), text = fs.readFileSync(file, 'utf8');
  try {
    fs.rmSync(file); assert.throws(() => loadWorld(), /stock\.csv is missing/);
    fs.writeFileSync(file, `${text.split('\n')[0]}\n`); assert.throws(() => loadWorld(), /stock\.csv is empty/);
    fs.writeFileSync(file, text.replace('state', 'status')); assert.throws(() => loadWorld(), /no column "state"/);
    fs.writeFileSync(file, text); assert.ok(loadWorld().stock.length > 10);
  } finally { (config as { dataDir: string }).dataDir = old; }
});
