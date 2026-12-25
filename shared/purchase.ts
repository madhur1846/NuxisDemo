// Types of the AI Purchase Executive, used by the server and the screens.
import type { Check, Hand, Now, Role as Agent } from './team.ts';
export interface Part { code: string; name: string; unit: string; group: string; check_days: number; safety_days: number; cost: number; cover_days: number }
export interface Bom { product: string; part: string; per: number; scrap_pct: number }
export interface Product { code: string; name: string; customer: string; price: number }
export interface Line { id: string; plant: number; name: string; change_cost: number }
/** One line makes one product a day. ship_by is the last day the goods may be made for the customer. */
export interface PlanRow { id: string; date: string; line: string; product: string; qty: number; ship_by: string }
export interface Stock { id: string; part: string; plant: number; place: string; state: 'usable' | 'checking' | 'blocked'; qty: number; since: string; lot: string; /** The day Quality promised it. */ ready?: string }
export interface Supplier { name: string; city: string; transit_days: number; special_days: number; special_cost: number; contact: string; phone: string; boss: string; how: 'whatsapp' | 'email' | 'phone'; language: 'Hindi' | 'English' }
export interface Source { part: string; supplier: string; rate: number; moq: number; pack: number; lead_days: number; approved: 'Yes' | 'No'; main: boolean; note: string }
export interface Past { supplier: string; part: string; promised: string; arrived: string; qty: number; accepted: number }
/** Something that is on its way to a plant: a line of a purchase order, or a transfer from the other plant. */
export interface Delivery {
  id: string; po: string; kind: 'order' | 'transfer' | 'replacement'; part: string; plant: number; supplier: string; qty: number; rate: number;
  /** The date in the ERP. */
  due: string;
  /** The day it leaves the supplier, as the supplier told us. Empty while nobody has said anything. */
  leaves: string; told_on: string;
  /** Set when the goods have really left. */
  sent: string; arrives: string;
  special: boolean; confirmed: boolean; moved?: boolean;
  /** Only for orders the agent placed: sent to the supplier, taken over by the ERP, accepted by the supplier. A yes from a person is none of these. */
  ack?: Ack;
}
export type Ack = 'sent' | 'erp' | 'accepted';
export interface World { day: string; parts: Part[]; bom: Bom[]; products: Product[]; lines: Line[]; plan: PlanRow[]; stock: Stock[]; suppliers: Supplier[]; sources: Source[]; past: Past[]; deliveries: Delivery[]; closed_days: string[] }

export interface Coming { id: string; po: string; from: string; qty: number; good: number; due: string; arrive: string; usable: string; at: number; why: string }
/** One part in one plant, day by day. */
export interface Ledger {
  key: string; part: string; plant: number; days: string[]; need: number[]; into: number[]; balance: number[];
  /** The same sum if every supplier were on time and nothing were rejected, as an ERP plans it. */
  paper: number[];
  usable: number; checking: number; safety: number; coming: Coming[];
  /** The first day the line would stand still, as a place in days. -1 when it never does. */
  stop: number; paperStop: number; short: number; heldUp: number; pieces: { product: string; qty: number }[];
  state: 'stop' | 'thin' | 'ok'; cover: number;
}
export interface Trust { supplier: string; deliveries: number; onTime: number; usual: number; safe: number; good: number }

export type OptionKind = 'check_lot' | 'transfer' | 'special' | 'other_source' | 'new_order' | 'payment' | 'swap' | 'later';
/** Goods a customer gets after the promised day, because they are made later. Days are working days. */
export interface Late { name: string; customer: string; qty: number; value: number; promised: string; made: string; days: number }
export interface Option {
  id: string; kind: OptionKind; title: string; detail: string; supplier: string;
  /** From which day it helps. For a faster vehicle also until when, because the goods would have come later anyway. */
  from: number; until: number; most: number; moq: number; pack: number; whole: boolean; unitCost: number; fixedCost: number;
  /** Why it cannot be used. Shown to the person, never chosen. */
  no: string;
  ref: string; swap?: [string, string][]; /** The new day of each production row, for "later". */ moves?: [string, string][]; late?: Late[]; /** Why a way that would work is not in the plan. */ why?: string;
}
export interface Chosen { id: string; kind: OptionKind; title: string; detail: string; qty: number; cost: number; supplier: string; ref: string; swap?: [string, string][]; moves?: [string, string][]; late?: Late[]; from: number; until: number; buy: number }
export interface Way { chosen: Chosen[]; cost: number; buy: number; covers: boolean; left: number; balance: number[] }

export type WorkKind = 'rescue' | 'confirm' | 'orders' | 'replace';
export type WorkStatus = 'new' | 'working' | 'waiting' | 'needs_you' | 'watching' | 'done';
export type Role = Agent | 'Person';
export interface Lot { qty: number; date: string }
export type AskWhat = 'lot' | 'spare' | 'supply' | 'source' | 'payment' | 'plan' | 'replace';
/** A question to a supplier or a colleague, and what became of it. */
export interface Ask { id: string; what: AskWhat; to: string; person: string; ref: string; qty: number; sent: boolean; answered: boolean; due: number; tries: number; answer: Answer | null; /** The answer comes from outside, when it comes. In the demo a person lets it in. */ held?: boolean }
/** What was understood from a reply. */
export interface Answer { lots: Lot[]; no: boolean; payment: boolean; unclear: string; reason: string; day: string; /** Something in the reply was a refusal, a maybe, or a day that does not exist. */ doubt?: boolean }
/** One thing that has really happened after the yes, with its own day. */
export interface Proof { kind: 'order' | 'erp' | 'accepted' | 'arrived' | 'quality' | 'closed'; day: string; at: string; text: string; po: string; qty: number; /** Rejected or missing. */ less: number; /** The order as it was sent. It stays with the case, also when the goods are here. */ row?: Delivery }
export interface WStep { who: Role; text: string; detail: string; day: string; at: string }
export interface NewOrder { id: string; kind: 'order' | 'later'; po: string; part: string; plant: number; supplier: string; qty: number; rate: number; amount: number; date: string; needed: string; why: string; was: string; delivery: string; skip: boolean }
export interface Work {
  id: string; kind: WorkKind; part: string; plant: number; supplier: string; delivery: string; title: string; status: WorkStatus; phase: string; opened: string; closed: string;
  headline: string; steps: WStep[]; asks: Ask[];
  /** How the material looked when the work was opened, only for the days a normal order could not reach. */
  before: Ledger | null;
  /** The first finding, before anybody was asked. */
  first?: Ledger | null; options: Option[]; ways: Way[]; pick: number; refused: string[]; orders: NewOrder[]; follows: string[];
  /** What the Checking agent found, for exactly the plan named in key. */ checks?: { key: string; list: Check[] } | null;
  /** The order this case began with. */ po: string; trail: Proof[];
  approver: string; approved_by: string; saved: number; cost: number; again: number; note: string;
  /** What a person asked for in their own words. Every new calculation keeps to it. */
  wish?: Wish; /** A yes that was given to a changed plan before Planning had answered. */ pre?: { user: string; key: string } | null;
  /** What was understood last, until the person says yes or no. */
  asked?: { user: string; note: string; by?: GuideAnswer['by']; intents: Intent[]; key: string } | null;
}
/** Amounts per supplier, steps that must be in the plan, and the most it may cost. */
export interface Wish { qty: Record<string, { qty: number; upto: boolean }>; use: string[]; budget: number | null; /** How many working days a customer may get the goods later. */ late?: number }
/** One thing a person told the agent. "what" is an option, "supplier X", "special X" or "kind swap". */
export type Intent =
  | { do: 'no' | 'use'; what: string } | { do: 'qty'; supplier: string; qty: number; upto: boolean } | { do: 'budget'; amount: number } | { do: 'cfo' }
  | { do: 'said'; supplier: string; ref: string; answer: Answer } | { do: 'stock'; to: number } | { do: 'ask'; to: string; qty: number; phone: boolean }
  | { do: 'late'; days: number }
  | { do: 'line'; id: string; qty?: number; supplier?: string; date?: string; skip?: boolean };
/** What a person sets with the buttons. No AI is needed for it. */
export interface Choices { wait: number; cost: number | null; from: string }
export interface GuideAnswer {
  note: string; question: string; understood: string[]; /** Parts of the text nothing was understood from. */ missed: string[]; by: 'words' | 'qwen' | 'ai' | 'choice';
  /** What Claude says about it, the plans it tried, and whether the shown plan is only the closest one. */ says: string; tried: { text: string; result: string; ok: boolean }[]; near: boolean; /** Why Claude did not read it, although it was asked to. */ offline: string; /** Dollars, about. */ paid: number;
  way: Way | null; before: Ledger | null; was: { cost: number; left: number; covers: boolean } | null; /** Nothing has to be bought any more. */ solved: boolean;
  fresh: string[]; dropped: string[]; lines: { id: string; name: string; was: string; now: string; amount: number; effect: string; bad: boolean }[];
  asks: { to: string; person: string; how: Msg['how']; text: string; english: string }[]; effect: string; /** Who has to say yes instead. */ then: string;
}
export interface Msg { id: number; work: string; with: string; person: string; side: 'us' | 'them'; how: 'whatsapp' | 'email' | 'phone' | 'inside'; text: string; english: string; day: string; at: string; understood: string }
export interface Happened { day: string; at: string; kind: 'good' | 'bad' | 'plain' | 'stop'; text: string; work: string }
/** Something from outside that has not happened yet. In the demo a person lets it in. */
export interface Outside { id: string; label: string; detail: string }
/** What a simulation has just done: the problem in plain words, and the agent that starts because of it. */
export interface Hit { title: string; bad: boolean; text: string; /** The email that came, if one came. */ mail: { from: string; text: string } | null; agent: Role; job: string; /** The number of steps of each case before it. Everything after that was started by it. */ from: Record<string, number>; /** The agents wait until a person has read it. */ held: boolean }
export interface Buyer { name: string; note: string; plants: Record<string, { name: string; entity: string; gstin: string }> }
export interface PState {
  company: Buyer; /** What the demo control offers now. */ outside: { next: Outside | null; other: Outside[] }; /** The last simulation. */ hit?: Hit | null;
  day: string; first: string; at: string; on: boolean; busy: boolean; play: boolean; started: boolean; limit: number;
  parts: Part[]; products: Product[]; lines: Line[]; plan: PlanRow[]; stock: Stock[]; suppliers: Supplier[]; sources: Source[]; bom: Bom[]; deliveries: Delivery[];
  ledgers: Ledger[]; /** Per stock line: the first day a normal order placed today can be used. */ reach: Record<string, number>; /** Sales that a shortage would hold up, for every stock line that stops a line. */ held: Record<string, number>; trust: Trust[]; work: Work[]; messages: Msg[]; news: Happened[]; saved: number; spent: number;
  team: Now[]; hands: Hand[];
}
