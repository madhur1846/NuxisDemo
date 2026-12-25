// The demo control. It stands apart from the product: a person lets in what would come from outside by itself in real work.
import { useEffect, useState } from 'react';
import type { Hit } from '../../../shared/purchase.ts';
import { post, useApp } from '../api.ts';
import { Icon } from '../ui.tsx';
import { useP } from './kit.tsx';
import { Happen } from './Purchase.tsx';

export function DemoBar() {
  const p = useP(), { me, state, setMe, run } = useApp(), [busy, setBusy] = useState(false), [more, setMore] = useState(false), [own, setOwn] = useState(false), [hit, setHit] = useState<Hit | null>(null), { next, other } = p.outside;
  const came = (h: Hit) => { setHit(h); location.hash = '#/p'; }, wait = p.busy && !!p.hit?.held;
  const go = async (id: string) => { setBusy(true); setMore(false); await run(async () => { came(await post<Hit>('p/outside', { id, user: me.id, hold: true })); }); setBusy(false); };
  const yes = p.work.find((w) => w.status === 'needs_you' && w.ways.length), who = yes && state.people.find((x) => x.id === yes.approver);
  return <><aside className="px-demo" aria-label="Demo control">
    <b>Demo control<small>Not part of the product</small></b>
    <p>{wait ? <span>The agents have not started. Start them on the Live agent page.</span> : p.busy ? <><i className="sp1" /><span>{p.on ? 'The agents are working. Nothing to do here.' : 'The agents are paused.'}</span></> : next ? <><span className="so">Next from outside</span><strong>{next.label}</strong><span className="so">{next.detail}</span></> : who ? <span>{who.id === me.id ? 'Now it is your turn: decide on the case.' : `Now ${who.name} decides. You are looking as ${me.name}.`}</span> : <span>The plan ends here. Reset the demo in the menu at the top right.</span>}</p>
    <div>
      {wait ? <a className="b p" href="#/p/live">Open Live agent</a> : p.busy ? <button className="b" onClick={() => run(() => post('p/run', { on: !p.on, user: me.id }))}>{p.on ? 'Pause' : 'Go on'}</button> : who && who.id !== me.id ? <button className="b p" onClick={() => setMe(who.id)}>Look as {who.name.split(' ')[0]}</button> : next && <button className="b p" disabled={busy} onClick={() => go(next.id)}>Run simulation</button>}
      {!p.busy && <button className="b" aria-expanded={more} onClick={() => setMore(!more)}>Something else</button>}
      {more && <div className="px-demo-m"><ul>{other.map((o) => <li key={o.id}><button onClick={() => go(o.id)}><b>{o.label}</b><small>{o.detail}</small></button></li>)}<li><button onClick={() => { setMore(false); setOwn(true); }}><b>Your own problem</b><small>Late order, wrong stock count, or more demand</small></button></li></ul></div>}
    </div>
    {own && <Happen close={() => setOwn(false)} done={(h) => { setOwn(false); came(h); }} />}
  </aside>{hit && <Toast hit={hit} close={() => setHit(null)} />}</>;
}

/** Says in short what the simulation has done. It goes away by itself. */
function Toast({ hit, close }: { hit: Hit; close: () => void }) {
  useEffect(() => { const t = setTimeout(close, 8000); return () => clearTimeout(t); }, [hit]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className={`px-toast${hit.bad ? ' bad' : ''}`} role="status"><i>{hit.bad ? '!' : <Icon name="check" size={16} />}</i><p><b>{hit.title}</b><span>{hit.text}</span></p><button aria-label="Close" title="Close" onClick={close}><Icon name="close" size={16} /></button></div>;
}
