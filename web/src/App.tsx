import { useCallback, useEffect, useRef, useState } from 'react';
import type { Job, Person } from '../../shared/types.ts';
import { AppContext, JOB_KEYS, href, inr, needs, post, title, useAppState } from './api.ts';
import { Icon } from './ui.tsx';
import { Case } from './Case.tsx';
import { All, Live, Needs, Today } from './pages/work.tsx';
import { AgentPicker, EnginePicker } from './Top.tsx';
import { Talk } from './Talk.tsx';
import { Ims } from './pages/ims.tsx';
import { Documents } from './pages/documents.tsx';
import { Audit, Connections, Control, People, Results } from './pages/setup.tsx';
import { Purchase, PurchaseNav, usePurchase } from './purchase/Purchase.tsx';
import { Sales, SalesNav, useSales } from './sales/Sales.tsx';
import logo from './logo.svg?raw';

const useHash = () => {
  const [h, set] = useState(location.hash);
  useEffect(() => { const f = () => set(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const [page = '', ...rest] = h.replace(/^#\/?/, '').split('/');
  const one = page === 'case' ? rest.slice(0, 1) : rest;
  return { page: page || 'today', arg: decodeURIComponent(one.join('/')), line: page === 'case' && rest[1] ? Number(rest[1]) : undefined };
};

const TITLES: Record<string, string> = { today: 'Overview', live: 'Live agent', needs: 'Approval required', all: 'All work', documents: 'Documents', ims: 'GST IMS', control: 'AI control', connections: 'Connections', people: 'People', audit: 'Audit log', results: 'Results', case: 'Case' };

export function App() {
  const { state, lost } = useAppState();
  const { page, arg, line } = useHash();
  const employee = page === 'p', { state: buying, error: noData } = usePurchase();
  const seller = page === 's', { state: selling, error: noSales } = useSales(), [sellId, setSellId] = useState('neha');
  const [meId, setMeId] = useState(localStorage.getItem('nuxis.user') ?? 'rohan');
  const [plant, setPlant] = useState(localStorage.getItem('nuxis.plant') ?? '');
  const [job, pickJob] = useState<Job>(() => { const j = localStorage.getItem('nuxis.job') as Job; return JOB_KEYS.includes(j) ? j : 'bills'; });
  const [talk, setTalk] = useState(false);
  const [toast, setToast] = useState('');
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState('');
  const timer = useRef(0);
  const say = useCallback((t: string) => { setToast(t); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(''), 3600); }, []);
  const run = useCallback(async (fn: () => Promise<unknown>, done?: string) => { try { await fn(); if (done) say(done); return true; } catch (e) { say((e as Error).message); return false; } }, [say]);
  useEffect(() => { document.title = `${page === 'p' ? 'AI Purchase Executive' : page === 's' ? 'AI Sales Executive' : TITLES[page] ?? 'NuxisAI'} · NuxisAI`; setMenu(false); document.getElementById('main')?.scrollTo(0, 0); }, [page, arg]);
  useEffect(() => { if (!menu) return; const f = (e: Event) => { if (!(e.target as Element).closest('.mn,#ub')) setMenu(false); }; addEventListener('click', f); return () => removeEventListener('click', f); }, [menu]);

  const setJob = useCallback((j: Job) => { pickJob(j); localStorage.setItem('nuxis.job', j); }, []);
  // Opening an item of another agent, from the search for example, brings that agent up.
  const opened = page === 'case' ? state?.items.find((i) => i.id === arg)?.job : page === 'ims' ? 'bills' : undefined;
  useEffect(() => { if (opened) setJob(opened); }, [opened, setJob]);

  // The purchase head decides for the AI Purchase Executive, so the screen opens as that person.
  const known = !!state;
  // Going back to the agents brings back the person who was chosen there.
  useEffect(() => {
    if (!known) return;
    const as = (id: string) => { setMeId(id); localStorage.setItem('nuxis.user', id); }, before = localStorage.getItem('nuxis.before');
    if (employee && !['arun', 'meera'].includes(meId)) { localStorage.setItem('nuxis.before', meId); as('arun'); }
    if (!employee && !seller && before) { localStorage.removeItem('nuxis.before'); as(before); }
  }, [employee, seller, known]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state) return <div style={{ gridColumn: '1/-1', padding: 40 }}>{lost ? <><h1>The demo server is not running.</h1><p className="so" style={{ marginTop: 6 }}>Start it again with start.command, then this page comes back by itself.</p></> : null}</div>;

  // The sales team has its own people.
  const people: Person[] = seller ? (selling?.people ?? []).map((p) => ({ id: p.id, name: p.name, role: p.role, decides: [], limit: 0 })) : state.people;
  const me = people.find((p) => p.id === (seller ? sellId : meId)) ?? people[0] ?? state.people[0];
  const leaveCase = () => { if (page === 'case' || page === 'ims') location.hash = '#/today'; };
  const setMe = (id: string) => {
    if (seller) { setSellId(id); setMenu(false); return; }
    setMeId(id); localStorage.setItem('nuxis.user', id); setMenu(false);
    // Each person starts with the agent they decide for.
    const decides = state.people.find((p) => p.id === id)?.decides ?? [];
    if (!employee && decides.length && !decides.includes(job)) { setJob(decides[0]); leaveCase(); }
  };
  const items = state.items.filter((i) => i.job === job && (!plant || !i.plant || String(i.plant) === plant));
  const setPlantTo = (p: string) => { setPlant(p); localStorage.setItem('nuxis.plant', p); };
  const mine = items.filter((i) => needs(i) && i.approver === me.id).length;
  const working = state.items.some((i) => i.job === job && i.status === 'working') && !state.paused && state.running[job];
  const hits = q.trim().length < 2 ? [] : state.items.filter((i) => `${i.ref} ${i.party} ${i.headline} ${i.amount} ${inr(i.amount)}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 7);

  const link = (key: string, name: string, icon: string, count?: number) => <a key={key} href={`#/${key}`} aria-current={page === key ? 'page' : undefined}><Icon name={icon} />{name}{count ? <b>{count}</b> : null}</a>;
  const split = ['case', 'live', 'documents'].includes(page) || (employee && /^(live|agent|audit)(\/|$)/.test(arg)) || (seller && /^(live|case)(\/|$)/.test(arg));
  const firm = seller && selling ? selling.company : employee && buying ? buying.company : state.company;
  return (
    <AppContext value={{ state, me, setMe, plant, job, setJob, items, say, run }}>
      <header className="top">
        <a className="logo" href="#/today" aria-label="NuxisAI, overview" dangerouslySetInnerHTML={{ __html: logo }} />
        <span className="co" title={firm.note}>{firm.name} <small>sample data</small></span>
        <AgentPicker employee={employee} selling={seller} toSell={selling?.cases.filter((c) => c.approver).length} forYou={buying?.work.filter((w) => w.status === 'needs_you').length} pick={(j) => { if (j === 'employee') { location.hash = '#/p'; return; } if (j === 'sales') { location.hash = '#/s'; return; } setJob(j); if (employee || seller) location.hash = '#/today'; else leaveCase(); }} />
        {employee || seller ? <div className="gs" /> : <div className="gs"><Icon name="search" /><input type="search" placeholder="Find a bill, supplier, order or amount" aria-label="Find a bill, supplier, order or amount" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) { location.hash = href(hits[0].id); setQ(''); } if (e.key === 'Escape') setQ(''); }} />
          {q.trim().length > 1 && <div id="gsr"><ul>{hits.map((i) => <li key={i.id}><button onClick={() => { location.hash = href(i.id); setQ(''); }}><b style={{ fontWeight: 500 }}>{title(i)}</b><small>{i.kind === 'statement' ? '' : i.party}</small><span className="so">{i.amount ? inr(i.amount) : ''}</span></button></li>)}{!hits.length && <li style={{ padding: '9px 10px' }} className="so">Nothing found.</li>}</ul></div>}</div>}
        <button className="b tk" aria-pressed={talk} onClick={() => setTalk(!talk)}><Icon name="talk" />Ask AI</button>
        <EnginePicker />
        <button id="ub" aria-expanded={menu} onClick={() => setMenu(!menu)}><span>{me.name.split(' ').map((w) => w[0]).join('')}</span><b>{me.name}<small>{me.role}</small></b></button>
        {menu && <div className="mn"><p>View the workspace as</p>{people.map((p) => <button key={p.id} aria-current={p.id === me.id || undefined} onClick={() => setMe(p.id)}><b>{p.name}</b><small>{p.role}{p.limit === null ? ', no limit' : p.limit ? `, up to ${inr(p.limit)}` : ''}</small></button>)}
          <p style={{ borderTop: '1px solid var(--line2)', marginTop: 5 }}>Demo</p><button onClick={() => { setMenu(false); void run(() => post('reset'), 'Demo reset. Everything is back at the start.'); location.hash = seller ? '#/s' : employee ? '#/p' : '#/today'; }}><b>Reset the demo</b><small>All items go back to the start</small></button></div>}
      </header>
      <nav id="nav" aria-label="Main">
        {seller ? <SalesNav at={arg} state={selling} me={me.id} /> : employee ? <PurchaseNav at={arg} state={buying} me={me.id} /> : <><div>{link('today', 'Overview', 'today')}{link('live', 'Live agent', 'live')}{link('needs', 'Approval required', 'needs', mine)}{link('all', 'All work', 'all')}{job === 'bills' && link('ims', 'GST IMS', 'gst')}{link('documents', 'Documents', 'docs')}</div>
        <div><h2>Plants</h2>{[['', 'All plants'], ...Object.entries(state.company.plants).map(([k, p]) => [k, p.name])].map(([k, name]) => <button key={k} aria-pressed={plant === k} onClick={() => setPlantTo(k)}><Icon name="plant" />{name}</button>)}</div>
        <div><h2>Set up</h2>{link('control', 'AI control', 'control')}{link('connections', 'Connections', 'link')}{link('people', 'People', 'people')}{link('audit', 'Audit log', 'audit')}{link('results', 'Results', 'results')}</div></>}
        {seller ? <p className="ag"><i className={selling?.busy ? '' : 'off'} />{lost ? 'Server stopped' : selling?.busy ? 'Agent is reading' : 'Agent is resting'}</p> : employee ? <p className="ag"><i className={buying?.on && buying.busy ? '' : 'off'} />{lost ? 'Server stopped' : !buying?.on ? 'Team is paused' : buying.busy ? `${((n) => `${n} agent${n === 1 ? '' : 's'}`)(buying.team.filter((t) => t.state === 'works').length)} at work` : 'Team is resting'}</p> : <p className="ag"><i className={working ? '' : 'off'} />{lost ? 'Server stopped' : state.paused || (!working && items.some((i) => i.status === 'working')) ? 'Agent is paused' : working ? 'Agent is working' : 'Agent is resting'}</p>}
      </nav>
      <main id="main" className={split ? 'split' : ''}>
        {seller ? <Sales path={arg} state={selling} error={noSales} /> : employee ? <Purchase path={arg} state={buying} error={noData} asking={talk} /> : page === 'case' ? <Case id={arg} line={line} /> : page === 'live' ? <Live key={job} /> : page === 'documents' ? <Documents path={arg} /> : page === 'ims' ? <Ims /> : page === 'needs' ? <Needs /> : page === 'all' ? <All key={job} /> : page === 'control' ? <Control /> : page === 'connections' ? <Connections /> : page === 'people' ? <People /> : page === 'audit' ? <Audit /> : page === 'results' ? <Results /> : <Today key={job} />}
      </main>
      <Talk open={talk} close={() => setTalk(false)} item={page === 'case' ? arg : undefined} buying={employee ? buying : undefined} selling={seller} work={seller ? /^case\/([^/]+)/.exec(arg)?.[1] : employee ? /^case\/([^/]+)/.exec(arg)?.[1] : undefined} />
      <div id="toast" role="status" className={toast ? 'on' : ''}>{toast}</div>
    </AppContext>
  );
}
