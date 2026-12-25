// Qwen on this computer, for free testing. The app starts the model server when somebody chooses Qwen and stops it afterwards.
// The server (mlx-vlm) speaks the same API as Claude, so the agent itself is the same.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import { config } from '../config.ts';
import { changed } from '../events.ts';

export type QwenState = 'off' | 'missing' | 'starting' | 'ready' | 'failed';
let state: QwenState = 'off', child: ChildProcess | null = null, waiting: Promise<void> | null = null;

export const qwenUrl = () => config.qwen.url || `http://127.0.0.1:${config.qwen.port}`;
export const qwenState = (): QwenState => (state === 'off' && !config.qwen.url && !existsSync(config.qwen.python) ? 'missing' : state);
const set = (s: QwenState) => { state = s; changed(); };

async function isUp() {
  try {
    const r = await fetch(`${qwenUrl()}/health`, { signal: AbortSignal.timeout(2000) });
    const h = await r.json() as { loaded_model?: string; model_ready?: boolean };
    return r.ok && h.model_ready !== false && (!h.loaded_model || h.loaded_model.includes(path.basename(config.qwen.model)));
  } catch { return false; }
}

async function open() {
  if (config.qwen.url || await isUp()) return set('ready');
  if (qwenState() === 'missing') throw new Error('Qwen is not set up on this computer. See “Qwen” in README.md.');
  set('starting');
  mkdirSync(config.storeDir, { recursive: true });
  const log = openSync(path.join(config.storeDir, 'qwen.log'), 'w');
  const { ANTHROPIC_API_KEY: _key, ...env } = process.env;
  // Offline: the model has to be on this computer already. Nothing is downloaded.
  const mine = child = spawn(config.qwen.python, ['-m', 'mlx_vlm.server', '--model', config.qwen.model, '--host', '127.0.0.1', '--port', String(config.qwen.port)], { env: { ...env, HF_HUB_OFFLINE: '1' }, stdio: ['ignore', log, log] });
  let gone = false;
  mine.on('error', () => { gone = true; }).on('exit', () => { gone = true; if (child === mine) { child = null; if (state === 'ready') set('off'); } });
  for (let i = 0; i < 240; i++) {
    if (gone) break;
    if (await isUp()) return set('ready');
    await new Promise((r) => setTimeout(r, 500));
  }
  if (child === mine) { mine.kill(); child = null; set('failed'); }
  throw new Error('Qwen did not start. The reason is in storage/qwen.log.');
}

/** Resolves when Qwen can answer. */
export const startQwen = () => (state === 'ready' ? Promise.resolve() : (waiting ??= open().finally(() => { waiting = null; })));
/** Gives the memory back. */
export function stopQwen() { const c = child; child = null; c?.kill(); if (state !== 'off') set('off'); }

for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(s, () => { child?.kill(); process.exit(0); });
process.once('exit', () => { child?.kill(); });
