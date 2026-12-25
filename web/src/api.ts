import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { AppState, Item, ItemDetail, Job, Person, Row, Status } from '../../shared/types.ts';

export async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error ?? 'Something went wrong.');
  return data;
}
export async function post<T = { ok: true }>(url: string, body: unknown = {}): Promise<T> {
  const raw = body instanceof File;
  const r = await fetch(`/api/${url}`, { method: 'POST', headers: { 'x-nuxis': '1', 'content-type': raw ? 'application/octet-stream' : 'application/json' }, body: raw ? body : JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error ?? 'Something went wrong.');
  return data;
}

// One connection to the server tells every part of the screen when to read again.
type Listener = (item: string) => void;
const listeners = new Set<Listener>();
let source: EventSource | null = null;
export function useChanges(fn: Listener) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!source) {
      source = new EventSource('/api/events');
      source.onmessage = (e) => { const { item } = JSON.parse(e.data); listeners.forEach((l) => l(item)); };
      source.onopen = () => listeners.forEach((l) => l(''));
    }
    const l: Listener = (i) => ref.current(i);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
}

export function useAppState() {
  const [state, setState] = useState<AppState | null>(null);
  const [lost, setLost] = useState(false);
  const timer = useRef(0);
  const load = useCallback(() => {
    if (timer.current) return;
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      get<AppState>('/api/state').then((s) => { setState(s); setLost(false); }).catch(() => setLost(true));
    }, 60);
  }, []);
  useEffect(load, [load]);
  useChanges(load);
  // If the server stops, say so instead of showing old numbers.
  useEffect(() => { const t = setInterval(() => { if (source?.readyState !== 1) { setLost(true); load(); } }, 3000); return () => clearInterval(t); }, [load]);
  return { state, lost };
}

export function useItem(id: string | undefined) {
  const [item, setItem] = useState<ItemDetail | null>(null);
  const load = useCallback(() => { if (id) get<ItemDetail>(`/api/item?id=${encodeURIComponent(id)}`).then(setItem).catch(() => setItem(null)); }, [id]);
  useEffect(() => { load(); }, [load]);
  useChanges((changed) => { if (!changed || changed === id) load(); });
  return item && item.id === id ? item : null;
}

/** True for a moment after a new step starts, so people can see where the data comes from before they see the result. */
export function useFetching(step: number | undefined, busy: boolean, ms = 520) {
  const [seen, setSeen] = useState<number | undefined>(step);
  useEffect(() => { const t = setTimeout(() => setSeen(step), ms); return () => clearTimeout(t); }, [step, ms]);
  return busy && step !== undefined && seen !== step;
}

export interface Ctx { state: AppState; me: Person; setMe: (id: string) => void; plant: string; job: Job; setJob: (j: Job) => void;
  /** Items of the chosen agent and plant. */
  items: Item[]; say: (text: string) => void; run: (fn: () => Promise<unknown>, done?: string) => Promise<boolean> }
export const AppContext = createContext<Ctx>(null!);
export const useApp = () => useContext(AppContext);

export const JOBS: Record<Job, { name: string; one: string; who: string; sum: string; sumNote: string; about: string }> = {
  bills: { name: 'Supplier bills', one: 'bill', who: 'supplier', sum: 'Total billed', sumNote: 'with GST', about: 'This agent clears the bills the ERP put on hold, and checks paid bills for old prices.' },
  payments: { name: 'Customer payments', one: 'payment', who: 'customer', sum: 'Total deducted', sumNote: '', about: 'This agent finds out why a customer paid less, and prepares the reply with proof.' },
  statements: { name: 'Supplier statements', one: 'statement', who: 'supplier', sum: 'Balance difference', sumNote: 'theirs against ours', about: 'This agent compares each supplier’s statement with your ledger and explains the difference.' },
  orders: { name: 'Order checks', one: 'order', who: 'supplier', sum: 'Order value', sumNote: 'before GST', about: 'This agent checks each purchase order against emails, contracts and the plan before you approve it.' },
};
export const JOB_KEYS = Object.keys(JOBS) as Job[];

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
export const day = (iso: string) => { if (!/^\d{4}-\d\d-\d\d/.test(iso)) return iso; const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
export const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const label = (key: string) => { const t = key.replace(/_/g, ' ').replace(/\bpct\b/, '%').replace(/\b(gst|gstin|po|irn|utr|msme|udyam|tds)\b/gi, (m) => m.toUpperCase()); return t[0].toUpperCase() + t.slice(1); };
export const href = (id: string) => `#/case/${encodeURIComponent(id)}`;
/** The page of one line of an item: one problem with its own proof and its own step. */
export const lineHref = (id: string, line: number) => `${href(id)}/${line}`;
export const fileUrl = (path: string) => `/api/file?path=${encodeURIComponent(path)}`;
export const fileName = (path: string) => path.split('/').at(-1)!.replace(/\.\w+$/, '');
export const title = (i: Item) => (i.kind === 'statement' ? i.party : i.ref);

export function statusOf(i: Pick<Item, 'status' | 'decided_by'>): { text: string; cls: string } {
  const map: Record<Status, { text: string; cls: string }> = {
    new: { text: 'Pending', cls: 'off' }, working: { text: 'Working on it', cls: 'working' }, waiting: { text: 'Waiting for reply', cls: 'wait' },
    needs_you: { text: 'Approval required', cls: 'needs' },
    done: { text: i.decided_by === 'Agent' ? 'Finished by the agent' : `Approved by ${i.decided_by.split(' ')[0]}`, cls: 'fin' },
    sent_back: { text: 'Sent back', cls: 'back' }, failed: { text: 'Could not finish', cls: 'failed' },
  };
  return map[i.status];
}
export const needs = (i: Item) => i.status === 'needs_you' || i.status === 'sent_back' || i.status === 'failed';
export type { Row };
