// Finds the text of a mark on a paper. The server uses it for pictures, the screen for emails and tables.
import type { Mark, Row } from './types.ts';

/** Letters and digits only. O and 0, and I, L and 1, look the same to a reader of pictures. */
export const plain = (s: string) => s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^A-Z0-9]/g, '');

/** A word on a picture: text, left, top, width, height, line. */
export type Word = [string, number, number, number, number, number];

export function boxOf(words: Word[], on: string, near = ''): Mark['box'] {
  const lines = new Map<number, Word[]>();
  for (const w of words) lines.set(w[5], [...(lines.get(w[5]) ?? []), w]);
  const want = plain(on);
  if (!want) return undefined;
  for (const line of lines.values()) {
    if (near && !plain(line.map((w) => w[0]).join('')).includes(plain(near))) continue;
    for (let i = 0; i < line.length; i++) {
      let got = '';
      for (let j = i; j < line.length && got.length < want.length; j++) {
        got += plain(line[j][0]);
        if (got !== want || !plain(line[i][0])) continue;
        const part = line.slice(i, j + 1).filter((w) => plain(w[0]));
        const x = Math.min(...part.map((w) => w[1])), y = Math.min(...part.map((w) => w[2]));
        return [x, y, Math.max(...part.map((w) => w[1] + w[3])) - x, Math.max(...part.map((w) => w[2] + w[4])) - y];
      }
    }
  }
}

/** True when the cell has this text. PO-1 is not in PO-10. */
const holds = (cell: string, part: string) => { const at = cell.toLowerCase().indexOf(part.toLowerCase()); return at >= 0 && !(/\d$/.test(part) && /\d/.test(cell[at + part.length] ?? '')); };
const number = (s: string) => { const t = s.replace(/^\s*(₹|Rs\.?)\s*|,|\s/gi, ''); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
/** The columns of a table row that a mark points at. */
export function cellsOf(row: Row, m: Mark): string[] {
  if (!m.on || (m.near && !Object.values(row).some((v) => holds(v, m.near!)))) return [];
  const cols = Object.keys(row), n = number(m.on);
  const same = cols.filter((c) => row[c].toLowerCase() === m.on.toLowerCase() || (!Number.isNaN(n) && number(row[c]) === n));
  // A number has to fill the cell. Words may be a part of it.
  return same.length || !Number.isNaN(n) || m.on.length < 4 ? same.slice(0, 1) : cols.filter((c) => holds(row[c], m.on)).slice(0, 1);
}

/** Where the text of a mark starts and ends in an email. A new line counts as a space. */
export function spanOf(text: string, on: string): [number, number] | null {
  const words = on.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const hit = words.length ? new RegExp(words.join('\\s+'), 'i').exec(text) : null;
  return hit && [hit.index, hit.index + hit[0].length];
}
