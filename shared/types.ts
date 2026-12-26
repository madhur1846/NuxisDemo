// Types used by both the server and the screens.
export type Job = 'bills' | 'payments' | 'statements' | 'orders';
export type Status = 'new' | 'working' | 'needs_you' | 'waiting' | 'done' | 'sent_back' | 'failed';
export type Doer = 'rules' | 'ai' | 'qwen' | 'practice';
/** Who does the reading: saved answers, Qwen on this computer, or Claude. */
export type Engine = 'saved' | 'qwen' | 'claude';
export type Mode = 'auto' | 'ask' | 'off';
export type Row = Record<string, string>;

export type ActionKind =
  | 'rematch' | 'confirm_order' | 'confirm_balance' | 'book_receipt'
  | 'reject_bill' | 'ask_colleague' | 'message' | 'pay_part' | 'claim_money'
  | 'change_record' | 'cfo_approval' | 'hold' | 'ims_list';

export type ImsAnswer = 'Accept' | 'Reject' | 'Keep pending';
/** What the agent suggests for a bill in GST IMS. Empty while the bill is not checked. */
export interface ImsRow { id: string; date: string; gst: number; say: ImsAnswer | 'Not in IMS' | ''; why: string; listed: boolean }

export interface Action {
  id: number;
  kind: ActionKind;
  title: string;
  amount: number;
  to: string;
  subject: string;
  body: string;
  mode: Mode;
  status: 'proposed' | 'done' | 'skipped';
  by: string;
  at: string;
  /** What a person said about this step, when it waits because of that. */
  held?: string;
}

export interface Step {
  id: number;
  n: number;
  by: Doer | 'person';
  tool: string;
  text: string;
  detail: string;
  file: string;
  rows: Row[];
  at: string;
}

export interface Line {
  what: string; record: string; found: string; amount: number; result: string;
  /** Something the agent found beside the question itself, so it is not a part of the total. */
  extra?: boolean;
  /** The titles of the marks that belong to this line, and the title of the action that deals with it. The server fills both in. */
  at?: string[];
  does?: string;
  /** What has to be shown to win or close this line. Only saved answers have it. */
  prove?: string;
  /** The longer explanation on the page of this line. */
  more?: Detail;
}

/** What happened, the sum as [what, how it is worked out, result], and what happens if nobody acts. */
export interface Detail { story: string; sum: [string, string, string][]; risk: string }

export interface Finding {
  headline: string;
  finding: string;
  lines: Line[];
  sure: 'high' | 'medium' | 'low';
  sure_why: string;
  evidence: { file: string; says: string }[];
  marks?: Mark[];
}

/** One place on a paper that the agent points at: the mistake itself, or the line that proves it. */
export interface Mark {
  file: string;
  /** The text as it is printed there. Empty means the whole paper, for example when something is missing on it. */
  on: string;
  /** Other text on the same line, when "on" stands on the paper more than once. */
  near?: string;
  tone: 'problem' | 'proof';
  title: string;
  why: string;
  /** Only shown while a person looks at its line, so the papers stay calm. */
  quiet?: boolean;
  /** Where it is on a picture: left, top, width and height as parts of 1. The server fills this in. */
  box?: [number, number, number, number];
}

export interface Item {
  id: string;
  job: Job;
  kind: 'bill' | 'new_bill' | 'paid_check' | 'payment' | 'statement' | 'order';
  ref: string;
  party: string;
  plant: number;
  amount: number;
  due: string;
  reason: string;
  file: string;
  status: Status;
  by: Doer | null;
  approver: string;
  headline: string;
  note: string;
  seconds: number;
  ord: number;
  decided_by: string;
  /** Customer payments only: how much of the deduction the agent disputes. Null until it is checked. */
  disputed?: number | null;
}

/** What the agent has marked so far while it still works, and the place it points at right now (its number in the list). */
export interface Caught { marks: Mark[]; now: number | null }

export interface ItemDetail extends Item {
  finding: Finding | null;
  caught?: Caught;
  steps: Step[];
  actions: Action[];
  record: Row;
}

/** What the agent understood from a person's instruction. Nothing in it happens before that person approves it. */
export interface Plan {
  note: string;
  understood: string;
  /** Filled when the instruction is not clear. Then there is nothing to approve. */
  question: string;
  actions: PlanAction[];
  dropped: string[];
  /** Name of the person who has to approve it after this, or empty. */
  then: string;
  by: 'ai' | 'qwen' | 'words';
  /** What the person should know before saying yes. */
  warn: string[];
  /** The one step the person speaks about. Null for the whole item. */
  only: number | null;
  /** Why Claude did not read it, when it should have. */
  offline: string;
}
/** “open” is a step that only gets corrected text. It still needs its own approval. */
export interface PlanAction { from: number | null; kind: ActionKind; title: string; amount: number; to: string; subject: string; body: string; when: 'now' | 'after_reply' | 'open'; changed: string }

export interface ChatMessage { who: 'me' | 'agent'; text: string; by?: 'ai' | 'qwen' | 'data'; known?: boolean; items?: { id: string; name: string; /** A page of the AI employee, else the item itself. */ to?: string }[] }

export interface Permission { key: string; label: string; help: string; mode: Mode; locked?: boolean }
export interface Person { id: string; name: string; role: string; decides: Job[]; limit: number | null }
export interface AuditRow { id: number; at: string; who: string; what: string; item: string; more: string; hash: string; /** Run, case, step and time of the AI Purchase Executive, for example p2:W-3:14:2026-12-28 09:31. Empty for the other agents. */ ref?: string }

export interface AppState {
  company: { name: string; note: string; today: string; plants: Record<string, { name: string; entity: string; gstin: string }> };
  people: Person[];
  items: Item[];
  ims: ImsRow[];
  running: Record<Job, boolean>;
  paused: boolean;
  permissions: Permission[];
  rules: Rules;
  ai: { engine: Engine; hasKey: boolean; qwen: 'off' | 'missing' | 'starting' | 'ready' | 'failed'; qwenModel: string; spendLimit: number; model: string; tokensIn: number; tokensOut: number; cost: number; calls: number; lastError: string };
}

export interface Rules { qtyPct: number; roundOff: number; autoLimit: number; msmeDays: number }
