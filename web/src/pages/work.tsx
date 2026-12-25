import { Fragment, useEffect, useRef, useState } from 'react';
import { progressOf } from '../../../shared/flow.ts';
import { JOB_SYSTEMS, SYSTEMS, reading, systemOf } from '../../../shared/systems.ts';
import type { Item, ItemDetail, Job } from '../../../shared/types.ts';
import { JOB_KEYS, JOBS, day, href, inr, needs, post, statusOf, title, useApp, useFetching, useItem } from '../api.ts';
import { Disputed, From, Icon, ItemTable, Picker, Tabs } from '../ui.tsx';
import { Case } from '../Case.tsx';

const alone = (i: Item) => i.status === 'done' && i.decided_by === 'Agent';

/** Start, pause or go on, for the chosen agent. */
function RunButton() {
  const { state, me, run, job, plant } = useApp();
  const on = state.running[job] && !state.paused, mine = state.items.filter((i) => i.job === job && (!plant || !i.plant || String(i.plant) === plant));
  const left = mine.some((i) => ['new', 'working', 'waiting'].includes(i.status) && !(i.status === 'waiting' && i.approver));
  const set = (to: boolean) => run(() => post('run', { jobs: [job], on: to, user: me.id }));
  if (on && left) return <button className="b" onClick={() => set(false)}>Pause</button>;
  if (!left) return <span className="so">{on ? 'Watching for new work' : 'All checked'}</span>;
  return <button className="b p" onClick={() => set(true)}>{mine.some((i) => i.status !== 'new') ? 'Go on' : 'Start the agent'}</button>;
}

/** Items of the other agents that wait for the same person. One line, so nothing gets lost. */
function Elsewhere() {
  const { state, me, job, setJob } = useApp();
  const more = JOB_KEYS.filter((j) => j !== job).map((j) => [j, state.items.filter((i) => i.job === j && needs(i) && i.approver === me.id).length] as const).filter(([, n]) => n);
  if (!more.length) return null;
  return <p className="so" style={{ marginTop: 14 }}>Also for you: {more.map(([j, n], i) => <span key={j}>{i ? ', ' : ''}<button className="lk" onClick={() => setJob(j)}>{n} in {JOBS[j].name}</button></span>)}</p>;
}

/** Who decides for this agent, when it is not the person looking. */
function useNothing() {
  const { state, me, job } = useApp();
  const owner = state.people.find((p) => p.decides.includes(job));
  return me.decides.includes(job) || me.limit === null ? 'Nothing needs you right now. New items appear here by themselves.' : `${owner?.name} decides on ${JOBS[job].name.toLowerCase()}. Nothing here is for ${me.name}.`;
}

const checkedYet = (i: Item) => !['new', 'working'].includes(i.status);

export function Today() {
  const { state, items, job } = useApp();
  const firms = byCompany(items);
  const checked = items.filter(checkedYet).length, done = items.filter(alone).length, wait = items.filter(needs).length;
  const now = items.find((i) => i.status === 'working'), live = useItem(now?.id), step = live?.steps.at(-1), part = live ? progressOf(live, live.steps) : 0, on = state.running[job] && !state.paused;
  const waiting = items.filter((i) => i.status === 'waiting').length, people = items.filter((i) => i.status === 'done' && !alone(i)).length;
  const next = items.find((i) => i.status === 'new')?.party;
  return (
    <>
      <div className="hd" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="lead">{JOBS[job].name} overview</h1>
          <p className="sub">{JOBS[job].about}</p>
        </div>
        <div className="ac">{job === 'bills' && checked > 0 && <SampleBill />}<RunButton /></div>
      </div>
      <section className="job1">
        <div className="bar"><i style={{ width: `${items.length ? ((checked + part) / items.length) * 100 : 0}%` }} /></div>
        <dl><div><dt>{cap(JOBS[job].one)}s checked</dt><dd>{checked} of {items.length}</dd></div><div><dt>{cap(JOBS[job].one)}s pending</dt><dd>{items.length - checked}</dd></div><div><dt>Finished alone</dt><dd>{done}</dd></div><div><dt>Approval required</dt><dd>{wait}</dd></div>{waiting > 0 && <div><dt>Waiting for reply</dt><dd>{waiting}</dd></div>}{people > 0 && <div><dt>Approved by people</dt><dd>{people}</dd></div>}</dl>
        {(now || checked > 0) && <p>{now && on ? <><i className="sp1" /><span><b>{now.party || title(now)}</b> {step?.text ?? 'Starting'}</span></> : <span className="so">{now ? `Paused at ${now.party || title(now)}. Press Go on.` : next ? `${on ? 'Next' : 'Paused. Next'}: ${next}` : 'The agent is resting.'}</span>}<a href="#/live">Watch live</a></p>}
      </section>
      <Companies firms={firms} step={step?.text} part={part} on={on} />
      <Elsewhere />
    </>
  );
}

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

interface Firm { name: string; items: Item[]; left: number }
/** One line for each company, in the order the agent takes them. */
function byCompany(items: Item[]): Firm[] {
  const map = new Map<string, Item[]>();
  for (const i of [...items].sort((a, b) => a.id.localeCompare(b.id))) { const k = i.party || 'New file'; map.set(k, [...(map.get(k) ?? []), i]); }
  const first = (l: Item[]) => items.findIndex((i) => l.includes(i));
  return [...map].sort((a, b) => first(a[1]) - first(b[1])).map(([name, l]) => ({ name, items: l, left: l.filter((i) => !checkedYet(i)).length }));
}

const low = (t: string) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
/** The most useful thing to know about a company with several items: what the agent found, or why its items were held. */
function news({ items }: Firm): { main: string; more: string; open?: boolean } {
  const pick = (f: (i: Item) => boolean) => items.filter(f).sort((a, b) => b.amount - a.amount);
  const and = (l: Item[], what: string) => (l.length > 1 ? `${title(l[0])}, and ${l.length - 1} more ${what}` : title(l[0]));
  const ask = pick(needs), wait = pick((i) => i.status === 'waiting'), done = pick((i) => i.status === 'done'), left = pick((i) => !checkedYet(i));
  if (ask.length) return { main: ask[0].headline, more: and(ask, 'for approval') };
  if (wait.length) return { main: wait[0].headline, more: and(wait, 'waiting for a reply') };
  if (done.length) return { main: done[0].headline, more: left.length ? `${title(done[0])} is finished. Next: ${title(left[0])}, ${low(left[0].reason)}` : and(done, 'finished') };
  const why = [...new Set(left.map((i) => i.reason))].map((r, n) => (n ? low(r) : r));
  return { main: why.slice(0, 2).join(', ') + (why.length > 2 ? `, and ${why.length - 2} more` : ''), more: '', open: true };
}

type Part = 'all' | 'left' | 'needs' | 'waiting' | 'done';
const PARTS: Record<Part, (f: Firm) => boolean> = { all: () => true, left: (f) => f.left > 0, needs: (f) => f.items.some(needs), waiting: (f) => f.items.some((i) => i.status === 'waiting'), done: (f) => f.items.every((i) => i.status === 'done') };

/** Which company is done, which one is being checked, and which ones are left. */
function Companies({ firms, step, part: soFar, on }: { firms: Firm[]; step?: string; part: number; on: boolean }) {
  const { job } = useApp();
  const [part, setPart] = useState<Part>('all'), [open, setOpen] = useState<string[]>([]);
  const pay = job === 'payments', { who, one } = JOBS[job], n = (p: Part) => firms.filter(PARTS[p]).length, list = firms.filter(PARTS[part]);
  const badge = (i: Item) => { const s = statusOf(i); return <><span className={`s ${i.status === 'working' && !on ? 'wait' : s.cls}`}>{i.status === 'working' ? (on ? 'Checking now' : 'Paused') : s.text}</span><From item={i} /></>; };
  // Before the check: why the item came to the agent. After it: what the agent found.
  const said = (i: Item) => (i.status === 'working' ? step ?? 'Starting' : i.headline || <span className="so">{i.reason}</span>);
  return (
    <section className="cos">
      <h2>{cap(who)} by {who}</h2>
      <Tabs value={part} onChange={setPart} tabs={[['all', 'All', n('all')], ['left', 'Pending', n('left')], ['needs', 'Approval required', n('needs')], ...(n('waiting') ? [['waiting', 'Waiting for reply', n('waiting')] as [Part, string, number]] : []), ['done', 'Finished', n('done')]]} />
      <div className="tw"><table className={`t rows firms${pay ? ' pay' : ''}`}>
        <colgroup><col style={{ width: '24%' }} /><col style={{ width: 176 }} /><col style={{ width: 118 }} /><col style={{ width: 130 }} />{pay && <col style={{ width: 130 }} />}<col /></colgroup>
        <thead><tr><th>{cap(who)}</th><th>Status</th><th>Progress</th><th className="n">{JOBS[job].sum}{JOBS[job].sumNote && <small>{JOBS[job].sumNote}</small>}</th>{pay && <th className="n">Disputed amount</th>}<th>Details</th></tr></thead>
        <tbody>{list.map((f) => {
          const many = f.items.length > 1, shown = many && open.includes(f.name), now = f.items.find((i) => i.status === 'working');
          // The most pressing item speaks for the company.
          const lead = now ?? f.items.find(needs) ?? f.items.find((i) => i.status === 'waiting') ?? f.items.find((i) => i.status === 'new') ?? f.items[0];
          const go = () => (many ? setOpen((l) => (shown ? l.filter((x) => x !== f.name) : [...l, f.name])) : void (location.hash = href(f.items[0].id)));
          const pct = Math.floor((100 * (f.items.length - f.left + (now ? soFar : 0))) / f.items.length), told = many && news(f);
          return <Fragment key={f.name}>
            <tr className={now ? 'at' : ''} onClick={go}>
              <td><button className="nm" aria-expanded={many ? shown : undefined}>{f.name}</button><small>{many ? plural(f.items.length, one) : lead.kind === 'statement' ? `To ${day(lead.ref.replace('Statement ', ''))}` : lead.ref}</small></td>
              <td>{badge(lead)}</td>
              <td className="nw" title={`The agent checked ${f.items.length - f.left} of ${plural(f.items.length, one)}`}><span className="pr" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>{pct}%</td>
              <td className="n">{inr(f.items.reduce((a, i) => a + i.amount, 0))}</td>{pay && <td className="n"><Disputed items={f.items} /></td>}
              <td>{told && !now ? <>{told.open ? <span className="so">{told.main}</span> : told.main}{told.more && <small>{told.more}</small>}</> : <>{said(lead)}{now && many && <small>{title(now)}</small>}</>}</td>
            </tr>
            {shown && f.items.map((i) => <tr key={i.id} className="sub1" onClick={() => { location.hash = href(i.id); }}><td><a href={href(i.id)} onClick={(e) => e.stopPropagation()}>{title(i)}</a></td><td>{badge(i)}</td><td /><td className="n">{inr(i.amount)}</td>{pay && <td className="n"><Disputed items={[i]} /></td>}<td>{said(i)}</td></tr>)}
          </Fragment>;
        })}{!list.length && <tr style={{ cursor: 'default' }}><td className="none" colSpan={pay ? 6 : 5}>No {who} here.</td></tr>}</tbody>
      </table></div>
    </section>
  );
}

const SampleBill = () => { const { run } = useApp(); return <button className="b" onClick={() => run(() => post('sample-bill'), 'A new bill arrived in the inbox folder.')}>Send a sample bill</button>; };

export function Needs() {
  const { items, me, job } = useApp();
  const mine = items.filter((i) => needs(i) && i.approver === me.id), nothing = useNothing();
  return (
    <>
      <div className="hd"><div><h1>Approval required</h1><p>{JOBS[job].name}, for {me.name}, {me.role}. The agent did the checking. You approve or send back.</p></div></div>
      <ItemTable items={mine} empty={nothing} /><Elsewhere />
    </>
  );
}

type Filter = 'all' | 'needs' | 'waiting' | 'alone' | 'new';
const FILTERS: Record<Filter, (i: Item) => boolean> = { all: () => true, needs, waiting: (i) => i.status === 'waiting', alone: (i) => i.status === 'done', new: (i) => i.status === 'new' || i.status === 'working' };
export function All() {
  const { items, job } = useApp();
  const { who, one } = JOBS[job], firms = byCompany(items).sort((a, b) => a.name.localeCompare(b.name));
  const [f, setF] = useState<Filter>('all'), [q, setQ] = useState(''), [pick, setPick] = useState('');
  // Another plant may not have the chosen company. Then all of them show again.
  const firm = firms.find((x) => x.name === pick), mine = firm?.items ?? items;
  const n = (k: Filter) => mine.filter(FILTERS[k]).length;
  const list = items.filter((i) => mine.includes(i) && FILTERS[f](i) && `${i.ref} ${i.party} ${i.headline || i.reason}`.toLowerCase().includes(q.toLowerCase()));
  const count = (l: Item[]) => { const w = l.filter(needs).length; return plural(l.length, one) + (w ? `, ${w} for approval` : ''); };
  return <>
    <div className="hd"><div><h1>All work</h1><p>{firm ? `${firm.name}: ${plural(mine.length, one)}, ${inr(mine.reduce((a, i) => a + i.amount, 0))}.` : `Everything the ${JOBS[job].name.toLowerCase()} agent has. Choose a ${who} to see only their work.`}</p></div><div className="ac">{job === 'bills' && <SampleBill />}<RunButton /></div></div>
    <div className="flt top1"><Picker light label={cap(who)} value={firm ? pick : ''} onChange={(k) => { setPick(k); setF('all'); }} options={[{ key: '', name: `All ${who}s`, more: `${plural(firms.length, who)}, ${plural(items.length, one)}` }, ...firms.map((x) => ({ key: x.name, name: x.name, more: count(x.items) }))]} />
      <input type="search" placeholder="Search this list" aria-label="Search this list" value={q} onChange={(e) => setQ(e.target.value)} />{(firm || q) && <button className="lk" onClick={() => { setPick(''); setQ(''); setF('all'); }}>Show all</button>}</div>
    <Tabs value={f} onChange={setF} tabs={[['all', 'All', n('all')], ['new', 'Pending', n('new')], ['needs', 'Approval required', n('needs')], ['waiting', 'Waiting for reply', n('waiting')], ['alone', 'Finished', n('alone')]]} />
    <div style={{ height: 16 }} /><ItemTable items={list} empty="Nothing here." /></>;
}

/** The systems this agent reads, and what it is getting from each of them right now. */
function Systems({ item, job }: { item: ItemDetail | null; job: Job }) {
  const steps = item?.steps ?? [], last = steps.at(-1), busy = item?.status === 'working';
  const fetching = useFetching(last?.id, busy);
  return (
    <div className="sys"><ul>{JOB_SYSTEMS[job].map((s) => {
      const mine = steps.filter((x) => systemOf(x) === s), now = busy && !!last && systemOf(last) === s;
      const state = now && fetching ? 'on' : mine.length ? 'got' : '';
      return <li key={s} className={state} data-now={now || undefined}><Icon name={s} size={20} /><div><b>{SYSTEMS[s].name}</b><small>{now && fetching ? `Getting ${reading(last!)}` : mine.length ? `${mine.length} read${mine.length === 1 ? '' : 's'}: ${reading(mine.at(-1)!)}` : SYSTEMS[s].what}</small></div></li>;
    })}</ul><p className="so">Sample files stand in for these systems in the demo.</p></div>
  );
}

/** Follows the chosen agent from item to item. */
export function Live() {
  const { state, job, items } = useApp();
  const now = items.find((i) => i.status === 'working');
  const last = useRef('');
  useEffect(() => { if (now) last.current = now.id; }, [now]);
  const kept = items.find((i) => i.id === last.current && i.status !== 'new');
  const fallback = items.filter((i) => !['new', 'working'].includes(i.status) && i.by !== 'rules').at(-1);
  const left = items.filter((i) => i.status === 'new').length;
  // Once the line is empty, go back to the last item that needed reading. It is the one worth talking about.
  const show = now ?? (left || kept?.by !== 'rules' ? kept : null) ?? fallback ?? kept;
  const detail = useItem(show?.id);
  return (
    <div className="lv">
      <div className="lvb"><h1>{JOBS[job].name}</h1><span className="so">{state.paused || (now && !state.running[job]) ? 'Paused' : now ? `Working on ${now.party && now.kind !== 'statement' ? `${title(now)}, ${now.party}` : title(now)}` : left ? 'Not running' : 'Everything is checked'}</span><div className="ac"><span className="so">{left ? `${left} pending` : ''}</span><RunButton /></div></div>
      <Systems item={detail} job={job} />
      {show ? <Case id={show.id} live /> : <div className="empty" style={{ padding: '48px 28px' }}><h1>The agent has not started yet.</h1><p>Press Start the agent. You see which system it reads from, each paper it opens on the left, and what it checks on the right.</p></div>}
    </div>
  );
}
