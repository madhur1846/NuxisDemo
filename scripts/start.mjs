// Starts the demo: installs what is missing, builds the screens if needed, starts the server and opens the browser.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`\n  This needs Node.js 22.13 or newer. This computer has ${process.versions.node}.\n  Get the LTS version at https://nodejs.org, then start again.\n`);
  process.exit(1);
}
if (!existsSync('.env')) copyFileSync('.env.example', '.env');
process.loadEnvFile('.env');

const run = (cmd, args, text) => {
  console.log(`\n  ${text}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) { console.error('\n  That did not work. Check the internet connection and start again.\n'); process.exit(1); }
};
if (!existsSync('node_modules/tsx') || !existsSync('node_modules/express') || !existsSync('node_modules/@anthropic-ai/sdk')) run('npm', ['install', '--no-fund', '--no-audit'], 'First start: installing. This takes about a minute.');
if (!existsSync('web/dist/index.html')) run('npm', ['run', 'build'], 'Building the screens.');

const url = `http://localhost:${process.env.PORT || 4000}`;
const isUp = async () => { try { return (await fetch(`${url}/api/state`)).ok; } catch { return false; } };
const openBrowser = () => {
  if (process.env.NO_OPEN) return;
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {});
};
// If the demo is already open, close it and start it again, so a changed .env or a new version counts.
if (await isUp()) {
  const out = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' }).stdout ?? '';
  const pids = out('lsof', ['-ti', `tcp:${process.env.PORT || 4000}`, '-sTCP:LISTEN']).split('\n').filter(Boolean);
  const ours = pids.filter((p) => out('ps', ['-o', 'command=', '-p', p]).includes('server/index.ts'));
  if (!ours.length) { console.log(`\n  The demo is already running at ${url}. Close its Terminal window first if you want a fresh start.\n`); openBrowser(); process.exit(0); }
  console.log('\n  Closing the demo that was already open.');
  ours.forEach((p) => process.kill(Number(p), 'SIGTERM'));
  for (let i = 0; i < 40 && (await isUp()); i++) await new Promise((r) => setTimeout(r, 150));
}

const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', 'tsx', 'server/index.ts'], { stdio: 'inherit' });
server.on('exit', (code) => process.exit(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => server.kill('SIGTERM'));
for (let i = 0; i < 60; i++) { if (await isUp()) { openBrowser(); break; } await new Promise((r) => setTimeout(r, 250)); }
