// Small pieces that the pages of the AI Purchase Executive share.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Ledger, Msg, PState, Work, WorkStatus } from '../../../shared/purchase.ts';
import { get, inr, useApp, useChanges } from '../api.ts';

export function usePurchase() {
  const [state, set] = useState<PState | null>(null), [error, setError] = useState('');
  const load = useCallback(() => { get<PState>('/api/p/state').then((s) => { set(s); setError(''); }).catch((e: Error) => setError(e.message)); }, []);
  useEffect(load, [load]);
  useChanges((what) => { if (!what || what === 'purchase') load(); });
  return { state, error };
}
export const PContext = createContext<PState>(null!);
export const useP = () => useContext(PContext);

export const num = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: Math.abs(n) < 100 ? 1 : 0 });
export const d1 = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
export const wd = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short' }); };
export const caseHref = (id: string) => `#/p/case/${id}`;
export const partHref = (l: { part: string; plant: number }) => `#/p/material/${l.part}/${l.plant}`;
export const supHref = (name: string) => `#/p/suppliers/${encodeURIComponent(name)}`;
/** The status of one case. A changed production plan brings no goods. */
export const caseStatus = (w: Pick<Work, 'status' | 'follows' | 'kind' | 'steps'>) => (w.status === 'watching' && w.kind === 'rescue' && !w.follows.length && w.steps.some((s) => s.text === 'Production plan changed') ? { text: 'Plan changed', cls: 'new' } : STATUS[w.status]);
export const STATUS: Record<WorkStatus, { text: string; cls: string }> = { new: { text: 'Pending', cls: 'off' }, working: { text: 'Working on it', cls: 'working' }, waiting: { text: 'Waiting for reply', cls: 'wait' }, needs_you: { text: 'Approval required', cls: 'needs' }, watching: { text: 'Goods on the way', cls: 'new' }, done: { text: 'Closed', cls: 'fin' } };
export const KINDS = { rescue: 'Shortage', confirm: 'Follow-up', orders: 'Orders', replace: 'Rejected goods' } as const;
export function Status({ w }: { w: Work }) {
  const { state, me } = useApp(), p = useP(), s = stand(p, w, state.people);
  return <><span className={`s ${s.cls}`}>{s.text}</span>{w.status === 'needs_you' && <small className="fr">{w.approver === me.id ? 'From you' : `From ${state.people.find((p) => p.id === w.approver)?.name}`}</small>}</>;
}
/** How far a piece of work is, from the finding to the goods on the line. */
export function progress(w: Work): number {
  if (w.status === 'done') return 100;
  if (w.status === 'watching') return 85;
  if (w.status === 'needs_you') return 70;
  if (w.status === 'new') return 0;
  const a = w.asks.length, k = w.asks.filter((x) => x.answered).length;
  return w.phase === 'agree' ? 65 : a ? 15 + Math.round((40 * k) / a) : 10;
}
export const unitOf = (p: PState, part: string) => p.parts.find((x) => x.code === part)?.unit ?? '';
export const nameOf = (p: PState, part: string) => p.parts.find((x) => x.code === part)?.name ?? part;
/** A shortage that a normal order cannot reach in time. */
export const dangerDays = (p: PState, l: Ledger) => l.days.map((_, i) => i < (p.reach[l.key] ?? 0) && l.balance[i] < -0.005 && l.need[i] > 0);
export const atRisk = (p: PState) => p.ledgers.filter((l) => dangerDays(p, l).some(Boolean));

const daysOf = (n: number, iso: string) => `${num(n)} short on ${d1(iso)}`;
/** Where a case stands: what happened, who has to move now, and what comes then. Every page takes it from here, so no two pages can say different things. */
export function stand(p: PState, w: Work, people: { id: string; name: string }[]): { what: string; waits: string; next: string; text: string; cls: string } {
  const unit = unitOf(p, w.part), who = people.find((x) => x.id === w.approver)?.name ?? '', last = w.steps.at(-1)?.text ?? '', s = caseStatus(w), base = { text: s.text, cls: s.cls }, buy = w.ways[w.pick]?.chosen.find((c) => c.kind === 'other_source');
  // A simulation has hit this case, and nobody has started the agents yet.
  if (p.hit?.held && p.hit.bad && p.hit.work === w.id) return { what: p.hit.title, waits: 'You', next: 'Start the Live agent', text: 'Not started', cls: 'wait' };
  const gap = (() => { const l = w.before; if (!l || l.stop < 0) return ''; const red = l.days.map((d, i) => ({ d, b: l.balance[i], n: l.need[i] })).filter((x) => x.b < -0.005 && x.n > 0), end = red.at(-1); return red.length > 1 ? `${daysOf(-red[0].b, red[0].d).replace(' short', ` ${unit} short`)}, ${num(-end!.b)} ${unit} by ${d1(end!.d)}` : red.length ? daysOf(-red[0].b, red[0].d).replace(' short', ` ${unit} short`) : ''; })();
  if (w.status === 'done') return { ...base, what: w.headline, waits: 'Nobody', next: `Closed on ${d1(w.closed)}`, text: 'Closed' };
  if (w.status === 'needs_you') return { ...base, what: gap || w.headline, waits: who, next: buy ? `Order ${num(buy.qty)} ${unit} from ${buy.supplier}` : w.kind === 'orders' ? 'Send the orders' : 'Carry out the plan' };
  if (w.status === 'watching') {
    const t = w.trail.at(-1), d = p.deliveries.find((x) => w.follows.includes(x.id) && (!t?.po || x.po === t.po));
    if (w.kind === 'replace') return { ...base, what: `${num(w.orders[0]?.qty ?? 0)} ${unit} rejected, ${inr(w.orders[0]?.amount ?? 0)} not paid`, waits: w.supplier, next: d ? `New goods ${d.sent ? `arrive ${d1(d.arrives)}` : `leave ${d1(d.leaves)}`}` : 'Close the case', text: d?.sent ? 'On the road' : 'Waits for new goods' };
    if (!t) return { ...base, what: w.headline, waits: w.follows.length ? 'The goods' : 'The days of the changed plan', next: 'Close the case' };
    const po = t.po, bad = t.less > 0;
    if (t.kind === 'order') return { ...base, what: `${po} sent to ${buy?.supplier ?? 'the supplier'}`, waits: 'The ERP', next: 'Entry number comes back', text: 'Order sent' };
    if (t.kind === 'erp') return { ...base, what: `${po} is in the ERP`, waits: d?.supplier ?? buy?.supplier ?? 'The supplier', next: 'Accepts the order', text: 'In the ERP' };
    if (t.kind === 'accepted') return d?.sent ? { ...base, what: `${po} is on the road`, waits: 'The truck', next: `Arrives ${d1(d.arrives)}`, text: 'On the road' } : { ...base, what: `${po} accepted`, waits: d?.supplier ?? 'The supplier', next: d ? `Leaves ${d1(d.leaves)}` : 'Goods leave', text: 'Accepted' };
    if (t.kind === 'arrived') return { ...base, what: `${num(t.qty)} ${unit} arrived${bad ? `, ${num(t.less)} ${unit} missing` : ''}`, waits: 'Quality', next: 'Test the goods', text: 'In quality' };
    return { ...base, what: t.text, waits: 'The goods', next: 'Close the case' };
  }
  if (w.kind === 'confirm' && w.status === 'waiting') { const m = p.messages.filter((x) => x.work === w.id && x.side === 'us'), t = p.messages.filter((x) => x.work === w.id && x.side === 'them').at(-1); return { ...base, what: t ? 'The reply names no day. Nothing is counted' : m.length > 1 ? `Asked ${d1(m[0].day)}, asked again ${d1(m.at(-1)!.day)}, no answer` : `Asked ${m[0] ? d1(m[0].day) : ''}, no answer yet`, waits: w.supplier, next: 'Read the answer' }; }
  return { ...base, what: gap || w.headline, waits: w.status === 'waiting' ? w.asks.filter((a) => a.sent && !a.answered).map((a) => a.to).join(', ') || 'The agents' : 'The agents', next: last };
}

/** Stock at the end of each day. Below the zero line the production stands still. */
export function StockChart({ l, after, label = 'If nobody acts' }: { l: Ledger; after?: number[]; label?: string }) {
  const p = useP(), unit = unitOf(p, l.part), [at, setAt] = useState<number | null>(null);
  const n = l.days.length, W = 700, H = 250, L = 58, R = 14, T = 16, B = 34, all = [0, l.safety, ...l.balance, ...l.paper, ...(after ?? [])], hi = Math.max(...all) * 1.06, lo = Math.min(0, ...all) * 1.12;
  const x = (i: number) => L + ((i + 0.5) * (W - L - R)) / n, y = (v: number) => T + ((hi - v) / (hi - lo || 1)) * (H - T - B), line = (v: number[]) => v.map((q, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(q).toFixed(1)}`).join('');
  const step = 10 ** Math.floor(Math.log10((hi - lo) / 3 || 1)), tick = [1, 2, 5, 10].map((k) => k * step).find((s) => (hi - lo) / s <= 5) ?? step, marks: number[] = []; for (let v = Math.ceil(lo / tick) * tick; v <= hi; v += tick) marks.push(v || 0);
  const some = Math.max(1, Math.ceil(n / 12)), rows: [string, string, number[]][] = [['now', label, l.balance], ...(after ? [['plan', 'With the plan', after] as [string, string, number[]]] : []), ['erp', 'As the ERP sees it', l.paper]];
  return (
    <figure className="px-chart">
      <figcaption>{rows.map(([k, name]) => <span key={k}><i className={`k-${k}`} />{name}</span>)}<span><i className="k-red" />Line stands still</span></figcaption>
      <div className="px-plot" onMouseLeave={() => setAt(null)} onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(), i = Math.floor((((e.clientX - r.left) / r.width) * W - L) / ((W - L - R) / n)); setAt(i >= 0 && i < n ? i : null); }}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Stock of ${nameOf(p, l.part)} for each day`}>
          {lo < 0 && <rect x={L} width={W - L - R} y={y(0)} height={y(lo) - y(0)} className="zone" />}
          {marks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0 ? 'zero' : 'grid'} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{num(v)}</text></g>)}
          {l.days.map((d, i) => i % some === 0 && <text key={d} x={x(i)} y={H - 10} textAnchor="middle">{d1(d)}</text>)}
          <path d={line(l.paper)} className="erp" /><path d={line(l.balance)} className="now" />
          {l.balance.map((b, i) => b < -0.005 && l.need[i] > 0 && <circle key={i} cx={x(i)} cy={y(b)} r="4.500" className="bad" />)}
          {after && <path d={line(after)} className="plan" />}
          {at !== null && <g className="cross"><line x1={x(at)} x2={x(at)} y1={T} y2={H - B} />{rows.map(([k, , v]) => <circle key={k} cx={x(at)} cy={y(v[at])} r="4" className={`c-${k}`} />)}</g>}
        </svg>
        {at !== null && <div className="px-tip" style={{ left: `${(x(at) / W) * 100}%`, transform: `translateX(${at > n / 2 ? '-108%' : '8%'})` }}><b>{wd(l.days[at])}, {d1(l.days[at])}</b><dl><div><dt>Needed</dt><dd>{num(l.need[at])} {unit}</dd></div>{rows.map(([k, name, v]) => <div key={k}><dt>{name}</dt><dd className={v[at] < 0 ? 'rd' : ''}>{num(v[at])}</dd></div>)}</dl></div>}
      </div>
    </figure>
  );
}

export const dayName = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long' }); };
export const HOW = { whatsapp: 'WhatsApp', email: 'Email', phone: 'Phone call', inside: 'Internal' };
/** Reads a call aloud with the voices of this computer. */
function playCall(list: Msg[]) {
  speechSynthesis.cancel();
  const voices = speechSynthesis.getVoices(), hindi = voices.filter((v) => v.lang.startsWith('hi')), english = voices.filter((v) => v.lang === 'en-IN').concat(voices.filter((v) => v.lang.startsWith('en')));
  for (const m of list) { const hi = /[\u0900-\u097F]/.test(m.text), u = new SpeechSynthesisUtterance(m.text), set = hi ? hindi : english; u.lang = hi ? 'hi-IN' : 'en-IN'; if (set.length) u.voice = set[m.side === 'them' && set.length > 1 ? 1 : 0]; u.pitch = m.side === 'us' ? 1.1 : 0.8; u.rate = 1.02; speechSynthesis.speak(u); }
}
/** One block for each conversation. The live page shows the one with the newest message first. */
export function Chat({ list, names = true, newest = false }: { list: Msg[]; names?: boolean; newest?: boolean }) {
  const by = new Map<string, Msg[]>();
  for (const m of list) { const k = `${m.with} ${m.how} ${m.day} ${m.work}`; by.set(k, [...(by.get(k) ?? []), m]); }
  const groups = [...by.values()]; if (newest) groups.sort((a, b) => b.at(-1)!.id - a.at(-1)!.id);
  if (!list.length) return <p className="so">No messages yet.</p>;
  return <div className="px-chat">{groups.map((g) => { const m = g[0]; return (
    <section key={m.id}>
      <header>{names && (m.how === 'inside' ? <b>{m.person}, {m.with}</b> : <a href={supHref(m.with)}>{m.person}, {m.with}</a>)}<small>{HOW[m.how]}, {d1(m.day)}</small>{m.how === 'phone' && <button className="b" onClick={() => playCall(g)}><Icon2 />Hear the call</button>}</header>
      {g.map((x) => <div key={x.id} className={`px-m ${x.side} h-${x.how}`}><p lang={/[\u0900-\u097F]/.test(x.text) ? 'hi' : undefined}>{x.text}</p>{x.english && <p className="tr">{x.english}</p>}<small>{x.at}</small>{x.understood && <p className="un"><b>Understood:</b> {x.understood}</p>}</div>)}
    </section>
  ); })}</div>;
}
export const CallButton = ({ list }: { list: Msg[] }) => <button className="b" onClick={() => playCall(list)}><Icon2 />Hear the call</button>;
const Icon2 = () => <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6 4l10 6-10 6z" /></svg>;
export { inr };
