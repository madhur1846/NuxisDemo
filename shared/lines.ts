// The checked lines of an item, sorted into what is wrong, what is still open and what is fine.
import type { Line } from './types.ts';

export type Tone = 'wrong' | 'ask' | 'ok';
const FINE = /^(agrees|accept|tax credit|tds|approved|met\b|received|done|in time|both fine|covered|under the limit|within|past\b|timing|correct|right\b|fine|matches)/i;
const OPEN = /proof|^ask|we owe|book it|bill it|expected|waits|at risk|confirm|unclear/i;
export const toneOf = (result: string): Tone => (FINE.test(result) ? 'ok' : OPEN.test(result) ? 'ask' : 'wrong');

export interface Group { result: string; tone: Tone; lines: number; amount: number }
const RANK: Record<Tone, number> = { wrong: 0, ask: 1, ok: 2 };
/** The lines in the order the screen shows them: the wrong ones first when there are many, and extra finds at the end. */
export function inOrder(lines: Line[]): number[] {
  const main = lines.filter((l) => !l.extra), groups = groupsOf(main), sorted = main.length > 4 && groups.length > 1;
  const rank = (l: Line) => (l.extra ? 99 : sorted ? groups.findIndex((g) => g.result === l.result) : 0);
  return lines.map((_, i) => i).sort((a, b) => rank(lines[a]) - rank(lines[b]) || a - b);
}

/** How much of the total is wrong. Extra finds are not part of the total. */
export const disputedOf = (lines: Line[]): number => lines.filter((l) => !l.extra && toneOf(l.result) === 'wrong').reduce((a, l) => a + l.amount, 0);

/** One group for each result, the wrong ones first. */
export function groupsOf(lines: Line[]): Group[] {
  const map = new Map<string, Group>();
  for (const l of lines) {
    const g = map.get(l.result) ?? { result: l.result, tone: toneOf(l.result), lines: 0, amount: 0 };
    map.set(l.result, { ...g, lines: g.lines + 1, amount: g.amount + l.amount });
  }
  return [...map.values()].sort((a, b) => RANK[a.tone] - RANK[b.tone] || b.amount - a.amount);
}
