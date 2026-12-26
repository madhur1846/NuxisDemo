// The longer explanations: every sum in them is worked out again here, and every saved line has one.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DETAILS } from '../server/practice/details.ts';
import { LINKS } from '../server/practice/links.ts';
import { CASES } from '../server/practice/cases.ts';

const day = (s: string) => s.replace(/(\d+) (December|January)/g, (_, d, m) => String(Number(d) + (m === 'January' ? 31 : 0)));
export const work = (how: string): number => {
  let s = day(how).replace(/[₹,]/g, ''); const gst = s.match(/ \+ (\d+)% GST$/); if (gst) s = s.slice(0, gst.index);
  s = s.replace(/([\d.]+)%/g, '($1/100)').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/[a-z]+/gi, '');
  assert.match(s, /^[\d.+\-*/() ]+$/, how);
  return Number(new Function(`return ${s}`)()) * (gst ? 1 + Number(gst[1]) / 100 : 1);
};
const result = (s: string) => Number(s.replace(/[₹,]/g, '').match(/[\d.]+/)![0]);

test('every sum on a problem page is right', () => {
  let n = 0;
  for (const [key, lines] of Object.entries(DETAILS)) for (const [what, d] of Object.entries(lines)) for (const [name, how, is] of d.sum) { n++; assert.ok(Math.abs(work(how) - result(is)) < 0.51, `${key} ${what} ${name}: ${how} is ${work(how)}, not ${is}`); }
  assert.ok(n > 60);
});

test('every saved line with a proof also has the longer explanation, and no text is left over', () => {
  for (const [key, lines] of Object.entries(LINKS)) for (const what of Object.keys(lines)) assert.ok(DETAILS[key]?.[what], `${key} ${what}`);
  for (const [key, lines] of Object.entries(DETAILS)) for (const what of Object.keys(lines)) assert.ok(CASES[key].finish.lines.some((l) => l.what === what), `${key} ${what}`);
});
