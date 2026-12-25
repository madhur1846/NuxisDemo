// One shortage told in six scenes, the way the team works on it: stock, questions, ways, check, decision, goods.
// Everything on the screen comes from the real work. Only the pace is slowed down, so that people can follow.
import { useEffect, useState } from 'react';
import type { Chosen, Ledger, Msg, Work } from '../../../shared/purchase.ts';
import { inr, post, useApp } from '../api.ts';
import { Icon } from '../ui.tsx';
import { CallButton, HOW, d1, dayName, nameOf, num, unitOf, useP, wd } from './kit.tsx';
import { PlayBox } from './Purchase.tsx';
import { Approve, Plan } from './WorkPage.tsx';
import { OrderPaper } from './Records.tsx';
import { GuideBar, LateGoods } from './Guide.tsx';
import { By } from './Team.tsx';

const BY: Record<Scene, string> = { stock: 'Shortage agent', ask: 'Follow-up agent', ways: 'Shortage agent', check: 'Ordering agent', decide: 'Ordering agent', goods: 'Follow-up agent' }, FROM: Partial<Record<Scene, string>> = { ask: 'Shortage agent', ways: 'Follow-up agent', check: 'Shortage agent', goods: 'Ordering agent' };

const SCENES = ['stock', 'ask', 'ways', 'check', 'decide', 'goods'] as const;
type Scene = (typeof SCENES)[number];
const isOrder = (m: Msg) => m.side === 'us' && m.text.includes('Please find our order');

/** The talks that belong to the questions of this work, also the call in which a shortage was found out. */
function talksOf(w: Work, all: Msg[], work: Work[]) {
  const parents = work.filter((x) => x.kind === 'confirm' && x.follows.includes(w.id)).map((x) => x.id);
  const own = all.filter((m) => m.work === w.id), cut = own.find(isOrder)?.id ?? Infinity, asked = own.filter((m) => m.id < cut && m.with !== 'Planning'), day = asked.at(-1)?.day;
  return { msgs: [...all.filter((m) => parents.includes(m.work)), ...asked.filter((m) => m.day === day)], planning: own.filter((m) => m.with === 'Planning').slice(-2) };
}

/* ---------- what has been shown already, so that coming back does not start again ---------- */
interface Seen { at: number; shown: number; held: boolean }
let seen = new Map<string, Seen>();
export const forget = () => { seen = new Map(); };

export function Story({ w, auto, after }: { w: Work; auto: boolean; after?: React.ReactNode }) {
  const p = useP(), { msgs, planning } = talksOf(w, p.messages, p.work), id = `${w.id}-${w.again}-${w.first?.days[0] ?? ''}`, [, draw] = useState(0);
  const has: Record<Scene, boolean> = { stock: !!w.first, ask: msgs.length > 0, ways: w.options.length > 0 && w.phase !== 'ask', check: !!w.checks && !['found', 'ask', 'solve', 'agree', 'check'].includes(w.phase), decide: w.status === 'needs_you' || !!w.approved_by || ['watching', 'done'].includes(w.status), goods: ['watching', 'done'].includes(w.status) };
  let last = 0; SCENES.forEach((s, i) => { if (has[s]) last = i; });
  if (!seen.has(id)) seen.set(id, auto ? { at: 0, shown: 0, held: false } : { at: last, shown: 9999, held: true });
  const s = seen.get(id)!, set = (x: Partial<Seen>) => { seen.set(id, { ...seen.get(id)!, ...x }); draw((n) => n + 1); };
  const scene = SCENES[Math.min(s.at, last)], heard = s.shown >= msgs.length, answered = (w.options.length > 0 && w.phase !== 'ask') || ['watching', 'done'].includes(w.status), next = SCENES.findIndex((x, i) => i > s.at && has[x]);

  // The messages come one after the other.
  useEffect(() => { if (scene !== 'ask' || heard) return; const t = setTimeout(() => set({ shown: s.shown + 1 }), msgs[s.shown]?.side === 'them' ? 1700 : 1000); return () => clearTimeout(t); }, [scene, s.shown, msgs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // The next scene begins when this one is told and the agent has got that far. The decision waits for the person.
  useEffect(() => {
    if (s.held || next < 0 || scene === 'decide' || (scene === 'ask' && (!heard || !answered))) return;
    const t = setTimeout(() => set({ at: next }), scene === 'stock' ? 6500 : scene === 'ask' ? 2600 : scene === 'check' ? 6000 : 8000); return () => clearTimeout(t);
  }, [scene, s.held, next, heard, answered]); // eslint-disable-line react-hooks/exhaustive-deps
  // A yes takes everybody to the goods.
  const [was, setWas] = useState(w.status);
  useEffect(() => { if (was !== 'watching' && w.status === 'watching' && w.approved_by) set({ at: 5 }); if (was === 'needs_you' && w.phase === 'ask') set({ at: 1, held: false }); setWas(w.status); }, [w.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const way = w.ways[w.pick], label: Record<Scene, [string, string]> = {
    stock: ['Counts stock', BY.stock], ask: ['Asks around', BY.ask], ways: ['Finds a way', BY.ways], check: ['Checks it', BY.check],
    decide: ['Your decision', w.status === 'needs_you' ? 'Needs a yes' : w.approved_by ? `Yes from ${w.approved_by.split(' ')[0]}` : has.goods ? 'Within the limit' : 'You'], goods: ['Follows goods', BY.goods],
  };
  return <section className="card px-story">
    <header><div><h2>{w.title}<span>, Plant {w.plant}</span></h2></div>{(s.held || s.at === last) && <button className="lk" onClick={() => set({ at: 0, shown: 0, held: false })}>Play again</button>}</header>
    <ol className="px-stages">{SCENES.map((x, i) => <li key={x} className={has[x] && i <= s.at ? 'ok' : ''}><button disabled={!has[x]} aria-current={scene === x ? 'step' : undefined} onClick={() => set({ at: i, held: true, shown: i === 1 ? s.shown : 9999 })}><i>{has[x] && i < s.at ? <Icon name="check" size={13} /> : i + 1}</i><b>{label[x][0]}</b><small>{label[x][1]}</small></button></li>)}</ol>
    <div className="px-scene" key={`${id}-${scene}`}>
      {has[scene] && <By w={w} role={BY[scene]} from={FROM[scene]} />}
      {!has.stock ? <p className="so">It starts in a moment.</p> : scene === 'stock' ? <Stock w={w} /> : scene === 'ask' ? <Asking w={w} list={msgs.slice(0, s.shown)} all={msgs} answered={answered && heard} /> : scene === 'ways' ? <Ways w={w} planning={planning} /> : scene === 'check' ? <Checked w={w} /> : scene === 'decide' ? <Decide w={w} /> : <Goods w={w} />}
      {has.stock && (scene !== 'ask' || heard) && <GuideBar w={w} spot={scene} />}
    </div>
    {after && scene === (w.status === 'needs_you' ? 'decide' : 'goods') && <footer>{after}</footer>}
    {!way && w.status === 'needs_you' && scene === 'decide' && <p className="nt am">There is no way to save these days. Please tell the customer early. The agent calculates again with every change.</p>}
  </section>;
}

/* ---------- 1. the stock, day by day ---------- */
/** One column for each day: what is made, what comes in, and how much is left in the evening. */
export function Days({ l, balance, plant, plan, small }: { l: Ledger; balance: number[]; plant: number; plan?: Chosen[]; small?: boolean }) {
  const p = useP(), unit = unitOf(p, l.part), amount = (x: number) => num(unit === 'pcs' ? Math.floor(x) : x), n = Math.min(l.days.length, Math.max(8, l.stop + 2), 11), hi = Math.max(1, l.usable, ...balance.slice(0, n), ...l.balance.slice(0, n)), lo = Math.max(1, ...l.balance.slice(0, n).map((x) => -x));
  // The narrow picture has room for eight days: the ones around the first stop.
  const from = small ? Math.max(0, n - 8) : 0;
  const uses = new Set(p.bom.filter((b) => b.part === l.part).map((b) => b.product)), lines = new Set(p.lines.filter((x) => x.plant === plant).map((x) => x.id));
  return <ol className="px-days" style={{ gridTemplateColumns: `repeat(${n - from}, minmax(0, 1fr))` }}>{l.days.slice(0, n).map((d, i) => {
    if (i < from) return null;
    const made = p.plan.filter((r) => r.date === d && lines.has(r.line) && uses.has(r.product)), b = balance[i], bad = b < -0.005, more = (plan ?? []).filter((c) => c.from === i && c.qty > 0).reduce((a, c) => a + c.qty, 0), into = (l.into[i] ?? 0) + (plan ? more : 0);
    return <li key={d} className={bad ? 'bad' : ''} style={{ animationDelay: `${i * 0.14}s` }}>
      <b>{small ? wd(d) : dayName(d)}</b><small>{small ? Number(d.slice(8)) : d1(d)}</small>
      <div className="col"><span className="in">{into > 0.5 && <em title="What will be usable, after the usual rejects"><Icon name="truck" size={14} />+{num(into)}</em>}</span><div className="up"><i style={{ height: `${bad ? 0 : Math.max(3, (b / hi) * 100)}%` }} /></div><div className="dn"><i style={{ height: `${bad ? Math.max(14, (-b / lo) * 100) : 0}%` }} /></div></div>
      <strong>{amount(Math.abs(b))}{small ? '' : ` ${unit}`}</strong><small>{bad ? 'short' : 'left'}</small>
      <p>{made.length ? <>{num(made[0].qty)} {p.products.find((x) => x.code === made[0].product)?.name}{made.length > 1 && ` and ${made.length - 1} more`}</> : 'Not needed'}</p>
    </li>;
  })}</ol>;
}
function Stock({ w }: { w: Work }) {
  const p = useP(), l = w.first!, unit = unitOf(p, l.part), name = nameOf(p, l.part), stop = l.stop >= 0 ? l.days[l.stop] : '', c = l.coming[0], names = l.pieces.map((x) => p.products.find((q) => q.code === x.product)?.name).filter(Boolean), t = c && p.trust.find((x) => x.supplier === c.from);
  const from = p.work.find((x) => x.kind === 'confirm' && x.follows.includes(w.id));
  return <>
    <p className="px-big">{stop ? <>{name} runs out on <b>{dayName(stop)}, {d1(stop)}</b>.</> : 'There is enough.'}</p>
    <p className="px-sub">{names.length > 0 && `Then the plant cannot make ${names.join(' and ')}. `}{from ? `The agent found this out in its follow-up of ${from.title.split(',')[0]}. ` : ''}{l.paperStop < 0 ? 'The ERP shows no problem, because it takes every delivery date as true.' : l.paperStop > l.stop ? `The ERP shows the problem only on ${d1(l.days[l.paperStop])}, because it takes every delivery date as true.` : ''}</p>
    <dl className="px-facts"><div><dt>In the store</dt><dd>{num(l.usable)} {unit}</dd></div>{l.checking > 0 && <div><dt>Waits in quality, not usable yet</dt><dd>{num(l.checking)} {unit}</dd></div>}{c && <div><dt>Next delivery, {c.from}</dt><dd>{num(c.qty)} {unit}<small>due {d1(c.due)}{t && t.safe > 0 ? `, often up to ${t.safe} ${t.safe === 1 ? 'day' : 'days'} late` : ''}</small></dd></div>}</dl>
    <Days l={l} balance={l.balance} plant={w.plant} />
  </>;
}

/* ---------- 2. the questions ---------- */
/** One card for each talk. A message that has not been shown yet is only announced. */
export function Talks({ list, all }: { list: Msg[]; all: Msg[] }) {
  const who = [...new Set(all.map((m) => m.with))], next = all[list.length];
  return <div className="px-talks" style={{ gridTemplateColumns: `repeat(${Math.min(3, Math.max(who.length, 2))}, minmax(0, 1fr))` }}>{who.map((name) => {
      const mine = list.filter((m) => m.with === name), first = all.find((m) => m.with === name)!, said = [...mine].reverse().find((m) => m.understood), typing = next?.with === name && next.side === 'them' && mine.length > 0, open = mine.length > 0 && !typing && mine.at(-1)!.side === 'us' && !said, call = all.some((m) => m.with === name && m.how === 'phone');
      return <article key={name} className={`${call ? 'call' : ''}${mine.length ? '' : ' off'}`}>
        <header><i>{first.person.split(' ').map((x) => x[0]).join('')}</i><div><b>{first.person}</b><small>{first.how === 'inside' ? `${name}, asked by the ${first.with === 'Accounts' ? 'Follow-up' : 'Shortage'} agent` : name}</small></div><span>{HOW[(mine.at(-1) ?? first).how]}</span></header>
        {call && <div className="wave" aria-hidden="true">{Array.from({ length: 34 }, (_, i) => <i key={i} style={{ animationDelay: `${(i * 97) % 900}ms`, animationPlayState: said ? 'paused' : 'running' }} />)}</div>}
        <div className="px-lines">{mine.map((m) => <div key={m.id} className={`px-m ${m.side}`}><p lang={/[\u0900-\u097F]/.test(m.text) ? 'hi' : undefined}>{m.text}</p>{m.english && /[\u0900-\u097F]/.test(m.text) && <p className="tr">{m.english}</p>}</div>)}{typing && <div className="px-m them dots"><i /><i /><i /></div>}{open && <p className="so">Waiting for the answer</p>}</div>
        {call && said && <CallButton list={all.filter((m) => m.with === name)} />}
        {said && <footer><Icon name="check" size={15} />{said.understood}</footer>}
      </article>;
    })}</div>;
}
function Asking({ w, list, all, answered }: { w: Work; list: Msg[]; all: Msg[]; answered: boolean }) {
  const p = useP(), { run } = useApp(), unit = unitOf(p, w.part), a = w.first, b = w.before, worse = !!a && !!b && b.short > a.short + 0.5;
  return <>
    <div className="px-h"><p className="px-big">{answered ? (worse ? <>The answers make it worse: <b>{num(b!.short)} {unit} short</b>, not {num(a!.short)}.</> : 'Now it knows what is really there.') : 'It asks everybody who knows more.'}</p><label className="cb"><input type="checkbox" checked={p.play} onChange={(e) => run(() => post('p/play', { on: e.target.checked }))} />I play the suppliers</label></div>
    {p.play && !answered && <PlayBox only={w} />}
    <Talks list={list} all={all} />
    <p className="so px-note">Suppliers and colleagues are simulated. No message or call leaves this computer. Qwen or Claude reads only what a person types.</p>
  </>;
}

/* ---------- 3. the ways ---------- */
function Ways({ w, planning }: { w: Work; planning: Msg[] }) {
  const p = useP(), way = w.ways[w.pick], used = new Map((way?.chosen ?? []).map((c) => [c.id, c])), unit = unitOf(p, w.part), [on, setOn] = useState(false), sorted = [...w.options].sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id)) || Number(!!a.no) - Number(!!b.no));
  useEffect(() => { const t = setTimeout(() => setOn(true), 3400); return () => clearTimeout(t); }, []);
  const l = w.before!;
  return <>
    <p className="px-big">{way ? way.covers ? <>The best plan it found keeps the line running for <b>{inr(way.cost)} extra</b>.</> : <>No plan covers everything. This one covers the most, for <b>{inr(way.cost)} extra</b>.</> : 'It found no way that helps in time.'}</p>
    <div className="px-ww">
      <ul>{sorted.map((o, i) => { const c = used.get(o.id); return <li key={o.id} className={c ? 'use' : o.no ? 'no' : ''} style={{ animationDelay: `${0.8 + i * 0.3}s` }}><Icon name={c ? 'check' : o.no ? 'close' : 'orders'} size={16} /><div><b>{o.title}{c && ['other_source', 'transfer'].includes(c.kind) ? `, ${num(c.qty)} ${unit}` : ''}</b><small>{c ? c.detail : o.no || `${o.detail}. Possible, but dearer or not needed`}</small></div></li>; })}</ul>
      {way && <div><div className="px-sw" role="group" aria-label="Compare"><button aria-pressed={!on} onClick={() => setOn(false)}>If nobody acts</button><button aria-pressed={on} onClick={() => setOn(true)}>With this plan</button></div>
        <Days l={l} balance={on ? way.balance : l.balance} plant={w.plant} plan={on ? way.chosen : undefined} small />
        {planning.length > 0 && <p className="px-ok"><b>{planning[0].person}, Planning:</b> {planning.at(-1)!.side === 'them' ? planning.at(-1)!.text : 'has been asked if the line can do this.'}</p>}</div>}
    </div>
  </>;
}

/* ---------- 4. the check ---------- */
/** Another agent adds everything up again. It does not take over a single number from the plan. */
export function Checked({ w }: { w: Work }) {
  const l = w.checks?.list ?? [], bad = l.filter((c) => !c.ok).length;
  return <><p className="px-big">{bad ? <>It found <b>{bad} mistake{bad > 1 ? 's' : ''}</b>.</> : <>It added everything up again. <b>All {l.length} points are right.</b></>}</p>
    <ul className="px-check">{l.map((c, i) => <li key={c.text} className={c.ok ? '' : 'bad'} style={{ animationDelay: `${0.5 + i * 0.6}s` }}><i><Icon name={c.ok ? 'check' : 'close'} size={16} /></i><div><b>{c.text}</b><small>{c.detail}</small></div></li>)}</ul></>;
}

/* ---------- 5. the decision ---------- */
function Decide({ w }: { w: Work }) {
  const way = w.ways[w.pick], held = w.before?.heldUp ?? 0, wrote = [...w.steps].reverse().find((s) => s.who === 'Person' && / (wrote|chose): /.test(s.text))?.text;
  if (!way) return <p className="px-big">Nothing to decide.</p>;
  return <>
    <div className="px-money"><span>Spend<b>{inr(way.cost)}</b>extra</span><i /><span title="Goods that could not be made in time. The customer may still take them later.">Sales at risk<b>{inr(held)}</b>{way.covers ? 'without this plan' : 'only a part is covered'}</span><Approve w={w} /></div>
    {wrote && <p className="px-wrote"><Icon name="talk" size={16} />{wrote}</p>}
    <Plan w={w} /><LateGoods way={way} />
  </>;
}

/** The step changes the production plan. No goods belong to it. */
const isMove = (c: { kind: string }) => c.kind === 'swap' || c.kind === 'later';

/* ---------- 6. the goods ---------- */
export function Goods({ w }: { w: Work }) {
  const p = useP(), way = w.ways[w.pick], [paper, setPaper] = useState(''), days = w.before?.days ?? [], unit = unitOf(p, w.part), left = p.deliveries.filter((d) => w.follows.includes(d.id)).sort((x, y) => (x.leaves || x.due).localeCompare(y.leaves || y.due));
  if (!way) return <p className="px-big">{w.headline}</p>;
  // Two deliveries of the same size: what is still open is the later one, so the matching starts at the end.
  const rows = [...way.chosen].sort((x, y) => y.from - x.from).map((c) => {
    const usable = days[c.from] ?? '', d = c.kind === 'special' ? left.find((x) => x.id === c.ref) : ['other_source', 'transfer'].includes(c.kind) ? left.findLast((x) => Math.abs(x.qty - c.qty) < 0.01 && (c.kind === 'transfer' ? x.kind === 'transfer' : x.supplier === c.supplier)) : undefined;
    if (d) left.splice(left.indexOf(d), 1);
    const here = !d && !isMove(c), ready = !!usable && p.day >= usable;
    const at = isMove(c) ? 1 : c.kind === 'check_lot' ? (ready ? 1 : 0) : here ? (ready ? 3 : 2) : d?.sent ? 1 : 0;
    const names = isMove(c) ? ['Asked Planning', 'Plan changed'] : c.kind === 'check_lot' ? ['First in line at quality', `Usable ${usable ? d1(usable) : ''}`] : [c.kind === 'other_source' ? 'Ordered' : 'Booked', 'On the road', 'Arrived', `Usable ${usable ? d1(usable) : ''}`];
    return { c, d, at, names };
  }).sort((x, y) => way.chosen.indexOf(x.c) - way.chosen.indexOf(y.c));
  return <>
    <p className="px-big">{w.status === 'done' ? w.headline : !way.covers ? <><b>{num(way.left)} {unit} stay missing</b>, so the line loses some hours. The agent watches the rest.</> : <>The line keeps running. The agent watches until the goods are <b>on the line</b>.</>}</p>
    <ul className="px-track">{rows.map(({ c, d, at, names }) => <li key={c.id}><div><b>{c.title}{c.qty > 0 && ['other_source', 'transfer'].includes(c.kind) ? `, ${num(c.qty)} ${unit}` : ''}</b>{d && d.kind === 'order' && <button className="lk" onClick={() => setPaper(d.po)}>See {d.po}</button>}</div>
      <ol style={{ gridTemplateColumns: `repeat(${names.length}, 1fr)` }}>{names.map((n, i) => <li key={n} className={i <= at ? (i === at && at < names.length - 1 ? 'cu' : 'ok') : ''}><i>{i === at && at < names.length - 1 && names.length > 2 ? <Icon name="truck" size={15} /> : i <= at ? <Icon name="check" size={13} /> : null}</i>{n}</li>)}</ol></li>)}</ul>
    {w.before && <Days l={w.before} balance={way.balance} plant={w.plant} plan={way.chosen} />}
    {paper && <OrderPaper po={paper} close={() => setPaper('')} />}
  </>;
}
