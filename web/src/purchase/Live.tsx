// The whole job from the customer's order to the material on the line, told as one flow.
// Right: what the AI Purchase Executive gives to its agents, one after the other. Left: what that agent does at this moment.
// Everything on the screen comes from the real work of the server. Only the pace is slowed down, so that people can follow.
import { useEffect, useRef, useState } from 'react';
import type { WStep, Msg, PState, Way as Way_, Work } from '../../../shared/purchase.ts';
import { ACTS, actOf, type Act } from '../../../shared/live.ts';
import { inr, post, useApp } from '../api.ts';
import { Icon } from '../ui.tsx';
import { d1, dayName, nameOf, num, unitOf, useP, wd } from './kit.tsx';
import { Approve } from './WorkPage.tsx';
import { GuideBar, LateGoods, laterText } from './Guide.tsx';
import { Checked, Days, Talks } from './Story.tsx';
import { Tight } from './CasePage.tsx';
import { Simulated } from './Home.tsx';
import { Because } from './Because.tsx';
import { Chain, Email, Ordered, StepRows, StepView, Way, replyOf } from './Steps.tsx';
import { member } from './Team.tsx';

const WHO: Record<Act, string> = { orders: 'Shortage agent', email: 'Follow-up agent', line: 'Shortage agent', ask: 'Follow-up agent', ways: 'Shortage agent', check: 'Ordering agent', decide: 'You', send: 'Ordering agent', goods: 'Follow-up agent' };
/** How long a scene stays before the next one may begin. The talks, the decision and the goods have their own end. */
const STAY: Partial<Record<Act, number>> = { orders: 6500, email: 8000, line: 8500, ways: 8000, check: 6000 };

const NONE: Way_ = { chosen: [], cost: 0, buy: 0, covers: false, left: 0, balance: [] };
/** The shortage this page tells: the one that is open, or the last one that was closed. */
const pick = (p: PState) => { const l = p.work.filter((w) => w.kind === 'rescue'); return l.find((w) => !['done', 'watching'].includes(w.status)) ?? l.find((w) => w.status !== 'done') ?? p.work.find((w) => w.kind === 'confirm' && w.status === 'waiting' && !!w.asks.some((a) => a.held)) ?? l.at(-1); };
const asked = (p: PState, w: Work): Msg[] => { const to = new Set(w.asks.filter((a) => a.what !== 'supply').map((a) => a.to)), l = p.messages.filter((m) => m.work === w.id && to.has(m.with)), cut = l.find((m) => m.side === 'us' && m.text.includes('Please find our order'))?.id ?? Infinity; return l.filter((m) => m.id < cut); };

/* Where the telling is. It stays when somebody looks at another page and comes back. */
interface Place { id: string; at: number; said: number; on: boolean; read?: boolean }
let place: Place = { id: '', at: 0, said: 0, on: false };
/** The start was pressed for a new problem: the case that opens now is told from the beginning. */
let begin = false;
/** The start was pressed, and the server has not answered yet. */
let pressed = false;
/** Whether the telling on this page has already come to the plan. Ask AI does not suggest questions about it before. */
export const planTold = (id: string) => !location.hash.startsWith('#/p/live') || place.id !== id || place.at >= ACTS.indexOf('ways');

export function Live({ asking, show }: { /** Ask AI is open. */ asking: boolean; /** The part a link asks for. */ show: string }) {
  const p = useP(), { me, state, run, say, setMe } = useApp(), [, draw] = useState(0), w = pick(p), waits = !!p.hit?.held, trouble = waits && p.hit!.bad, fresh = p.outside.next?.id === 'mail';
  const [look, setLook] = useState<{ act: Act; step?: number } | null>(null), here = useRef<HTMLLIElement>(null), left = useRef<HTMLDivElement>(null);
  const set = (x: Partial<Place>) => { place = { ...place, ...x }; draw((n) => n + 1); };
  const talks = w ? asked(p, w) : [], bought = !!w?.trail.some((t) => t.kind === 'order'), moved = !!w && !bought && w.steps.some((s) => s.text === 'Production plan changed'), settled = !!w && !['ask', 'found', 'solve'].includes(w.phase);
  const has = (a: Act): boolean => !!w && ({ orders: true, email: !!replyOf(p, w), line: !!w.first && !!w.before, ask: talks.length > 0, ways: w.options.length > 0 && settled, check: !!w.checks && settled && !['agree', 'check'].includes(w.phase), decide: w.status === 'needs_you' || !!w.approved_by, send: bought || moved, goods: w.trail.some((t) => t.kind === 'accepted') })[a];
  let last = 0; ACTS.forEach((a, i) => { if (has(a)) last = i; });
  if (w && begin && place.id !== w.id) { begin = false; place = { id: w.id, at: 0, said: 0, on: true, read: true }; }
  if (!waits) pressed = false; else if (place.on && !pressed) place.on = false; // a simulation ran while this page was closed
  if (w && (place.id !== w.id || (fresh && place.at > 0 && !place.on))) place = { id: w.id, at: fresh ? 0 : last, said: fresh ? 0 : 9999, on: false, read: !fresh };
  const at = Math.min(place.at, last), act = ACTS[at], heard = place.said >= talks.length, next = ACTS.findIndex((a, i) => i > at && has(a)), done = !!w && (w.status === 'done' || (moved && !w.follows.length)) && at === last, outside = p.outside.next?.id;
  const on = place.on && !done, shown = look?.act ?? act, still = !on || !!look, before = (fresh || trouble) && !place.on;

  // The talks come one message after the other.
  useEffect(() => { if (!on || act !== 'ask' || heard) return; const t = setTimeout(() => set({ said: place.said + 1 }), talks[place.said]?.side === 'them' ? 1700 : 1000); return () => clearTimeout(t); }, [on, act, place.said, talks.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = next >= 0 && !(act === 'ask' && (!heard || !has('ways'))) && !(act === 'decide' && w?.status === 'needs_you') && !(act === 'send' && !has('goods'));
  // The next part begins when this one is told and the agents have got that far. The decision waits for the person.
  useEffect(() => {
    if (!on || !ready) return;
    const t = setTimeout(() => set({ at: next }), act === 'orders' && place.read ? 300 : STAY[act] ?? 2200); return () => clearTimeout(t);
  }, [on, act, next, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  // Emails, the ERP and the days come from outside. While the flow runs they come by themselves.
  useEffect(() => {
    const wait = !on || p.busy || !outside ? 0 : act === 'orders' && outside === 'mail' ? STAY.orders! : act === 'send' && (outside === 'erp' || outside === 'accept') ? 3200 : act === 'goods' && outside === 'day' ? 4200 : 0;
    if (!wait) return; const t = setTimeout(() => { if (outside === 'mail') place.read = true; void run(() => post('p/outside', { id: outside, user: me.id })); }, wait); return () => clearTimeout(t);
  }, [on, act, outside, p.day, p.busy]); // eslint-disable-line react-hooks/exhaustive-deps
  // A changed plan goes through the agents again, and the flow stays at the decision.
  const open = w?.status === 'needs_you', turn = ACTS.indexOf('decide');
  const was = useRef(open); // A yes lets the flow go on, also when it was stopped.
  useEffect(() => { if (open && place.at > turn) set({ at: turn }); if (was.current && !open && place.at === turn) set({ on: true }); was.current = open; }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // Somebody may look at an earlier part while the agents go on. When they need a yes, the decision opens.
  useEffect(() => { if (on && act === 'decide' && open) setLook(null); }, [act, open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (on && !look) here.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [on, act, look]);

  // A new problem that stops no line opens no case.
  useEffect(() => { if (begin && !waits && !p.busy) { begin = false; say('The agents have counted again. No line stops because of this. What is left to do is in the work list.'); } }, [waits, p.busy]); // eslint-disable-line react-hooks/exhaustive-deps

  // While somebody asks, the flow waits. It goes on when the panel is closed.
  const held = useRef(false);
  useEffect(() => { if (asking && place.on) { held.current = true; set({ on: false }); } if (!asking && held.current) { held.current = false; setLook(null); set({ on: true }); } }, [asking]); // eslint-disable-line react-hooks/exhaustive-deps
  // An answer can point to a part of the flow. It opens on the left.
  useEffect(() => { if (!show) return; const a = ACTS.find((x) => x === show); if (a && has(a)) { if (place.on) set({ on: false }); setLook({ act: a }); } location.replace('#/p/live'); }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  // A long talk moves up, so that the newest message can be seen. Every new scene starts at the top.
  useEffect(() => { left.current?.scrollTo({ top: on && !look && shown === 'ask' ? left.current.scrollHeight : 0, behavior: shown === 'ask' && on ? 'smooth' : 'auto' }); }, [shown, look?.step, on ? place.said : 0]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!w) return <div className="lx"><header><h1>Live agent</h1></header><p className="empty">Nothing to do. No material is short.</p></div>;
  const start = async () => {
    setLook(null); held.current = false;
    // A simulation has changed something. The agents begin with it now. A new problem is told from its beginning.
    if (waits) { pressed = true; begin = trouble && !p.hit!.work; if (!(await run(() => post('p/run', { on: true, user: me.id })))) { pressed = begin = false; return; } if (!begin) set(trouble ? { at: 0, said: 0, on: true, read: false } : { on: true }); return; }
    if (!fresh && done) { if (!(await run(() => post('p/reset')))) return; const head = state.people.find((x) => x.decides.includes('orders')); if (head) setMe(head.id); set({ id: w.id, at: 0, said: 0, on: true, read: false }); return; }
    set({ on: true });
  };
  const text = told(p, w), boss = state.people.find((x) => x.id === w.approver), step = look?.step !== undefined ? w.steps[look.step] : undefined, role = before && trouble ? p.hit!.agent : step && step.who !== 'Person' ? step.who : shown === 'send' && moved ? 'Shortage agent' : WHO[shown], m = member(role);
  const you = act === 'decide' && open && !look;
  // A click on a part also tells why it was done and what comes next.
  const about: WStep | undefined = shown === 'decide' ? undefined : shown === 'orders' ? { who: 'Shortage agent', text: 'Looked at the customer orders', detail: '', day: p.day, at: '' } : w.steps.filter((s, k) => actOf(s, w.steps.slice(0, k)) === shown).at(-1);
  return <div className={`lx${on ? ' on' : ''}`}>
    <header><h1>Live agent</h1><Simulated /><span className="so">{dayName(p.day)}, {d1(p.day)}</span><div className="ac">{done && !waits && <span className="gn"><Icon name="check" size={16} />Finished</span>}{you ? <span className="so">Waits for you</span> : on ? (<button className="b" onClick={() => set({ on: false })}>Pause</button>) : <button className="b p" onClick={start}>{trouble ? 'Start the agent' : waits ? 'Go on' : done ? 'Start from the beginning' : at > 0 || place.on ? 'Go on' : 'Start the agent'}</button>}</div></header>
    <div className="lx-l" ref={left}>
      <div className="lx-who"><i className={role === 'You' ? 'you' : ''}><Icon name={m?.icon ?? 'people'} size={18} /></i><div><b>{role === 'You' ? boss?.name ?? 'You' : role}</b><small>{before && trouble ? 'Has not started yet' : step ? 'What it did exactly' : text[shown].job}</small></div>{look && on ? <button className="b" onClick={() => setLook(null)}>Back to live</button> : !step && on && !you && <i className="sp1" />}</div>
      <div className={`lx-s${still ? ' still' : ''}${before ? ' pre' : ''}`} key={`${shown}-${look?.step ?? ''}`}>{before && trouble ? <div className="lx-new"><span className="s needs">New problem</span><p className="px-big">{p.hit!.title}</p><p>{p.hit!.text}</p><p className="so">Press “Start the agent” to see what the agents do about it.</p></div> : step ? <StepView w={w} s={step} /> : <Scene act={shown} w={w} talks={still && has('ways') ? talks : talks.slice(0, place.said)} all={talks} />}{look && !step && about && !(before && trouble) && <Because w={w} s={about} />}</div>
      {step && <button className="lk lx-b" onClick={() => setLook({ act: look!.act })}>Back</button>}
    </div>
    <aside className="lx-r"><h2>AI Purchase Executive</h2><p className="so">It gives the work to its agents, one after the other.</p>
      <ol className="flow">{ACTS.map((a, i) => { const told = has(a) && i <= at && !before, now = i === at && !done, cur = shown === a, steps = w.steps.map((s, k) => ({ s, k })).filter(({ s, k }) => actOf(s, w.steps.slice(0, k)) === a), ends = !now || (a === 'ask' ? heard && has('ways') : a === 'decide' ? !open && !!w.approved_by : a === 'send' ? moved || has('goods') : a === 'goods' ? false : !on);
        if ((!has(a) && i < last) || (a === 'goods' && !bought && laterText(w.ways[w.pick] ?? NONE))) return null;
        return <li key={a} ref={now ? here : undefined} className={`${!told ? 'later' : now && !ends ? 'cur' : text[a].bad ? 'bad' : 'ok'}${cur && told ? ' sel' : ''}`}>
          <i className="nd">{!told ? i + 1 : now && !ends ? (on && !you ? <i className="sp1" /> : a === 'decide' ? '?' : <Icon name="dot" />) : text[a].bad ? '!' : <Icon name="check" size={14} />}</i>
          <div className="bd"><button className="hdg" disabled={!told} aria-expanded={cur} onClick={() => setLook(cur && look ? null : { act: a })}><b>{text[a].job}</b><span>{a === 'send' && (moved || (!bought && laterText(w.ways[w.pick] ?? NONE))) ? 'Shortage agent' : WHO[a]}</span></button>
            {told && (!now || ends || (a === 'goods' && text[a].found)) && <p className="fnd">{text[a].found}</p>}{told && now && !ends && a !== 'goods' && <Found key={`${a}-${on}`} wait={on ? { email: 5200, line: 4300, ways: 4200, check: 4200, orders: 4600 }[a as string] : 0} text={text[a].found} bad={text[a].bad} skip={['ask', 'decide', 'send'].includes(a)} />}
            {cur && told && look && steps.length > 0 && <StepRows list={steps.map(({ s }) => s)} at={steps.findIndex(({ k }) => k === look.step)} pick={(n) => setLook({ act: a, step: steps[n].k })} />}</div></li>; })}</ol>
    </aside>
  </div>;
}
/** The result appears on the right at the moment it can be seen on the left. */
function Found({ wait, text, bad, skip }: { wait?: number; text: string; bad?: boolean; skip: boolean }) {
  const [on, setOn] = useState(!wait); useEffect(() => { if (!wait) return; const t = setTimeout(() => setOn(true), wait); return () => clearTimeout(t); }, [wait]);
  return on && !skip ? <p className={`fnd in${bad ? ' rd' : ''}`}>{text}</p> : null;
}

/** What each part is about, and what it found, in one line. */
function told(p: PState, w: Work): Record<Act, { job: string; found: string; bad?: boolean }> {
  const unit = unitOf(p, w.part), name = nameOf(p, w.part), l = w.before ?? w.first, way = w.ways[w.pick], buy = way?.chosen.find((c) => c.kind === 'other_source'), from = w.supplier || replyOf(p, w)?.with || 'the supplier', own = (w.first?.coming ?? []).filter((c) => c.po === w.po), late = own.filter((c) => c.arrive > c.due).reduce((a, c) => a + c.qty, 0), all = own.reduce((a, c) => a + c.qty, 0), stop = w.first && w.first.stop >= 0 ? w.first.days[w.first.stop] : '', offers = w.asks.filter((a) => a.what === 'source'), can = offers.filter((a) => a.answer?.lots.length).length, bad = w.checks?.list.filter((c) => !c.ok).length ?? 0, t = w.trail.at(-1), who = lineOf(p, w)?.name ?? 'The line', later = way?.chosen.find((c) => c.kind === 'later'), plan = (!!later && !buy) || !w.trail.some((x) => x.kind === 'order') && w.steps.some((s) => s.text === 'Production plan changed');
  return {
    orders: { job: 'Look at the customer orders', found: `One order waits for ${name.toLowerCase()}` },
    email: { job: `Read the email from ${from}`, found: late ? `${num(late)} of ${num(all)} ${unit} come late` : 'Everything comes on time', bad: late > 0 },
    line: { job: 'See what this does to production', found: stop ? `${who} stops on ${dayName(stop)}, ${d1(stop)}` : 'No line stops', bad: !!stop },
    ask: { job: offers.length || !w.options.length ? 'Ask other suppliers for help' : 'Ask who can help', found: offers.length ? `${can} of ${offers.length} can send some` : 'All answers are here' },
    ways: { job: 'Find the best way out', found: buy ? `Buy ${num(buy.qty)} ${unit} from ${buy.supplier}` : later ? 'Make the goods later, no new order' : way ? 'A way without a new order' : 'No way helps in time', bad: !way },
    check: { job: 'Check the plan again', found: bad ? `${bad} mistake${bad > 1 ? 's' : ''} found` : `All ${w.checks?.list.length ?? 0} points are right`, bad: bad > 0 },
    decide: { job: 'Decide', found: w.approved_by ? `${w.approved_by} said yes` : `${inr(way?.cost ?? 0)} extra, ${inr(l?.heldUp ?? 0)} of sales at risk` },
    send: plan ? { job: 'Change the production plan', found: w.approved_by ? 'The new days are in the plan' : '' } : { job: 'Send the order', found: w.trail.some((x) => x.kind === 'accepted') ? `${buy?.supplier ?? 'The supplier'} accepted it` : 'Sent' },
    goods: { job: 'Follow the goods to the line', found: w.status === 'done' ? `The goods are here. ${who} keeps running` : t?.kind === 'arrived' ? 'Arrived, Quality tests them' : `They come on ${way && l ? d1(p.deliveries.find((d) => w.follows.includes(d.id) && d.po === t?.po)?.arrives || l.days[Math.max(0, (buy?.from ?? 1) - 1)]) : ''}` },
  };
}
/** The line that needs the material. */
export const lineOf = (p: PState, w: Work) => { const uses = new Set(p.bom.filter((b) => b.part === w.part).map((b) => b.product)); return p.lines.find((l) => l.plant === w.plant && p.plan.some((r) => r.line === l.id && uses.has(r.product))); };

function Scene({ act, w, talks, all }: { act: Act; w: Work; talks: Msg[]; all: Msg[] }) {
  const p = useP();
  if (act === 'orders') return <CustomerOrders w={w} />;
  if (act === 'email') return <Email w={w} />;
  if (act === 'line') return <><Chain w={w} />{w.first && <Days l={w.first} balance={w.first.balance} plant={w.plant} small />}<p className="so lx-n">{nameOf(p, w.part)} at the end of each day, in {unitOf(p, w.part)}.{w.first && w.first.paperStop < 0 ? ' The ERP shows no problem, because it takes every delivery date as true.' : ''}</p></>;
  if (act === 'ask') return <Talks list={talks} all={all} />;
  if (act === 'ways') return <Way w={w} />;
  if (act === 'check') return <Checked w={w} />;
  if (act === 'decide') return <Decision w={w} />;
  if (act === 'send') return w.trail.some((t) => t.kind === 'order') ? <Ordered w={w} /> : <Moved w={w} />;
  return <Goods w={w} />;
}

/* ---------- the orders of the customers ---------- */
function CustomerOrders({ w }: { w: Work }) {
  const p = useP(), from = w.first?.days[0] ?? p.day, days = [...new Set(p.plan.map((r) => r.date))].filter((d) => d >= from).sort().slice(0, 5), uses = new Set(p.bom.filter((b) => b.part === w.part).map((b) => b.product)), sup = w.supplier || p.deliveries.find((d) => d.po === w.po)?.supplier;
  const rows = p.products.map((x) => { const l = p.plan.filter((r) => r.product === x.code && days.includes(r.date)); return { x, qty: l.reduce((a, r) => a + r.qty, 0), first: l[0]?.date, line: p.lines.find((q) => q.id === l[0]?.line)?.name, waits: uses.has(x.code) }; }).filter((r) => r.qty).sort((a, b) => Number(a.waits) - Number(b.waits));
  return <><p className="px-big">These are the orders for {d1(days[0])} to {d1(days.at(-1)!)}. Is the material there for each one?</p>
    <ul className="lx-o">{rows.map((r, i) => <li key={r.x.code} className={r.waits ? 'wt' : ''} style={{ '--d': `${0.5 + i * 1.2}s` } as React.CSSProperties}><div><b>{r.x.customer}</b><small>{num(r.qty)} {r.x.name}</small></div><div><b>{r.line}</b><small>starts {wd(r.first)}, {d1(r.first)}</small></div><div className="n"><b>{inr(r.qty * r.x.price)}</b><small>order value</small></div><p>{r.waits ? <><Icon name="truck" size={16} />Waits for {nameOf(p, w.part).toLowerCase()} from {sup}</> : <><Icon name="check" size={16} />Material is there or confirmed</>}</p></li>)}</ul></>;
}

/* ---------- the decision ---------- */
function Decision({ w }: { w: Work }) {
  const p = useP(), way = w.ways[w.pick], unit = unitOf(p, w.part), buy = way?.chosen.find((c) => c.kind === 'other_source'), wrote = [...w.steps].reverse().find((s) => s.who === 'Person' && / (wrote|chose): /.test(s.text))?.text;
  if (!w.approved_by && w.status !== 'needs_you') return <p className="px-big"><i className="sp1" /> The agents work with what you wrote. {w.steps.at(-1)?.text}</p>;
  if (!way) return <p className="px-big">No way helps in time. Please tell the customer early.</p>;
  return <><p className="px-big">{buy ? <>{w.approved_by ? 'Approved: ' : 'Buy '}<b>{num(buy.qty)} {unit} from {buy.supplier}</b>{w.approved_by ? '.' : '?'} {way.covers ? 'Then the line keeps running.' : `${num(way.left)} ${unit} still stay missing.`}</> : laterText(way) ? <>{w.approved_by ? 'Approved: make ' : 'Make '}<b>{laterText(way)}</b>{w.approved_by ? '.' : '?'} {way.covers ? 'Then the line keeps running, and nothing is bought.' : ''}</> : way.chosen.map((c) => c.title).join('. ')}</p>
    <div className="px-money lx-m"><span>Extra cost<b>{inr(way.cost)}</b></span><span title="Goods that could not be made in time. The customer may still take them later.">Sales at risk without it<b>{inr(w.before?.heldUp ?? 0)}</b></span><Approve w={w} /></div>
    {wrote && <p className="px-wrote"><Icon name="talk" size={16} />{wrote}</p>}<LateGoods way={way} /><Reasons w={w} />{way.covers && <Tight w={w} />}{w.status === 'needs_you' && <GuideBar w={w} spot="decide" />}</>;
}

/** Why this plan, in a few lines. Every amount is shown with the sum behind it. */
function Reasons({ w }: { w: Work }) {
  const p = useP(), l = w.before, way = w.ways[w.pick], unit = unitOf(p, w.part), name = nameOf(p, w.part).toLowerCase(); if (!l || l.stop < 0) return null;
  const rate = (s: string) => p.sources.find((x) => x.part === w.part && x.supplier === s)?.rate ?? 0, usual = p.sources.find((s) => s.part === w.part && s.main), own = l.coming.filter((c) => c.po === w.po), late = own.filter((c) => c.usable > l.days[l.stop]), sum = (x: { qty: number }[]) => x.reduce((a, c) => a + c.qty, 0);
  const buys = way.chosen.filter((c) => c.kind === 'other_source'), rest = way.chosen.filter((c) => c.kind !== 'other_source' && c.cost > 0), not = w.options.filter((o) => o.kind === 'other_source' && !way.chosen.some((c) => c.supplier === o.supplier) && (o.no || o.why)), first = buys[0];
  const row = (head: string, text: React.ReactNode) => <div><dt>{head}</dt><dd>{text}</dd></div>;
  return <dl className="lx-why">
    {row('The problem', <>{late.length > 0 && <>{late[0].from} sends {num(sum(late))} of {num(sum(own))} {unit} late. </>}{lineOf(p, w)?.name} runs out of {name} on {dayName(l.days[l.stop])}, {d1(l.days[l.stop])}.</>)}
    {l.pieces.length > 0 && row('Sales at risk', <>{l.pieces.map((x) => { const q = p.products.find((y) => y.code === x.product)!; return `${num(x.qty)} ${q.name} for ${q.customer} cannot be made in time. ${num(x.qty)} × ₹${num(q.price)} = ${inr(x.qty * q.price)}`; }).join('. ')}.</>)}
    {way.cost > 0 ? row(`Why ${inr(way.cost)} extra`, <>{buys.map((c) => { const more = Math.round((rate(c.supplier) - (usual?.rate ?? 0)) * 100) / 100; return <span key={c.id}>{c.supplier} takes ₹{rate(c.supplier)} for 1 {unit}. {usual?.supplier}, the usual supplier, takes ₹{usual?.rate}. {more > 0 ? <>That is ₹{more} more, and ₹{more} × {num(c.qty)} {unit} = <b>{inr(c.cost)}</b>. </> : null}</span>; })}{rest.map((c) => <span key={c.id}>{c.title}: <b>{inr(c.cost)}</b>. </span>)}</>) : row('Why no extra cost', 'Nothing is bought at a higher price, and the line is not changed more often than now.')}
    {way.buy > 0 && row('The full bill', <>{buys.map((c) => `${num(c.qty)} ${unit} × ₹${rate(c.supplier)}`).join(' + ')} = <b>{inr(way.buy)}</b>, before tax.{way.cost > 0 && !rest.length ? ` The ${inr(way.cost)} are already in it.` : ''}</>)}
    {first && l.days[first.from] && row('When it comes', <>It can be used from {dayName(l.days[first.from])}, {d1(l.days[first.from])}{first.from === l.stop ? ', the same day it runs out' : ''}. The day for the quality test is counted.</>)}
    {first && not.length > 0 && row('Why nobody else', <>{not.map((o) => <span key={o.id} className="who"><b>{o.supplier}:</b> {(o.no || o.why || '').replace(/\.$/, '')}.</span>)}</>)}
  </dl>;
}

/* ---------- the production plan was changed, nothing was bought ---------- */
function Moved({ w }: { w: Work }) {
  const p = useP(), way = w.ways[w.pick], step = way?.chosen.find((c) => c.kind === 'later' || c.kind === 'swap');
  return <><p className="px-big">{way && laterText(way) ? <>Makes <b>{laterText(way)}</b>.</> : step?.title} Nothing has to be bought.</p><p className="px-sub">{step?.detail.split('. ')[0]}. {lineOf(p, w)?.name} keeps running.</p>{way && <LateGoods way={way} asked />}{way && w.before && <Days l={w.before} balance={way.balance} plant={w.plant} plan={way.chosen} small />}</>;
}

/* ---------- the goods ---------- */
function Goods({ w }: { w: Work }) {
  const p = useP(), list = w.steps.filter((s, i) => actOf(s, w.steps.slice(0, i)) === 'goods' && /\(/.test(s.text));
  return <><Chain w={w} good />
    <ul className="lx-t">{list.map((s) => <li key={s.text}><small>{wd(s.day)}, {d1(s.day)}</small><i><Icon name={/^Quality/.test(s.text) ? 'check' : / left /.test(s.text) ? 'truck' : 'box'} size={16} /></i><span>{s.text.replace(/\.$/, '')}</span></li>)}{w.status !== 'done' && <li className="nx"><small /><i><i className="sp1" /></i><span>{p.outside.next?.id === 'day' ? 'Waits for the next day' : 'Waits for the supplier'}</span></li>}</ul></>;
}
