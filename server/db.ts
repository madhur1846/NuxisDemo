import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import type { Action, AuditRow, Finding, Item, ItemDetail, Row, Step } from '../shared/types.ts';
import { disputedOf } from '../shared/lines.ts';

mkdirSync(config.storeDir, { recursive: true });
export const db = new DatabaseSync(path.join(config.storeDir, 'nuxis.db'));
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY, job TEXT, kind TEXT, ref TEXT, party TEXT, plant INTEGER, amount REAL, due TEXT, reason TEXT, file TEXT,
  status TEXT DEFAULT 'new', by TEXT, approver TEXT DEFAULT '', headline TEXT DEFAULT '', note TEXT DEFAULT '',
  seconds REAL DEFAULT 0, ord REAL DEFAULT 0, decided_by TEXT DEFAULT '', record TEXT DEFAULT '{}', finding TEXT
);
CREATE TABLE IF NOT EXISTS steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT, n INTEGER, by TEXT, tool TEXT, text TEXT, detail TEXT, file TEXT, rows TEXT, at TEXT
);
CREATE TABLE IF NOT EXISTS actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT, kind TEXT, title TEXT, amount REAL, recipient TEXT, subject TEXT, body TEXT,
  mode TEXT, status TEXT, by TEXT DEFAULT '', at TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, who TEXT, what TEXT, item TEXT, more TEXT, hash TEXT
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
`);
// A log from before 25 Dec 2026 has no pointer to the step yet.
if (!db.prepare('PRAGMA table_info(audit)').all().some((c) => (c as { name: string }).name === 'ref')) db.exec("ALTER TABLE audit ADD COLUMN ref TEXT DEFAULT ''");

type Raw = Record<string, any>;
const plain = (row: Raw): Raw => ({ ...row });

export const now = () => new Date().toISOString();

export function getSetting<T>(key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as Raw | undefined;
  return row ? JSON.parse(row.value) : fallback;
}
export function setSetting(key: string, value: unknown) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

const ITEM_COLUMNS = 'id, job, kind, ref, party, plant, amount, due, reason, file, status, by, approver, headline, note, seconds, ord, decided_by';
export const listItems = () => db.prepare(`SELECT ${ITEM_COLUMNS}, CASE WHEN job = 'payments' AND status NOT IN ('new', 'working') THEN finding END AS found FROM items ORDER BY ord, id`).all().map((r) => {
  const { found, ...row } = plain(r as Raw), item = row as unknown as Item;
  return item.job === 'payments' ? { ...item, disputed: found ? disputedOf((JSON.parse(String(found)) as Finding).lines) : null } : item;
});
export const hasItem = (id: string) => !!db.prepare('SELECT 1 FROM items WHERE id = ?').get(id);

/** Steps that wait because a person said so, with the words of that person. */
export const heldKey = (id: string) => `held:${id}`;
export function getItem(id: string): ItemDetail | null {
  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Raw | undefined;
  if (!row) return null;
  const waits = getSetting<Record<string, string>>(heldKey(id), {});
  return {
    ...(plain(row) as Item),
    record: JSON.parse(row.record),
    finding: row.finding ? JSON.parse(row.finding) : null,
    steps: db.prepare('SELECT * FROM steps WHERE item = ? ORDER BY n').all(id).map((s) => ({ ...plain(s as Raw), rows: JSON.parse((s as Raw).rows) }) as unknown as Step),
    actions: db.prepare('SELECT id, kind, title, amount, recipient AS "to", subject, body, mode, status, by, at FROM actions WHERE item = ? ORDER BY id').all(id).map((a) => { const x = plain(a as Raw) as Action, held = x.status === 'proposed' ? waits[x.id] : ''; return held ? { ...x, held } : x; }),
  };
}

export function addItem(item: Partial<Item> & { id: string }, record: Row) {
  db.prepare(`INSERT INTO items (id, job, kind, ref, party, plant, amount, due, reason, file, ord, record) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(item.id, item.job!, item.kind!, item.ref!, item.party!, item.plant ?? 1, item.amount ?? 0, item.due ?? '', item.reason ?? '', item.file ?? '', item.ord ?? 0, JSON.stringify(record));
}

export function updateItem(id: string, patch: Partial<Item> & { finding?: Finding | null }) {
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (!keys.length) return;
  const values = keys.map((k) => (k === 'finding' ? (patch.finding ? JSON.stringify(patch.finding) : null) : (patch[k] as string | number | null)));
  db.prepare(`UPDATE items SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...values, id);
}

export function addStep(item: string, step: Omit<Step, 'id' | 'n' | 'at'>): Step {
  const last = db.prepare('SELECT COALESCE(MAX(n), 0) AS n FROM steps WHERE item = ?').get(item) as Raw;
  const full = { ...step, n: last.n + 1, at: now() };
  const res = db.prepare('INSERT INTO steps (item, n, by, tool, text, detail, file, rows, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(item, full.n, full.by, full.tool, full.text, full.detail, full.file, JSON.stringify(full.rows), full.at);
  return { ...full, id: Number(res.lastInsertRowid) };
}
export const clearSteps = (item: string) => db.prepare('DELETE FROM steps WHERE item = ?').run(item);

export function addAction(item: string, a: Omit<Action, 'id' | 'by' | 'at'>) {
  db.prepare('INSERT INTO actions (item, kind, title, amount, recipient, subject, body, mode, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(item, a.kind, a.title, a.amount, a.to, a.subject, a.body, a.mode, a.status);
}
export const clearProposed = (item: string) => db.prepare(`DELETE FROM actions WHERE item = ? AND status = 'proposed'`).run(item);
export const clearActions = (item: string) => db.prepare('DELETE FROM actions WHERE item = ?').run(item);
export const markAction = (id: number, status: Action['status'], by: string, subject: string, body: string) =>
  db.prepare('UPDATE actions SET status = ?, by = ?, at = ?, subject = ?, body = ? WHERE id = ?').run(status, by, now(), subject, body, id);
/** A step that a person changed keeps its place, so the line it belongs to still finds it. */
export function changeAction(item: string, old: Action, a: Pick<Action, 'kind' | 'title' | 'amount' | 'to' | 'subject' | 'body'>) {
  db.prepare('UPDATE actions SET kind = ?, title = ?, amount = ?, recipient = ?, subject = ?, body = ? WHERE id = ?').run(a.kind, a.title, a.amount, a.to, a.subject, a.body, old.id);
  const finding = getItem(item)!.finding;
  if (finding && old.title !== a.title) updateItem(item, { finding: { ...finding, lines: finding.lines.map((l) => (l.does === old.title ? { ...l, does: a.title } : l)) } });
}
export const allActions = () =>
  db.prepare('SELECT a.*, i.job, i.party, i.ref FROM actions a JOIN items i ON i.id = a.item').all().map((r) => plain(r as Raw));

// Each audit row carries a hash of the row before it, so a changed or deleted row can be found.
const seal = (prev: string, r: Omit<AuditRow, 'id' | 'hash'>) => createHash('sha256').update([prev, r.at, r.who, r.what, r.item, r.more, ...(r.ref ? [r.ref] : [])].join('|')).digest('hex');
/** ref points to the exact step of the AI Purchase Executive that the line is about. */
export function audit(who: string, what: string, item = '', more = '', ref = '') {
  const last = db.prepare('SELECT hash FROM audit ORDER BY id DESC LIMIT 1').get() as Raw | undefined;
  const row = { at: now(), who, what, item, more, ref };
  db.prepare('INSERT INTO audit (at, who, what, item, more, ref, hash) VALUES (?, ?, ?, ?, ?, ?, ?)').run(row.at, who, what, item, more, ref, seal(last?.hash ?? '', row));
}
export const listAudit = () => db.prepare('SELECT * FROM audit ORDER BY id DESC').all().map((r) => plain(r as Raw) as AuditRow);
export function checkAudit() {
  let prev = '';
  const rows = listAudit().reverse();
  for (const r of rows) {
    if (seal(prev, r) !== r.hash) return { ok: false, rows: rows.length, brokenAt: r.id };
    prev = r.hash;
  }
  return { ok: true, rows: rows.length, brokenAt: 0 };
}

/** Empties everything except the settings named here. */
export function wipe(keep: string[] = []) {
  db.exec('DELETE FROM items; DELETE FROM steps; DELETE FROM actions; DELETE FROM audit;');
  db.prepare(`DELETE FROM settings WHERE key NOT IN (${keep.map(() => '?').join(', ')})`).run(...keep);
  rmSync(config.outboxDir, { recursive: true, force: true });
}
