// The mistakes the agent has caught so far on the item it is working on, so the screen can mark each one the moment it is found.
import { TABLES, type TableName } from './data.ts';
import { CASES } from './practice/cases.ts';
import { LINKS } from './practice/links.ts';
import { cellsOf } from '../shared/marks.ts';
import type { Caught, Mark, Step } from '../shared/types.ts';

// Only for items in progress. A finished item keeps its marks in its finding.
const open = new Map<string, Caught>();
export const caughtOn = (id: string): Caught | undefined => open.get(id);
export const forget = (id: string) => { open.delete(id); };

const same = (a: Mark, b: Mark) => a.file === b.file && a.on === b.on && (a.near ?? '') === (b.near ?? '');
/** Adds a mark. With "front" the screen turns to it. False when it was already there. */
export function add(id: string, mark: Mark, front: boolean): boolean {
  const c = open.get(id) ?? { marks: [], now: null };
  if (c.marks.some((m) => same(m, mark))) return false;
  const marks = [...c.marks, mark];
  open.set(id, { marks, now: front ? marks.length - 1 : c.now });
  return true;
}
/** The agent goes on, so the screen follows its next paper again. */
export const lookAway = (id: string) => { const c = open.get(id); if (c) open.set(id, { ...c, now: null }); };

/** True when one of the steps opened the paper, or the row of the table, that a mark stands on. */
const seen = (m: Mark, steps: Step[]) => steps.some((s) => s.file === m.file && (!m.on || !/\.csv$/.test(m.file) || s.rows.some((r) => cellsOf(r, m).length)));

/** The papers and tables a saved answer opens. A place on any other paper cannot be waited for. */
const opens = (key: string) => new Set((CASES[key]?.steps ?? []).map(([tool, x]) => (tool === 'open_paper' ? String(x.path) : tool === 'find_records' ? TABLES[x.table as TableName] : '')));
// This is the answer to the whole statement, so it comes last.
const LAST = 'We owe ₹2,36,000, not this';

/**
 * The places of a saved answer that the agent can know after these steps. A proof counts when its paper is open.
 * A mistake, or anything said about the item's own paper, counts when the agent has also seen the other papers that belong to it, because one paper alone does not prove it.
 */
export function knownBy(key: string, own: string, marks: Mark[], steps: Step[]): Mark[] {
  const later = opens(key), groups = Object.values(LINKS[key] ?? {}).map(([places]) => places);
  return marks.filter((m) => {
    if (!seen(m, steps)) return false;
    if (m.tone === 'proof' && m.file !== own) return true;
    if (m.title === LAST) return false;
    const others = marks.filter((x) => x.file !== m.file && groups.some((g) => g.includes(m.title) && g.includes(x.title)));
    return others.every((x) => seen(x, steps) || !later.has(x.file)) && (!others.length || others.some((x) => seen(x, steps)));
  });
}
