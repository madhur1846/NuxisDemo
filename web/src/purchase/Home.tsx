// The first page: the work list. One row is one case: what happened, who has to move now, and what comes then.
import { Fragment } from 'react';
import type { Work } from '../../../shared/purchase.ts';
import { useApp } from '../api.ts';
import { Icon } from '../ui.tsx';
import { Chat, atRisk, caseHref, d1, dangerDays, dayName, nameOf, stand, useP } from './kit.tsx';
import { PlayBox } from './Purchase.tsx';
import { OrderList, Steps } from './WorkPage.tsx';
import { Checked } from './Story.tsx';
import { TEAM } from '../../../shared/team.ts';
import { By, agentHref } from './Team.tsx';

const RANK: Record<Work['status'], number> = { needs_you: 0, working: 1, new: 1, waiting: 2, watching: 3, done: 4 };
const ICON: Record<Work['kind'], string> = { rescue: 'live', confirm: 'phone', orders: 'orders', replace: 'back2' };
export const Simulated = () => <span className="px-sim" title="Real sums on sample data. No message, call or order leaves this computer. Qwen or Claude reads only what a person types.">Demo: suppliers, calls and ERP are simulated</span>;

export function Home() {
  const p = useP(), { me } = useApp(), open = p.work.filter((w) => w.status !== 'done').sort((a, b) => RANK[a.status] - RANK[b.status] || b.opened.localeCompare(a.opened)), done = p.work.filter((w) => w.status === 'done').sort((a, b) => b.closed.localeCompare(a.closed)), yes = open.filter((w) => w.status === 'needs_you'), rest = open.filter((w) => w.status !== 'needs_you');
  const started = p.hit ? open.concat(done).filter((w) => w.steps.length > (p.hit!.from[w.id] ?? 0)).map((w) => w.id) : [];
  const line = yes.length ? `${yes.length} case${yes.length > 1 ? 's need' : ' needs'} a yes${yes.every((w) => w.approver === me.id) ? ' from you' : ''}.` : p.busy ? 'The agents are working on a case.' : 'Nothing needs you now.';
  return <>
    <div className="hd"><div><h1>AI Purchase Executive<Simulated /></h1><p className="px-now">{p.on && p.busy && <i className="sp1" />}<b>{dayName(p.day)}, {d1(p.day)}, {p.at}</b><span>{line}</span></p></div></div>
    <Queue groups={[['Needs a yes', yes], ['Open', rest], ['Closed', done.slice(0, 6)]]} started={started} />
    <section className="px-sec px-gap"><h2>Do the production lines keep running?</h2><Factory /></section>
  </>;
}

/** The same rows on every page that lists cases. */
export function Queue({ groups, empty, started = [] }: { groups: [string, Work[]][]; empty?: string; /** Cases that the last simulation has moved. */ started?: string[] }) {
  const p = useP(), { state } = useApp(), show = groups.filter(([, l]) => l.length);
  if (!show.length) return <p className="card none">{empty ?? 'Nothing here.'}</p>;
  return <div className="tw card"><table className="t rows px-queue">
    <colgroup><col style={{ width: '24%' }} /><col style={{ width: '27%' }} /><col style={{ width: '15%' }} /><col /><col style={{ width: 172 }} /></colgroup>
    <thead><tr><th>Case</th><th>What happened</th><th>Waits for</th><th>Next step</th><th>Status</th></tr></thead>
    {show.map(([name, l]) => <tbody key={name}>{groups.length > 1 && <tr className="px-g"><th colSpan={5}>{name}</th></tr>}{l.map((w) => { const s = stand(p, w, state.people); const hit = started.includes(w.id); return <Fragment key={w.id}><tr className={`${w.status === 'done' ? 'off' : ''}${hit ? ' hit' : ''}`} onClick={() => { location.hash = caseHref(w.id); }}>
      <td><i><Icon name={ICON[w.kind]} size={17} /></i><a href={caseHref(w.id)} onClick={(e) => e.stopPropagation()}>{w.title}</a><small>{[w.po || w.orders[0]?.po, w.supplier || (w.kind === 'orders' ? 'Daily order list' : '')].filter(Boolean).join(', ') || `Plant ${w.plant}`}</small></td>
      <td>{s.what}</td><td className={w.status === 'needs_you' ? 'px-b' : ''}>{s.waits}</td><td>{['working', 'new'].includes(w.status) && p.on && <i className="sp1" />}{s.next}</td><td><span className={`s ${s.cls}`}>{s.text}</span></td></tr>{hit && <tr className="px-team"><td colSpan={5}><Started w={w} /></td></tr>}</Fragment>; })}</tbody>)}
  </table></div>;
}

/** The agents that the last simulation has started on this case, in the order in which they began, each with its newest step. */
function Started({ w }: { w: Work }) {
  const p = useP(), fresh = w.steps.slice(p.hit!.from[w.id] ?? 0), roles = [...new Set(fresh.map((s) => s.who))].filter((r) => r !== 'Person');
  return <div><span>Started by the simulation</span><ol>{roles.map((r) => { const m = TEAM.find((x) => x.role === r)!, now = p.team.find((t) => t.role === r), works = now?.state === 'works' && now.work === w.id && ['working', 'new', 'waiting'].includes(w.status), last = fresh.findLast((s) => s.who === r)!;
    return <li key={r} className={works ? 'on' : ''}><a href={agentHref(m.key)}><i><Icon name={m.icon} size={15} /></i><b>{r}<em>{works ? <><i className="sp1" />Working</> : <><Icon name="check" size={13} />Done</>}</em></b><small>{last.text}</small></a></li>; })}</ol></div>;
}

/** The lines for the next days in small. It answers one question: does the factory keep running? */
function Factory() {
  const p = useP(), days = p.ledgers[0]?.days.slice(0, 12) ?? [], risk = atRisk(p);
  return <a className="px-fac" style={{ gridTemplateColumns: `repeat(${p.lines.length}, minmax(0, 1fr))` }} href="#/p/plan" title="Open the production plan">{p.lines.map((l) => {
    const cells = days.map((d) => { const r = p.plan.find((x) => x.line === l.id && x.date === d); return { d, r, bad: r ? risk.filter((k) => k.plant === l.plant && p.bom.some((b) => b.product === r.product && b.part === k.part) && dangerDays(p, k)[k.days.indexOf(d)]) : [] }; });
    const stop = cells.find((c) => c.bad.length);
    return <div key={l.id} className={stop ? 'bad' : ''}><b>{l.name}</b><span>{cells.map((c) => <i key={c.d} className={c.bad.length ? 'r' : c.r ? '' : 'e'} title={`${d1(c.d)}: ${c.bad.length ? `not enough ${c.bad.map((k) => nameOf(p, k.part)).join(', ')}` : 'enough material'}`}><small>{Number(c.d.slice(8))}</small></i>)}</span><em>{stop ? `Stops on ${d1(stop.d)}: ${nameOf(p, stop.bad[0].part)} is missing` : `Has material until ${d1(days.at(-1) ?? p.day)}`}</em></div>;
  })}</a>;
}

/** Follow-ups, rejected goods and the order list: short work. */
export function Plain({ w }: { w: Work }) {
  const p = useP(), msgs = p.messages.filter((m) => m.work === w.id);
  return <section className="card px-story"><div className="px-scene">
    <By w={w} role={w.kind === 'replace' ? 'Rejected goods agent' : w.kind === 'orders' ? 'Ordering agent' : 'Follow-up agent'} />
    <p className="px-big">{w.status === 'needs_you' && w.kind === 'orders' ? 'These have to be ordered today. A day later they would eat into the safety stock.' : w.headline}</p>
    {w.follows.map((f) => p.work.some((x) => x.id === f) && <p className="nt am" key={f}>This opened a shortage. <a href={caseHref(f)}>See how it is solved</a></p>)}
    {w.kind === 'orders' ? <><OrderList w={w} />{w.checks && <details className="px-more"><summary>What was checked</summary><Checked w={w} /></details>}</> : <div className="px-two"><div>{p.play && <PlayBox only={w} />}<div className="card px-msgs"><Chat list={msgs} /></div></div><Steps w={w} /></div>}
  </div></section>;
}
