// Runs the live agent on the main cases and compares the amounts with the known answers.
// Uses your API key, so it costs money (about $0.10 a case).
//   npm run check-agent                  six main cases
//   npm run check-agent -- PO-2     only the cases you name
//   npm run check-agent -- --all         every case
//   npm run check-agent -- --qwen        with Qwen on this computer, free
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const all = process.argv.includes('--all');
process.env.AI_SPEND_LIMIT = all ? '3' : '1';
process.env.STORE_DIR = mkdtempSync(path.join(os.tmpdir(), 'nuxis-check-'));
const { config, ROOT } = await import('../server/config.ts');
const { getItem, getSetting, listItems } = await import('../server/db.ts');
const { intake } = await import('../server/intake.ts');
const { CASES } = await import('../server/practice/cases.ts');
const { explain, hasKey, runLive } = await import('../server/agent/live.ts');
const { Numbers } = await import('../server/agent/tools.ts');

const model = process.argv.includes('--qwen') ? 'qwen' : 'claude';
if (model === 'claude' && !hasKey()) { console.log('\nNo API key yet. Put it in the .env file after ANTHROPIC_API_KEY= and run this again.\n'); process.exit(1); }
const MAIN = ['PRP-1', 'PO-28', 'CCS-01', 'RCPT-1', 'Pinnacle Mouldtech Pvt Ltd', 'PO-2'];
intake(true);
const keyOf = (i: { kind: string; party: string; ref: string }) => (i.kind === 'statement' ? i.party : i.ref);
const items = listItems().filter((i) => (all ? CASES[keyOf(i)] : (names.length ? names : MAIN).includes(keyOf(i))));
const answers: Record<string, unknown> = {};
console.log(`\nChecking ${items.length} cases with ${model === 'qwen' ? config.qwen.model : `${config.model}, effort ${config.effort}`}.\n`);
let good = 0;
for (const i of items) {
  const item = getItem(i.id)!, want = CASES[keyOf(i)].finish, t0 = Date.now(), numbers = new Numbers();
  numbers.add(JSON.stringify(item.record)); numbers.add(String(item.amount));
  try {
    let steps = 0;
    const got = await runLive(model, item, numbers, async () => { steps++; }, async () => {});
    answers[keyOf(i)] = got;
    const text = JSON.stringify(got).replace(/(\d),(?=\d)/g, '$1');
    const amounts = [...new Set(want.actions.map((a) => a.amount).filter((a) => a > 0))];
    const missing = amounts.filter((a) => !new RegExp(`(?<!\\d)${a}(?!\\d)`).test(text));
    if (!missing.length) good++;
    console.log(`${missing.length ? '✗' : '✓'} ${keyOf(i)}  ${((Date.now() - t0) / 1000).toFixed(0)} s, ${steps} steps\n    ${got.headline}${missing.length ? `\n    Expected but not found: ${missing.map((m) => m.toLocaleString('en-IN')).join(', ')}` : ''}`);
  } catch (e) { console.log(`✗ ${keyOf(i)}  ${explain(e, model)}`); if (/key|credit|limit|reached/i.test(explain(e, model))) break; }
}
console.log(`\n${good} of ${items.length} gave all the expected amounts. Estimated cost: $${getSetting('usage', { cost: 0 }).cost.toFixed(2)}\n`);
const out = path.join(ROOT, 'storage', 'check-agent.json');
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(answers, null, 1));
console.log(`Full answers: ${out}\n`);
process.exit(0);
