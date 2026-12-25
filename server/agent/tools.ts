// The tools Claude can use. Each one only reads the data folder or does arithmetic, except finish_case, which hands over the result.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type Anthropic from '@anthropic-ai/sdk';
import { TABLES, TABLE_NAMES, company, findRecords, kindOf, readText, safePath, searchPapers } from '../data.ts';
import { matchBill } from '../rules.ts';
import { rules } from '../permissions.ts';
import { wordsOf } from '../marks.ts';
import type { ItemDetail, Row } from '../../shared/types.ts';

const why = z.string().max(220).describe('One short plain-English sentence for the person watching: what you are checking now, and why.');

export const Finish = z.object({
  headline: z.string().max(90).describe('The result in one line, under 70 characters. Example: "20 kg failed quality. Pay for 980 kg."'),
  finding: z.string().max(700).describe('What happened and why, in two or three short plain sentences.'),
  lines: z.array(z.object({
    what: z.string().max(80), record: z.string().max(120).describe('What our own record says, short'), found: z.string().max(140).describe('What the document or other record says, short'),
    amount: z.number().describe('Rupees for this line, 0 if none'), result: z.string().max(40).describe('One to three words, such as Agrees, Too high, Dispute, Accept'),
    extra: z.boolean().optional().describe('true only for money you found beside the question itself, such as a price increase nobody billed. Leave it out for every other line.'),
  })).max(12).describe('The comparison, one line per point checked'),
  sure: z.enum(['high', 'medium', 'low']),
  sure_why: z.string().max(200),
  evidence: z.array(z.object({ file: z.string().describe('Path of a file you opened, or a table name'), says: z.string().max(200) })).max(8),
  marks: z.array(z.object({
    file: z.string().describe('Path of the paper or email, or a table name'),
    on: z.string().max(160).describe('The exact text printed there, one amount or one short phrase, such as "1,000" or "72.00"'),
    near: z.string().max(120).optional().describe('Other text on the same line or row, to find the right one, such as the document number or the rate'),
    tone: z.enum(['problem', 'proof']).describe('problem: the mistake is here. proof: this line proves it'),
    title: z.string().max(90).describe('What is wrong here, in a few words'), why: z.string().max(300).describe('One or two short sentences with the amount'),
  })).max(12).optional().describe('The places on the papers to highlight. Start with the place of the mistake.'),
  actions: z.array(z.object({
    kind: z.enum(['rematch', 'confirm_order', 'reject_bill', 'ask_colleague', 'message', 'pay_part', 'claim_money', 'change_record', 'cfo_approval']),
    title: z.string().max(140).describe('What will be done, starting with a verb'),
    amount: z.number().min(0).describe('Rupees this action is about, 0 if none. Must come from a record or from calculate.'),
    to: z.string().max(120).describe('Email address, or team name for ask_colleague. Empty for ERP changes.'),
    subject: z.string().max(160), body: z.string().max(1800).describe('Full message text for message, claim_money and ask_colleague. Empty for ERP changes.'),
  })).min(1).max(12),
});
export type FinishInput = z.infer<typeof Finish>;

const SCHEMAS = {
  find_records: z.object({ why, table: z.enum(TABLE_NAMES), search: z.string().describe('Text to look for in any column, such as an order number or supplier name. Use | between alternatives. Empty returns the whole table.') }),
  search_papers: z.object({ why, query: z.string().describe('Words to look for in file names, mail subjects and mail text, such as a supplier name') }),
  open_paper: z.object({ why, path: z.string().describe('Path from search_papers or from a record') }),
  match_bill: z.object({ why, invoice: z.string(), po: z.string(), qty: z.number(), rate: z.number(), gst_pct: z.number(), total: z.number(), buyer_gstin: z.string().describe('GSTIN of the buyer printed on the bill, or empty') }),
  calculate: z.object({ why, expression: z.string().max(200).describe('Arithmetic only, such as (54 - 51.5) * 40000 * 1.18'), unit: z.string().max(12).optional().describe('Only when the result is not rupees, such as kg or pcs') }),
  finish_case: Finish,
};
export type ToolName = keyof typeof SCHEMAS;

const HELP: Record<ToolName, string> = {
  find_records: `Look up rows in the ERP, bank and GST exports. Tables: ${Object.keys(TABLES).join(', ')}.`,
  search_papers: 'Find papers and emails: contracts, price approvals, quality reports, signed receipts, mailboxes, statement papers, customer files. Returns paths to open.',
  open_paper: 'Open one paper or email and read it. Pictures are shown to you as images.',
  match_bill: 'Run the fixed matching rules on a bill (order, receipt, price, tax, duplicate). Returns the difference and the payable amount.',
  calculate: 'Work out a number. Use it for every total, difference and tax amount instead of doing the sum yourself.',
  finish_case: 'Hand over the result. Call this once, when the evidence is enough or when you know what is missing.',
};

export const toolList: Anthropic.Beta.Messages.BetaTool[] = (Object.keys(SCHEMAS) as ToolName[]).map((name) => {
  const { $schema: _drop, ...schema } = z.toJSONSchema(SCHEMAS[name]) as Record<string, unknown>;
  return { name, description: HELP[name], input_schema: schema as Anthropic.Beta.Messages.BetaTool['input_schema'] };
});

export interface ToolRun {
  content: string | Anthropic.Beta.Messages.BetaToolResultBlockParam['content'];
  isError?: boolean;
  step?: { text: string; detail: string; file: string; rows: Row[] };
  finish?: FinishInput;
}

/** Remembers every number the agent has seen in records or worked out, so amounts it did not work out can be caught. */
export class Numbers {
  private seen = new Set<number>();
  add(text: string) { for (const m of text.replace(/(\d),(?=\d)/g, '$1').matchAll(/\d+(?:\.\d+)?/g)) this.seen.add(Math.round(Number(m[0]))); }
  has(value: number) { const v = Math.round(value); return v === 0 || [v - 1, v, v + 1].some((x) => this.seen.has(x)); }
}

export function sum(expression: string) {
  const text = expression.replace(/[,₹]/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!/^[\d+\-*/(). ]+$/.test(text)) throw new Error('Use numbers and + - * / ( ) only.');
  const value = Function(`"use strict"; return (${text});`)() as number;
  if (!Number.isFinite(value)) throw new Error('That sum has no answer.');
  return Math.round(value * 100) / 100;
}

const money = (v: number) => v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const label = (name: string) => name.replace(/_/g, ' ');

export function runTool(name: string, input: unknown, item: ItemDetail, numbers: Numbers): ToolRun {
  const schema = SCHEMAS[name as ToolName];
  if (!schema) return { content: `There is no tool called ${name}.`, isError: true };
  let parsed = schema.safeParse(input);
  // A mark is a help for the reader. A bad one must not cost another round with the model.
  if (!parsed.success && name === 'finish_case' && parsed.error.issues.every((i) => i.path[0] === 'marks')) parsed = schema.safeParse({ ...(input as object), marks: undefined });
  if (!parsed.success) return { content: `The input does not fit: ${z.prettifyError(parsed.error)}`, isError: true };
  try {
    switch (name as ToolName) {
      case 'find_records': {
        const a = parsed.data as z.infer<typeof SCHEMAS.find_records>;
        const rows = findRecords(a.table, a.search), text = JSON.stringify(rows.slice(0, 60));
        numbers.add(text);
        return { content: rows.length ? text : `No rows in ${a.table} for "${a.search}".`, step: { text: a.why, detail: `${rows.length || 'No'} row${rows.length === 1 ? '' : 's'} in ${label(a.table)}`, file: TABLES[a.table], rows: rows.slice(0, 20) } };
      }
      case 'search_papers': {
        const a = parsed.data as z.infer<typeof SCHEMAS.search_papers>;
        const hits = searchPapers(a.query);
        return { content: hits.length ? JSON.stringify(hits) : `No papers for "${a.query}".`, step: { text: a.why, detail: hits.length ? `Found ${hits.length} paper${hits.length === 1 ? '' : 's'}` : 'Nothing found', file: '', rows: hits.slice(0, 6).map((h) => ({ paper: path.basename(h.path), folder: path.dirname(h.path) })) } };
      }
      case 'open_paper': {
        const a = parsed.data as z.infer<typeof SCHEMAS.open_paper>;
        const kind = kindOf(a.path), step = { text: a.why, detail: `Read ${path.basename(a.path)}`, file: a.path, rows: [] };
        if (kind === 'image' || kind === 'pdf') {
          // Amounts printed on a sample picture count as amounts from a record.
          if (kind === 'image') numbers.add(wordsOf(a.path).map((w) => w[0]).join(' '));
          const data = readFileSync(safePath(a.path)).toString('base64');
          const ext = path.extname(a.path).slice(1).toLowerCase();
          const block: Anthropic.Beta.Messages.BetaImageBlockParam | Anthropic.Beta.Messages.BetaRequestDocumentBlock = kind === 'pdf'
            ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
            : { type: 'image', source: { type: 'base64', media_type: `image/${ext === 'jpg' ? 'jpeg' : ext}` as 'image/jpeg', data } };
          return { content: [block], step };
        }
        const text = readText(a.path);
        numbers.add(text);
        return { content: text, step };
      }
      case 'match_bill': {
        const a = parsed.data as z.infer<typeof SCHEMAS.match_bill>;
        const own = company().plants[findRecords('purchase_orders', a.po).find((o) => o.po === a.po)?.plant ?? String(item.plant)]?.gstin;
        const m = matchBill(a, rules(), { ownGstin: own });
        const text = JSON.stringify({ result: m.code, explanation: m.text, accepted: m.accepted, set_aside: m.setAside, order_rate: m.expected_rate, payable: m.payable, difference: m.difference, own_gstin: own });
        numbers.add(text);
        numbers.add(String(a.total));
        return { content: text, step: { text: a.why, detail: m.text, file: 'erp/goods_receipts.csv', rows: m.receipts } };
      }
      case 'calculate': {
        const a = parsed.data as z.infer<typeof SCHEMAS.calculate>;
        const value = sum(a.expression);
        numbers.add(String(value));
        return { content: String(value), step: { text: a.why, detail: `${a.expression} = ${a.unit ? `${money(value)} ${a.unit}` : `₹${money(value)}`}`, file: '', rows: [] } };
      }
      case 'finish_case': {
        const a = parsed.data as FinishInput;
        const loose = a.actions.filter((x) => !numbers.has(x.amount));
        if (loose.length) return { content: `These amounts are not in any record and were not worked out with calculate: ${loose.map((x) => x.amount).join(', ')}. Work them out with calculate, then call finish_case again.`, isError: true, finish: a };
        return { content: 'Saved.', finish: a };
      }
    }
  } catch (e) {
    return { content: `That did not work: ${(e as Error).message}`, isError: true };
  }
}
