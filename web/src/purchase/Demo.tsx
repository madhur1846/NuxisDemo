// The demo control. It stands apart from the product: a person lets in what would come from outside by itself in real work.
import { useState } from 'react';
import type { Hit } from '../../../shared/purchase.ts';
import { post, useApp } from '../api.ts';
import { Box, Icon } from '../ui.tsx';
import { useP } from './kit.tsx';
import { member } from './Team.tsx';
import { Happen } from './Purchase.tsx';

export function DemoBar() {
  const p = useP(), { me, state, setMe, run } = useApp(), [busy, setBusy] = useState(false), [more, setMore] = useState(false), [own, setOwn] = useState(false), [hit, setHit] = useState<Hit | null>(null), { next, other } = p.outside;
  const go = async (id: string) => { setBusy(true); setMore(false); await run(async () => { setHit(await post<Hit>('p/outside', { id, user: me.id, hold: true })); }); setBusy(false); };
  const yes = p.work.find((w) => w.status === 'needs_you' && w.ways.length), who = yes && state.people.find((x) => x.id === yes.approver);
  return <aside className="px-demo" aria-label="Demo control">
    <b>Demo control<small>Not part of the product</small></b>
    <p>{p.busy ? <><i className="sp1" /><span>{p.on ? 'The agents are working. Nothing to do here.' : 'The agents are paused.'}</span></> : next ? <><span className="so">Next from outside</span><strong>{next.label}</strong><span className="so">{next.detail}</span></> : who ? <span>{who.id === me.id ? 'Now it is your turn: decide on the case.' : `Now ${who.name} decides. You are looking as ${me.name}.`}</span> : <span>The plan ends here. Reset the demo in the menu at the top right.</span>}</p>
    <div>
      {p.busy ? <button className="b" onClick={() => run(() => post('p/run', { on: !p.on, user: me.id }))}>{p.on ? 'Pause' : 'Go on'}</button> : who && who.id !== me.id ? <button className="b p" onClick={() => setMe(who.id)}>Look as {who.name.split(' ')[0]}</button> : next && <button className="b p" disabled={busy} onClick={() => go(next.id)}>Run simulation</button>}
      {!p.busy && <button className="b" aria-expanded={more} onClick={() => setMore(!more)}>Something else</button>}
      {more && <div className="px-demo-m"><ul>{other.map((o) => <li key={o.id}><button onClick={() => go(o.id)}><b>{o.label}</b><small>{o.detail}</small></button></li>)}<li><button onClick={() => { setMore(false); setOwn(true); }}><b>Your own problem</b><small>Late order, wrong stock count, or more demand</small></button></li></ul></div>}
    </div>
    {own && <Happen close={() => setOwn(false)} done={(h) => { setOwn(false); setHit(h); }} />}
    {hit && <Came hit={hit} close={() => { setHit(null); location.hash = '#/p'; if (hit.held) void run(() => post('p/run', { on: true, user: me.id })); }} />}
  </aside>;
}

/** What the simulation has done: the problem, the email, and the agent that starts because of it. The agents wait until this is closed. */
function Came({ hit, close }: { hit: Hit; close: () => void }) {
  const m = member(hit.agent);
  return <Box close={close}><div className="px-came">
    <span className={`s ${hit.bad ? 'needs' : 'fin'}`}>{hit.bad ? 'New problem' : 'No problem'}</span>
    <h1>{hit.title}</h1><p>{hit.text}</p>
    {hit.mail && <div className="px-mail"><span className="so">Email from {hit.mail.from}</span><p className="tx">{hit.mail.text}</p></div>}
    {m && <div className="px-start"><i><Icon name={m.icon} size={17} /></i><p><b>{m.role} {hit.held ? 'starts now' : 'has done this'}</b><span>{hit.job}</span></p></div>}
    <div className="ac"><button className="b p" onClick={close}>Show it in the work list</button></div>
  </div></Box>;
}
