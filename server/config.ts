import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const num = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return process.env[name] && Number.isFinite(value) ? value : fallback;
};

export const config = {
  port: num('PORT', 4000),
  dataDir: path.resolve(ROOT, process.env.DATA_DIR || 'data'),
  storeDir: path.resolve(ROOT, process.env.STORE_DIR || 'storage'),
  outboxDir: path.resolve(ROOT, process.env.OUTBOX_DIR || 'outbox'),
  apiKey: (process.env.ANTHROPIC_API_KEY || '').trim(),
  model: process.env.CLAUDE_MODEL || 'claude-sonnet-5-6',
  effort: (process.env.AI_EFFORT || 'medium') as 'low' | 'medium' | 'high',
  // Dollars. Claude stops when the estimated cost reaches this. Can be changed on the AI control page.
  spendLimit: num('AI_SPEND_LIMIT', 1),
  // Qwen on this computer, for free testing. The Python that has mlx-vlm in it, and a model that is already downloaded.
  qwen: {
    python: process.env.QWEN_PYTHON || path.join(ROOT, '.qwen', 'bin', 'python'),
    model: process.env.QWEN_MODEL || 'mlx-community/Qwen3-VL-4B-Instruct-4bit',
    port: num('QWEN_PORT', 8099),
    url: process.env.QWEN_URL || '',
  },
  // Pause between steps, so people can follow the screen.
  stepMs: num('STEP_MS', 1100),
  // How long a finished investigation stays on the live screen.
  holdMs: num('HOLD_MS', 6000),
};
