// One enquiry from the first email to the follow-up, told as one flow. Left: what happens now. Right: all parts of the job.
import { useEffect, useRef, useState } from 'react';
import { FIELDS, SACTS, STEAM, missing, reached, readTell, showField, type Fields, type SAct, type SCase } from '../../../shared/sales.ts';
import { inr, post, useApp } from '../api.ts';
import { Icon } from '../ui.tsx';
import { CallButton, HOW, d1, dayName } from '../purchase/kit.tsx';
import type { Msg } from '../../../shared/purchase.ts';
import { Sim, Turn, inr2, sumsOf, useS } from './kit.tsx';

const WHO: Record<SAct, string> = { mail: 'Enquiry agent', miss: 'Enquiry agent', ask: 'You', reply: 'Enquiry agent', match: 'Quotation agent', engineer: 'Engineer', quote: 'Quotation agent', follow: 'Follow-up agent' };
const JOB: Record<SAct, string> = { mail: 'Read the enquiry', miss: 'Find what is missing', ask: 'Ask the customer', reply: 'Read the answer', match: 'Find the right castor', engineer: 'Ask the engineer', quote: 'Make the quotation', follow: 'Follow it up' };
/** How long a part stays before the next one opens. The parts with a decision have their own end. */
const STAY: Partial<Record<SAct, number>> = { mail: 6500, miss: 5500, ask: 500, reply: 6000, match: 8500, engineer: 500, quote: 500 };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const place = new Map<string, { at: SAct; on: boolean; run: number }>();

export function Flow({ c, live }: { c: SCase; live: boolean }) {
  const s = useS(), { run, me } = useApp(), [, draw] = useState(0), [look, setLook] = useState<SAct | null>(null), acts = reached(c), left = useRef<HTMLDivElement>(null);
  let p = place.get(c.id); if (!p || p.run !== s.run) { p = { at: c.phase === 'new' ? 'mail' : acts.at(-1)!, on: false, run: s.run }; place.set(c.id, p); }
  if (!acts.includes(p.at)) p.at = acts.at(-1)!;
  const go = (x: Partial<{ at: SAct; on: boolean }>) => { Object.assign(p!, x); setLook(null); draw((n) => n + 1); };
  const i = acts.indexOf(p.at), next = acts[i + 1], shown = look ?? p.at, on = p.on, reading = s.busy === c.id;
  const open = (p.at === 'ask' && c.phase === 'ask') || (p.at === 'reply' && c.phase === 'wait') || (p.at === 'engineer' && c.phase === 'engineer') || (p.at === 'quote' && c.phase === 'quote') || (p.at === 'follow');
  useEffect(() => { if (!on || !next || open || reading) return; const t = setTimeout(() => go({ at: next }), STAY[p!.at] ?? 3000); return () => clearTimeout(t); }); // each new state sets the clock again only when the part changes
  useEffect(() => { left.current?.scrollTo({ top: 0 }); }, [shown]);
  // While the flow runs, the demo plays the customer and the yes of the sales team. Only the quotation waits for a real click.
  const auto = on && !look && !reading, job = auto ? autoJob(c, p.at, s) : null;
  useEffect(() => { if (!job) return; const t = setTimeout(() => { void act(job.url, job.body, p!.at); }, job.wait); return () => clearTimeout(t); }, [job?.url, job?.wait, c.phase, c.steps.length, p.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (url: string, body: object, at: SAct, done?: string) => { if (await run(() => post(`s/${url}`, { id: c.id, user: me.id, ...body }), done)) { go({ at, on: true }); return true; } return false; };
  const found = told(c, s), list = SACTS.filter((a) => (a === 'engineer' ? acts.includes(a) : ['ask', 'reply'].includes(a) ? !(c.first && !missing(c.first).length && !c.asked) : a === 'quote' || a === 'follow' ? !(c.engineer && !c.engineer.code) : true));
  const fresh = c.phase === 'new', you = open && !!c.approver, role = shown === 'ask' ? 'Enquiry agent' : shown === 'engineer' ? 'Quotation agent' : WHO[shown], icon = STEAM.find((m) => m.role === role)?.icon ?? 'mail';
  return <div className={`lx sx${on ? ' on' : ''}`}>
    <header><h1>{live ? 'Live agent' : c.customer}</h1><Sim /><span className="so">{dayName(s.day)}, {d1(s.day)}</span><div className="ac">
      {fresh ? <button className="b p" disabled={reading} onClick={() => act('start', {}, 'mail')}>Start the agent</button> : on && next && !open ? <><button className="b" onClick={() => go({ on: false })}>Pause</button></> : next && !open ? <button className="b p" onClick={() => go({ on: true })}>Go on</button> : you ? <span className="so">Waits for a yes</span> : null}
      {live && !fresh && <button className="b" onClick={async () => { if (await run(() => post('s/reset'))) { place.clear(); setLook(null); } }}>Start again</button>}</div></header>
    <div className="lx-l" ref={left}>
      <div className="lx-who"><i><Icon name={icon} size={18} /></i><div><b>{role}</b><small>{fresh ? 'Has not started yet' : JOB[shown]}</small></div>{look && look !== p.at ? <button className="b" onClick={() => setLook(null)}>Back to now</button> : (reading || (on && next && !open)) && <i className="sp1" />}</div>
      <div className={`lx-s${on && !look ? '' : ' still'}`} key={`${shown}-${c.phase === 'new'}-${s.run}`}>
        {shown === 'mail' ? <Mail c={c} text={c.mail} f={fresh ? {} : readable(c)} subject={c.subject} big={fresh ? `${c.customer} has sent an enquiry.` : `The email says ${plural(Object.keys(readable(c)).length, 'thing')} clearly.`} />
          : shown === 'miss' ? <Miss c={c} /> : shown === 'ask' ? <Ask c={c} act={act} /> : shown === 'reply' ? <Reply key={c.reply} c={c} act={act} busy={reading} auto={auto && !!c.ready} /> : shown === 'match' ? <Match c={c} /> : shown === 'engineer' ? <Engineer c={c} act={act} back={() => setLook('reply')} /> : shown === 'quote' ? <QuotePage c={c} act={act} /> : <Follow c={c} act={act} auto={auto} typing={job?.url === 'hear'} />}
      </div>
    </div>
    <aside className="lx-r"><h2>AI Sales Executive</h2><p className="so">{c.customer}, {c.id}</p>
      <ol className="flow">{list.map((a, n) => { const at = acts.indexOf(a), seen = !fresh && at >= 0 && at <= i, now = seen && a === p!.at, wait = now && (open && !(a === 'follow' && (['won', 'closed', 'later', 'stock'].includes(c.phase) || (c.phase === 'heard' && c.heard?.kind === 'order')))), f = found[a];
        return <li key={a} className={`${!seen ? 'later' : wait || (now && on && next) ? 'cur' : f.bad ? 'bad' : 'ok'}${shown === a && seen ? ' sel' : ''}`}><i className="nd">{!seen ? n + 1 : wait ? (c.approver ? '?' : <Icon name="dot" />) : now && on && next ? <i className="sp1" /> : f.bad ? '!' : <Icon name="check" size={14} />}</i>
          <div className="bd"><button className="hdg" disabled={!seen} onClick={() => setLook(a)}><b>{JOB[a]}</b><span>{WHO[a]}</span></button>{seen && f.text && <p className="fnd">{f.text}</p>}</div></li>; })}
        {c.quote && !(c.engineer && !c.engineer.code) && afterOrder(c).map((x, n) => <li key={x.job} className={`${x.st === 'later' || fresh ? 'later' : x.st}${shown === 'follow' && x.st !== 'later' && !fresh ? ' sel' : ''}`}><i className="nd">{x.st === 'later' || fresh ? list.length + n + 1 : x.st === 'cur' ? '?' : x.st === 'bad' ? '!' : <Icon name="check" size={14} />}</i>
          <div className="bd"><button className="hdg" disabled={x.st === 'later' || fresh} onClick={() => setLook('follow')}><b>{x.job}</b><span>Follow-up agent</span></button>{x.st !== 'later' && !fresh && x.text && <p className="fnd">{x.text}</p>}</div></li>)}</ol>
    </aside>
  </div>;
}
/** What the first email said. After the answer, the first reading stays as it was. */
const readable = (c: SCase) => c.first ?? {};
type Act_ = (url: string, body: object, at: SAct, done?: string) => Promise<boolean>;

function told(c: SCase, s: ReturnType<typeof useS>): Record<SAct, { text: string; bad?: boolean }> {
  const gone = c.first ? missing(c.first).length : 0, r = c.plan.find((x) => !x.sent);
  return { mail: { text: c.first ? `${plural(FIELDS.length - gone, 'detail')} found` : '' }, miss: { text: gone ? `${plural(gone, 'detail')} missing` : 'Nothing is missing', bad: gone > 0 }, ask: { text: c.phase === 'ask' ? 'Read the questions and approve them' : 'Sent' }, reply: { text: c.phase === 'wait' ? 'Waits for the customer' : 'Now everything is there' },
    match: { text: c.risks.length ? `${c.need} kg on one castor. No quotation yet` : c.quote ? `${c.quote.code} fits, ${c.need} kg on one castor` : '', bad: c.risks.length > 0 }, engineer: { text: c.engineer ? (c.engineer.code ? `${c.engineer.by} allowed ${c.engineer.code}` : 'We cannot supply it') : 'Anil Sharma has to look at it', bad: !!c.engineer && !c.engineer.code },
    quote: { text: c.quote ? `${inr(sumsOf(s, c).t.total)}${c.approved && c.sentOn ? `, approved by ${c.approved}` : ''}` : '' }, follow: { text: c.phase === 'won' ? 'Order won' : c.phase === 'later' ? `Asks again on ${d1(c.remind)}` : c.phase === 'closed' ? 'Closed' : c.heard && c.phase === 'heard' ? c.heard.means : c.phase === 'stock' ? 'Order received' : r ? `Next reminder on ${d1(r.day)}` : 'Call the customer' } };
}

/** The part after an order, as three steps of its own: check the order, check the stock, tell production. */
function afterOrder(c: SCase): { job: string; st: 'later' | 'cur' | 'ok' | 'bad'; text: string }[] {
  const has = (t: string) => c.steps.some((x) => x.text.startsWith(t)), ordered = has('Read the answer: they order') || has('Read the answer: the order matches'), accepted = has('Accepted the order'), checked = has('Checked the stock'), k = c.stock, h = c.heard;
  const bad = h?.kind === 'order' ? h.rows.filter((r) => !r.ok).map((r) => r.what[0].toLowerCase() + r.what.slice(1)) : [];
  const order = !ordered ? { st: 'later' as const, text: '' } : accepted ? { st: 'ok' as const, text: 'Matches the quotation. Accepted' } : c.phase === 'heard' && h?.kind === 'order' ? { st: bad.length ? 'bad' as const : 'cur' as const, text: bad.length ? `Different: ${bad.join(', ')}` : 'Matches the quotation. Waits for a yes' } : { st: 'bad' as const, text: 'Different. Sent back to the customer' };
  const stock = !checked ? { st: 'later' as const, text: '' } : k ? { st: 'bad' as const, text: `${k.have} of ${c.quote!.qty} in the store, ${k.short} short` } : { st: 'ok' as const, text: 'All are in the store' };
  const tell = !checked ? { st: 'later' as const, text: '' } : !k ? { st: 'ok' as const, text: 'Nothing is short' } : c.phase === 'stock' ? { st: 'cur' as const, text: `Message to ${k.to.split(',')[0]} waits for your yes` } : { st: 'ok' as const, text: `Sent to ${k.to}` };
  const late = has('Read the answer: the delivery is too late'), price = has('Read the answer: the price is too high');
  const talk = !late && !price ? { st: 'later' as const, text: '' } : c.phase === 'heard' && (h?.kind === 'late' || h?.kind === 'price') ? { st: 'cur' as const, text: h.kind === 'late' ? 'Offers two deliveries. Waits for a yes' : 'Asks their target price. The manager decides' } : { st: 'ok' as const, text: `${late ? 'Two deliveries offered' : 'Target price asked'}. Price kept at the quotation` };
  const rec = has('Updated the records') ? { st: 'ok' as const, text: `Sales order SO-${c.quote!.no.slice(2)}, stock and quotation updated` } : { st: 'later' as const, text: '' };
  return [{ job: 'Negotiate', ...talk }, { job: 'Check the PO against the quotation and contract', ...order }, { job: 'Check the stock', ...stock }, { job: 'Tell production what is short', ...tell }, { job: 'Update the records', ...rec }];
}

/** Above every yes: what happened, what this yes does, and what happens without it. */
function Why({ what, yes, no }: { what: React.ReactNode; yes: React.ReactNode; no: React.ReactNode }) {
  return <dl className="sx-why"><div><dt>What happened</dt><dd>{what}</dd></div><div><dt>If you approve</dt><dd>{yes}</dd></div><div><dt>If not</dt><dd>{no}</dd></div></dl>;
}
const fieldName = (k: string) => FIELDS.find(([x]) => x === k)?.[1] ?? k;

/* ---------- the emails ---------- */
/** An email with a mark on every place the agent took something from. */
function Mail({ c, text, f, subject, big, back }: { c: SCase; text: string; f: Fields; subject: string; big: string; back?: boolean }) {
  const at = FIELDS.flatMap(([k, name]) => { const x = f[k], n = x ? text.indexOf(x.said) : -1; return n < 0 ? [] : [{ n, end: n + x!.said.length, name: `${name}: ${showField(k, x!.v)}` }]; }).sort((a, b) => a.n - b.n || b.end - a.end), out: React.ReactNode[] = []; let from = 0;
  for (const m of at) { if (m.n < from) continue; out.push(text.slice(from, m.n), <mark key={m.n} title={m.name} style={{ '--d': `${0.6 + out.length * 0.3}s` } as React.CSSProperties}>{text.slice(m.n, m.end)}</mark>); from = m.end; }
  out.push(text.slice(from));
  return <><p className="px-big">{big}</p><article className="lx-mail"><header><i>{(c.person || c.customer).split(' ').map((w) => w[0]).slice(0, 2).join('')}</i><div><b>{subject}</b><small>{[c.person, c.customer, back ? 'answer' : `today, ${c.at}`].filter(Boolean).join(', ')}</small></div></header><div className="tx">{out}</div></article></>;
}
function Miss({ c }: { c: SCase }) {
  const f = c.first!, gone = missing(f);
  return <><p className="px-big">{gone.length ? <>{plural(gone.length, 'detail')} {gone.length === 1 ? 'is' : 'are'} missing. <b>A price now would be a guess.</b></> : 'Everything a quotation needs is there.'}</p>
    <ul className="sx-f">{FIELDS.map(([k, name], i) => <li key={k} className={f[k] ? 'ok' : 'no'} style={{ '--d': `${0.2 + i * 0.12}s` } as React.CSSProperties}><i><Icon name={f[k] ? 'check' : 'close'} size={14} /></i><span>{name}</span><b>{f[k] ? showField(k, f[k]!.v) : 'Missing'}</b></li>)}</ul></>;
}
function Ask({ c, act }: { c: SCase; act: Act_ }) {
  const [text, set] = useState(c.asked || c.draft), open = c.phase === 'ask';
  return <><p className="px-big">{open ? 'The agent wants to ask this. Shall it go out?' : `Sent to ${c.customer}.`}</p>
    {open && c.first && <Why what={<>{c.person || c.customer} ({c.customer}) asked for a quotation. {missing(c.first).length} details a safe quotation needs are missing: {missing(c.first).map(fieldName).join(', ')}.</>} yes={<>All questions go to {c.person || c.customer} in one email. When the answer comes, the agent reads it and goes on.</>} no={<>Nothing goes out. You can change the text first. Without the details there is no quotation, because a price now would be a guess.</>} />}
    <textarea className="sx-t" rows={18} aria-label="Email to the customer" readOnly={!open} value={open ? text : c.asked} onChange={(e) => set(e.target.value)} />
    {open && <Turn c={c}><button className="b p" onClick={() => act('ask-customer', { text }, 'ask', 'Approved. The questions are sent.')}>Approve and send</button><span className="so">You can change the text before.</span></Turn>}</>;
}
const HAND = /The trolleys are pushed by hand on a smooth concrete floor at normal room temperature\./;
const IFS: [string, string][] = [['Normal use', 'The trolleys are pushed by hand on a smooth concrete floor at normal room temperature.'], ['A vehicle pulls it', 'The trolleys are pulled by an electric tug on a smooth concrete floor at normal room temperature.'], ['It is 120 °C there', 'The trolleys are pushed by hand on a smooth concrete floor at 120 °C.'], ['They forget the weight', '']];
function Reply({ c, act, busy, auto }: { c: SCase; act: Act_; busy: boolean; auto: boolean }) {
  const open = c.phase === 'wait', can = open || c.phase === 'engineer' || c.phase === 'quote', [edit, setEdit] = useState(open), [text, set] = useState(c.reply || c.ready), base = HAND.test(c.ready);
  if (open && (auto || busy) && !c.reply) return <><p className="px-big">{busy ? 'The answer has come. The agent reads it.' : 'The questions are with the customer.'}</p><article className="lx-mail"><header><i>{(c.person || c.customer).split(' ').map((w) => w[0]).slice(0, 2).join('')}</i><div><b>Re: {c.subject}</b><small>{[c.person, c.customer].filter(Boolean).join(', ')}</small></div></header><div className="tx"><div className="px-m them dots"><i /><i /><i /></div><p className="so">{busy ? 'Reading the answer' : 'The customer is writing an answer'}</p></div></article><p className="so px-note">The customer is simulated. No email leaves this computer.</p></>;
  if (!edit && !open) return <><Mail c={c} text={c.reply} f={c.fields ?? {}} back subject={`Re: ${c.subject}`} big="The customer has answered. Now nothing is missing." />{can && <p className="sx-more"><button className="b" onClick={() => setEdit(true)}>Change the answer</button><span className="so">Try another answer and see what the agent does.</span></p>}</>;
  return <><p className="px-big">The questions are with the customer.</p><div className="sx-demo"><h2>Demo: you are the customer</h2><p className="so">Change the answer if you like, then send it.</p>
    {base && <div className="sx-chips">{IFS.map(([name, line]) => { const t = line ? c.ready.replace(HAND, line) : c.ready.replace('Empty trolley weight is 60 kg. ', ''); return <button key={name} className="b" aria-pressed={text === t} onClick={() => set(t)}>{name}</button>; })}</div>}
    <textarea className="sx-t" rows={12} aria-label="Answer of the customer" value={text} onChange={(e) => set(e.target.value)} placeholder="Write the answer of the customer here" /><div className="ac"><button className="b p" disabled={busy || text.trim().length < 2} onClick={async () => { if (await act('reply', { text }, 'reply')) setEdit(false); }}>{busy ? 'The agent reads it' : 'Send the answer'}</button>{!open && <button className="b" onClick={() => setEdit(false)}>Cancel</button>}</div></div></>;
}

/* ---------- the castor ---------- */
function Match({ c }: { c: SCase }) {
  const s = useS(), f = c.fields!, [all, setAll] = useState(false), rows = c.fits.map((x) => ({ ...x, k: s.skus.find((y) => y.code === x.code)! })).sort((a, b) => Number(b.ok) - Number(a.ok) || a.why.split(',').length - b.why.split(',').length), use = c.risks.length ? '' : rows.find((r) => r.ok && r.code === c.quote?.code)?.code ?? rows[0].code;
  return <><p className="px-big">{c.risks.length ? 'The agent makes no quotation here.' : <><b>{use}</b> fits. {rows.filter((r) => !r.ok).length} other castors do not.</>}</p>
    <div className="sx-load"><span>{f.load!.v} kg<small>load</small></span><i>+</i><span>{f.tare!.v} kg<small>trolley</small></span><i>÷</i><span>{Math.max(1, Number(f.wheels!.v) - 1)}<small>castors</small></span><i>=</i><span className="r">{c.need} kg<small>on one castor</small></span></div>
    <p className="so">The trolley has {f.wheels!.v} castors. One is left out, because on an uneven floor one wheel may not touch the ground.</p>
    {c.risks.length > 0 && c.risks.map((r) => <p className="nt sx-risk" key={r}>{r}</p>)}
    <div className="card tw sx-gap"><table className="t sx-tab"><thead><tr><th>Castor</th><th>Wheel</th><th className="n">Carries</th><th className="n">Rate</th><th>Does it fit?</th></tr></thead><tbody>{(all ? rows : rows.slice(0, 5)).map((r) => <tr key={r.code} className={r.code === use ? 'use' : ''}><td><b>{r.code}</b></td><td>{r.k.dia} mm {r.k.mat}, {r.k.type}{r.k.brake === 'yes' ? ', brake' : ''}</td><td className="n">{r.k.load} kg</td><td className="n">{inr(r.k.rate)}</td><td>{r.code === use ? <span className="sx-yes"><Icon name="check" size={15} />Yes</span> : r.ok ? 'By the list, but not for this use' : <span className="so">No: {r.why}</span>}</td></tr>)}</tbody></table></div>
    {rows.length > 5 && <button className="b t" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${rows.length} castors`}</button>}</>;
}
function Engineer({ c, act, back }: { c: SCase; act: Act_; back: () => void }) {
  const s = useS(), can = s.skus.filter((x) => x.load >= c.need).sort((a, b) => Number(b.temp >= Number(c.fields?.temp?.v ?? 30)) - Number(a.temp >= Number(c.fields?.temp?.v ?? 30)) || a.rate - b.rate), [code, setCode] = useState(can[0]?.code ?? ''), [note, setNote] = useState(''), open = c.phase === 'engineer';
  const f = c.fields ?? {}, heat = Number(f.temp?.v ?? 30), asked = s.skus.filter((x) => x.mat === f.mat?.v && x.dia === Number(f.dia?.v)), pick = s.skus.find((x) => x.code === code);
  return <><p className="px-big">{open ? 'The agent does not guess. An engineer decides this.' : c.engineer?.code ? <>{c.engineer.by} allowed <b>{c.engineer.code}</b>.</> : `${c.engineer?.by} said no.`}</p>
    {c.risks.map((r) => <p className="nt sx-risk" key={r}>{r}</p>)}
    {open && <Why what={<>{c.person || c.customer} ({c.customer}) wants {showField('qty', f.qty?.v ?? 0)}, {f.mat?.v} {f.dia?.v} mm. The trolley works at {showField('temp', heat)}. Every {f.mat?.v} castor in the price list is made for {asked.length ? `up to ${Math.max(...asked.map((x) => x.temp))} °C` : 'a lower heat'}, so the agent made no quotation.</>} yes={<>Choose a castor that carries {c.need} kg and the heat, and write the reason. The agent then makes the quotation with that castor, and your reason goes into it.</>} no={<>Press “We cannot supply it” with a reason. No quotation is made, and the customer gets a polite answer.</>} />}
    {open && <div className="sx-gap"><h2>What the customer told us</h2><div className="card tw"><table className="t sx-tab"><tbody>
      {(['qty', 'mat', 'dia', 'load', 'tare', 'wheels', 'move', 'floor', 'temp', 'place'] as const).filter((k) => f[k]).map((k) => <tr key={k} className={k === 'temp' && heat > 60 ? 'use' : ''}><td>{fieldName(k)}</td><td><b>{showField(k, f[k]!.v)}</b></td><td className="so">“{f[k]!.said}”</td></tr>)}
      <tr><td>Load on one castor</td><td><b>{c.need} kg</b></td><td className="so">({f.load?.v} kg + {f.tare?.v} kg) ÷ {Math.max(1, Number(f.wheels?.v) - 1)} castors. One is left out, because on an uneven floor one wheel may not touch.</td></tr></tbody></table></div></div>}
    {open && <div className="sx-gap"><h2>Castors that carry {c.need} kg</h2><div className="card tw"><table className="t sx-tab"><thead><tr><th>Castor</th><th>Wheel</th><th className="n">Carries</th><th className="n">Up to</th><th className="n">Rate</th><th>For {heat} °C?</th></tr></thead><tbody>
      {can.map((x) => <tr key={x.code} className={x.code === code ? 'use' : ''}><td><b>{x.code}</b></td><td>{x.dia} mm {x.mat}{x.brake === 'yes' ? ', brake' : ''}</td><td className="n">{x.load} kg</td><td className="n">{x.temp} °C</td><td className="n">{inr(x.rate)}</td><td>{x.temp >= heat ? <span className="sx-yes"><Icon name="check" size={15} />Yes</span> : <b className="rd">Too hot</b>}</td></tr>)}</tbody></table></div>
      {pick && pick.mat !== f.mat?.v && <p className="so sx-gap">{pick.code} is {pick.mat}, not {f.mat?.v} as asked. {pick.mat === 'Cast iron' ? 'Cast iron takes the heat but is harder on the floor and louder. Please check with the customer.' : 'Please check with the customer.'}</p>}</div>}
    {c.engineer && <p className="nt">{c.engineer.by}: “{c.engineer.note}”</p>}
    {open && <div className="fx"><h2>For the engineer</h2><p className="so">{c.need} kg on one castor. The emails and all details are attached.</p><div className="ff sx-gap"><label className="wide"><span>Castor for this use</span><select value={code} onChange={(e) => setCode(e.target.value)}>{can.map((x) => <option key={x.code} value={x.code}>{x.code}, {x.dia} mm {x.mat}, {x.load} kg, up to {x.temp} °C</option>)}</select></label><label className="wide"><span>Reason or condition</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: only below 4 km an hour" /></label></div>
      <Turn c={c}><button className="b p" disabled={note.trim().length < 3 || !code} onClick={() => act('engineer', { code, note }, 'engineer', 'Allowed. The quotation is being made.')}>Allow this castor</button><button className="b" disabled={note.trim().length < 3} onClick={() => act('engineer', { note }, 'engineer')}>We cannot supply it</button></Turn></div>}
    {open && c.reply && <button className="b t" onClick={back}>Back to the answer of the customer</button>}</>;
}

/* ---------- the quotation ---------- */
function QuotePage({ c, act }: { c: SCase; act: Act_ }) {
  const s = useS(), { run, me } = useApp(), q = c.quote!, { sku, t } = sumsOf(s, c), open = c.phase === 'quote', lim = s.people[0].max, over = q.disc > lim;
  const save = (set: object) => run(() => post('s/quote', { id: c.id, user: me.id, set }));
  const Edit = ({ k, v, name, max }: { k: 'qty' | 'disc' | 'freight'; v: number; name: string; max?: number }) => (open && me.id !== 'anil' ? <input key={`${k}${v}`} type="number" min={k === 'qty' ? 1 : 0} max={max} aria-label={name} defaultValue={v} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={(e) => { const x = Number(e.target.value); if (e.target.value !== '' && x !== v) void save({ [k]: k === 'qty' ? Math.round(x) : x }).then((ok) => { if (!ok) e.target.value = String(v); }); else e.target.value = String(v); }} /> : <>{k === 'freight' ? inr2(v) : v.toLocaleString('en-IN')}</>);
  return <><div className="sx-top"><p className="px-big">{open ? 'The quotation is ready. Shall it go out?' : `Quotation ${q.no} is sent.`}</p>{open && <Turn c={c}><button className="b p" onClick={() => act('approve', {}, 'quote', 'Approved. The quotation is sent.')}>Approve and send</button></Turn>}</div>
    {open && <Why what={<>The agent made quotation {q.no} for {c.customer}: {q.qty} × {sku.code} at {inr(sku.rate)}, {q.disc}% discount, freight {inr(q.freight)}, GST, total <b>{inr(t.total)}</b>. It added everything up again.</>} yes={<>The quotation goes to {c.person || c.customer} by email. Three reminders are planned with it, so it is not forgotten.</>} no={<>Nothing goes out. Change quantity, discount or freight below, or tell the agent in your own words.{over ? ` ${q.disc}% is above the ${lim}% limit, so only ${s.people[1].name} can approve it.` : ''}</>} />}
    <div className="sx-two"><article className="card sx-paper"><header><div><b>{s.company.name}</b><small>Quotation {q.no}, {d1(c.sentOn || s.day)}</small></div><div><b>{c.customer}</b><small>Delivery: {showField('place', c.fields!.place!.v)}</small></div></header>
      <table><tbody>
        <tr><td><b>{sku.code}</b><small>{sku.dia} mm {sku.mat}, {sku.type}, {sku.fit}, {sku.brake === 'yes' ? 'with brake' : 'no brake'}. HSN {sku.hsn}</small></td><td className="n">{inr2(sku.rate)}</td></tr>
        <tr><td>Quantity</td><td className="n"><Edit k="qty" v={q.qty} name="Quantity" /></td></tr><tr><td>Value</td><td className="n">{inr2(t.gross)}</td></tr>
        <tr><td>Discount in %<small>{q.disc === c.discount.pct ? c.discount.note : 'Changed by a person'}</small></td><td className="n"><Edit k="disc" v={q.disc} name="Discount in percent" max={15} /></td></tr><tr><td>After discount</td><td className="n">{inr2(t.net)}</td></tr>
        <tr><td>Freight</td><td className="n"><Edit k="freight" v={q.freight} name="Freight in rupees" /></td></tr>
        {t.inter ? <tr><td>IGST {sku.gst}%</td><td className="n">{inr2(t.gst)}</td></tr> : <><tr><td>CGST {sku.gst / 2}%</td><td className="n">{inr2(t.gst / 2)}</td></tr><tr><td>SGST {sku.gst / 2}%</td><td className="n">{inr2(t.gst / 2)}</td></tr></>}
        <tr className="tot"><td>Total</td><td className="n">{inr2(t.total)}</td></tr></tbody></table><p className="so">Valid for {q.valid} days. All castors leave on {d1(q.ready)}.{s.company.pay ? ` Payment: ${s.company.pay}.` : ''}</p></article>
      <div><h2>What the agent checked</h2><ul className="sx-c">
        <li><b>The castor carries the load</b><small>Needed {c.need} kg, it carries {sku.load} kg{c.engineer ? `. Allowed by ${c.engineer.by}` : ''}</small></li><li><b>The rate is from the price list</b><small>{sku.code}, {inr(sku.rate)}</small></li>
        <li><b>The GST is right for {showField('place', c.fields!.place!.v)}</b><small>{t.inter ? `Another state than ${s.company.state}, so IGST` : `Same state, so CGST and SGST`}</small></li>
        <li className={q.part ? 'am1' : ''}><b>{q.part ? `Only ${q.part.qty} of ${q.qty} are in stock` : 'All are in stock'}</b><small>{q.part ? `The rest is made. All leave on ${d1(q.ready)}` : `They can leave on ${d1(q.ready)}`}</small></li>
        <li className={over ? 'am1' : ''}><b>{over ? `${q.disc}% is above the limit of ${lim}%` : 'The discount is in the limit'}</b><small>{over ? `${s.people[1].name} has to approve it` : `Up to ${lim}% needs only ${s.people[0].name}`}</small></li></ul></div></div>
    {open && me.id !== 'anil' && <TellQuote save={save} />}</>;
}
/** The person writes a wish in own words. The agent shows what it understood, and changes something only after a yes. */
function TellQuote({ save }: { save: (set: object) => Promise<boolean> }) {
  const [text, set] = useState(''), [got, setGot] = useState<ReturnType<typeof readTell> | null>(null), any = !!got && Object.keys(got.set).length > 0;
  return <section className="px-tell"><h3>Tell the agent<span>For example: 3% discount and free freight</span></h3><div><input aria-label="Tell the agent what to change" value={text} onChange={(e) => { set(e.target.value); setGot(null); }} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim().length > 2) setGot(readTell(text)); }} /><button className="b" disabled={text.trim().length < 3} onClick={() => setGot(readTell(text))}>Check</button></div>
    {got && <div className="sx-got" ref={(e) => e?.scrollIntoView({ block: 'nearest' })}><p>{any ? <>I understood: <b>{got.understood.join(', ')}</b>.</> : 'I can change the discount, the freight, the quantity and how long it is valid.'}{got.missed.length > 0 && any && ` Not understood: “${got.missed.join('”, “')}”.`}</p>{any && <div className="ac"><button className="b p" onClick={async () => { if (await save(got.set)) { set(''); setGot(null); } }}>Yes, change it</button><button className="b" onClick={() => setGot(null)}>No</button></div>}</div>}</section>;
}

/* ---------- the follow-up ---------- */
function Follow({ c, act, auto, typing }: { c: SCase; act: Act_; auto: boolean; typing: boolean }) {
  const s = useS(), q = c.quote!, h = c.heard, sku = s.skus.find((x) => x.code === q.code)!, net = Math.round(sku.rate * (100 - q.disc)) / 100, [text, set] = useState(''), wait = ['sent', 'call', 'later'].includes(c.phase), sent = c.plan.filter((x) => x.sent).length;
  const says: [string, string][] = [['Delivery is too late', 'Thank you for the quotation. The delivery is too late for us.'], ['The price is high', 'Your price is high. Please give us your best price.'], ['An order with another rate', `Please go ahead. Our purchase order: ${q.qty} nos at ₹${(net - 17.5).toFixed(2)} each.`], ['An order that matches', `Please go ahead. Our purchase order: ${q.qty} nos at ₹${net.toFixed(2)} each.`], ['We need it later', 'Our project is postponed by 2 months.']];
  return <><p className="px-big">{c.phase === 'won' ? <>{c.steps.find((x) => x.text.startsWith('Accepted the order'))?.who ?? 'The sales team'} accepted the order. <b>{inr(sumsOf(s, c).t.total)}</b> goes to dispatch.</> : c.phase === 'stock' && c.stock ? <>Order accepted. <b>Only {c.stock.have} of {q.qty} are in the store.</b></> : c.phase === 'heard' ? h!.means + '.' : c.phase === 'later' ? `The agent asks again on ${d1(c.remind)}.` : c.phase === 'closed' ? 'This one is closed. No more messages go out.' : c.phase === 'call' ? `Three reminders, no answer. Please call ${c.person || c.customer}.` : 'The agent keeps this quotation in mind.'}</p>
    <Chat c={c} typing={typing} />
    {c.phase === 'sent' && <ol className="sx-days sx-gap">{c.plan.map((x, i) => <li key={x.day + i} className={x.sent ? 'ok' : ''}><small>{dayName(x.day)}, {d1(x.day)}</small><b>{x.sent ? 'Sent' : `Reminder ${i + 1}, ${i ? 'WhatsApp' : 'email'}`}</b><p>{x.text}</p></li>)}</ol>}
    {h && c.phase === 'heard' && <Heard key={h.text} c={c} act={act} auto={auto} />}
    {(c.phase === 'stock' || c.phase === 'won') && c.stock && <StockCheck c={c} act={act} />}
    {c.phase === 'won' && <Records c={c} />}
    {c.phase === 'call' && <Turn c={c}><button className="b" onClick={() => act('close', {}, 'follow')}>Called, no need any more</button></Turn>}
    {wait && !auto && <div className="sx-demo"><h2>Demo: what happens next?</h2>{c.phase === 'sent' && <p className="sx-nx"><button className="b" onClick={() => act('next', {}, 'follow', `Reminder ${sent + 1} is sent.`)}>No answer, go to {d1(c.plan.find((x) => !x.sent)!.day)}</button><span className="so">or the customer answers:</span></p>}
      <div className="sx-chips">{says.map(([name, t]) => <button key={name} className="b" aria-pressed={text === t} onClick={() => set(t)}>{name}</button>)}</div><textarea className="sx-t" rows={2} aria-label="Answer of the customer" placeholder="Choose an answer above, or write your own" value={text} onChange={(e) => set(e.target.value)} /><div className="ac"><button className="b p" disabled={text.trim().length < 2} onClick={() => act('hear', { text }, 'follow')}>Send as the customer</button></div></div>}</>;
}
function Heard({ c, act, auto }: { c: SCase; act: Act_; auto: boolean }) {
  const s = useS(), h = c.heard!, [text, set] = useState(h.draft), who = s.people.find((x) => x.id === c.approver), match = h.kind === 'order' && h.rows.length > 0 && h.rows.every((r) => r.ok);
  return <div className="sx-gap">{auto && h.draft && who && <p className="sx-auto"><i className="sp1" />Demo: {who.name} {match ? 'accepts the order' : 'sends this answer'} in a moment. Press Pause to do it yourself.</p>}
    {h.draft && <Why what={<>{c.person || c.customer} answered: “{h.text}” The agent understood: {h.means[0].toLowerCase() + h.means.slice(1)}.</>} yes={match ? <>The order is accepted against {c.quote!.no} and the confirmation goes to {c.person || c.customer}. Then the agent checks the stock.</> : <>This answer goes to {c.person || c.customer}. {h.kind === 'order' ? 'The order is not accepted until it matches the quotation.' : 'The agent then waits for the next answer.'}</>} no={<>Nothing goes out. Change the text first{h.kind === 'price' || h.kind === 'late' ? ', or change the quotation' : ''}.</>} />}
    {h.rows.length > 0 && <div className="card tw"><table className="t sx-tab"><thead><tr><th>Order against quotation</th><th className="n">Quotation</th><th className="n">Their order</th><th></th></tr></thead><tbody>{h.rows.map((r) => <tr key={r.what}><td>{r.what}</td><td className="n">{r.ours}</td><td className="n">{r.theirs}</td><td>{r.ok ? <span className="sx-yes"><Icon name="check" size={15} />Same</span> : <b className="rd">Different</b>}</td></tr>)}</tbody></table></div>}
    {h.warn && <p className="nt sx-risk sx-gap">{h.warn}</p>}
    <p className="sx-next"><b>Next step:</b> {h.next}.</p>
    {h.draft && <textarea className="sx-t" rows={10} aria-label="Answer to the customer" value={text} onChange={(e) => set(e.target.value)} />}
    <Turn c={c}>{h.draft ? <button className="b p" disabled={!text.trim()} onClick={() => act('answer', { text }, 'follow', match ? 'The order is accepted.' : 'Approved. The answer is sent.')}>{match ? 'Accept the order' : 'Approve and send'}</button> : <button className="b p" onClick={() => act('answer', {}, 'follow')}>{h.kind === 'stop' ? 'Close it' : 'I have read it'}</button>}{(h.kind === 'price' || h.kind === 'late') && <button className="b" onClick={() => act('answer', { again: true }, 'quote')}>Change the quotation</button>}</Turn></div>;
}

/** After the order: the store is checked, and what is short goes to production after a yes. */
function StockCheck({ c, act }: { c: SCase; act: Act_ }) {
  const k = c.stock!, q = c.quote!, [text, set] = useState(k.draft), open = c.phase === 'stock', sent = c.steps.find((x) => x.text.endsWith('message to production'))?.detail ?? k.draft;
  return <div className="sx-gap">{open && <Why what={<>{c.customer} ordered {q.qty} × {q.code}. Only {k.have} are in the store. The agent kept these {k.have} for this order. {k.short} are short.</>} yes={<>The message goes to {k.to}: make {k.short} so they leave on {d1(k.rest)}. Then the order goes to dispatch and the records are updated.</>} no={<>Nothing goes to production. You can change the text first. The {k.have} stay kept for {c.customer}.</>} />}<h2 className="sx-gap">The agent checked the store</h2>
    <div className="card tw"><table className="t sx-tab"><tbody>
      <tr><td>Ordered by {c.customer}</td><td className="n"><b>{q.qty}</b></td><td>{q.code}</td></tr>
      <tr><td>In the store</td><td className="n">{k.have}</td><td><span className="sx-yes"><Icon name="check" size={15} />Kept for {c.customer}, leave on {d1(k.first)}</span></td></tr>
      <tr><td>Short</td><td className="n"><b className="rd">{k.short}</b></td><td>Production has to make them by {d1(k.rest)}</td></tr></tbody></table></div>
    <p className="sx-next">{open ? <><b>Next step:</b> the agent has written to {k.to}. It goes out only after your yes.</> : <><b>Done:</b> the message went to {k.to}.</>}</p>
    <textarea className="sx-t" rows={11} aria-label="Message to production" readOnly={!open} value={open ? text : sent} onChange={(e) => set(e.target.value)} />
    {open && <Turn c={c}><button className="b p" disabled={!text.trim()} onClick={() => act('stock', { text }, 'follow', 'Sent to production. The order goes to dispatch.')}>Approve and send to production</button><span className="so">Internal message. You can change the text before.</span></Turn>}</div>;
}

/** What the agent wrote into the records after the order. */
function Records({ c }: { c: SCase }) {
  const r = c.steps.find((x) => x.text === 'Updated the records'); if (!r) return null; const lines = r.detail.split('\n'), note = lines.pop();
  return <div className="sx-gap"><h2>The agent updated the records</h2><div className="card tw"><table className="t sx-tab"><tbody>{lines.map((l) => { const [what, ...rest] = l.split(': '); return <tr key={l}><td>{what}</td><td><span className="sx-yes"><Icon name="check" size={15} />{rest.join(': ')}</span></td></tr>; })}</tbody></table></div><p className="so">{note} Only what this order changed is updated.</p></div>;
}

/* ---------- what the demo plays by itself ---------- */
/** The customer of the story. The agents do the rest, as they would with a real answer. */
const SAY = (c: SCase, net: number) => [
  'Sir, quotation mil gaya, thank you. But the delivery is too late for us. We need them this week.',
  `Okay, two deliveries are fine. Please go ahead. Our purchase order: ${c.quote!.qty} nos ${c.quote!.code} at ₹${(net - 17.5).toFixed(2)} each, payment 45 days.`,
  `Sorry, our mistake. Corrected purchase order: ${c.quote!.qty} nos ${c.quote!.code} at ₹${net.toFixed(2)} each, payment 30 days.`];
const heardSoFar = (c: SCase) => c.steps.filter((x) => x.who === 'Follow-up agent' && x.text.startsWith('Read the answer:')).length;
/** The next thing the demo does by itself, or nothing when a person has to act. */
function autoJob(c: SCase, at: SAct, s: ReturnType<typeof useS>): { url: string; body: object; wait: number } | null {
  if (at === 'ask' && c.phase === 'ask' && c.approver) return { url: 'ask-customer', body: { text: c.draft, user: c.approver }, wait: 5000 };
  if (at === 'reply' && c.phase === 'wait' && c.ready && !c.reply) return { url: 'reply', body: { text: c.ready }, wait: 5000 };
  if (at !== 'follow' || !c.quote) return null;
  if (c.phase === 'heard') return c.heard?.draft && c.approver ? { url: 'answer', body: { text: c.heard.draft, user: c.approver }, wait: 6500 } : null;
  if (c.phase !== 'sent') return null;
  const n = heardSoFar(c), sent = c.plan.filter((x) => x.sent).length, sku = s.skus.find((x) => x.code === c.quote!.code)!, net = Math.round(sku.rate * (100 - c.quote.disc)) / 100;
  if (n >= 3) return null;
  if (n === 0 && sent < 2) return { url: 'next', body: {}, wait: 4000 };
  return { url: 'hear', body: { text: SAY(c, net)[n] }, wait: 5500 };
}
type Line_ = { side: 'us' | 'them'; how: keyof typeof HOW; text: string; day: string; understood?: string };
/** The talk with the customer, as the agent had it: quotation, reminders, answers. */
function Chat({ c, typing }: { c: SCase; typing: boolean }) {
  const s = useS(), list: Line_[] = [];
  for (const x of c.steps) {
    const r = x.text.match(/^Sent reminder (\d)/);
    if (x.who === 'Quotation agent' && /^Quotation .* sent to/.test(x.text)) list.push({ side: 'us', how: 'email', day: x.day, text: `${x.text.replace(/ sent to .*/, '')} is attached: ${c.quote!.qty} × ${c.quote!.code}, ${inr(sumsOf(s, c).t.total)}.` });
    else if (r) list.push({ side: 'us', how: r[1] === '1' ? 'email' : 'whatsapp', day: x.day, text: x.detail });
    else if (x.who === 'Follow-up agent' && x.text.startsWith('Read the answer: ')) list.push({ side: 'them', how: 'whatsapp', day: x.day, text: x.detail.replace(/^“|”$/g, ''), understood: x.text.slice(17) });
    else if (/approved the answer$/i.test(x.text)) list.push({ side: 'us', how: 'email', day: x.day, text: x.detail.replace(/^Dear [^\n]*\n\n/, '').replace(/\n\nRegards,[\s\S]*$/, '') });
  }
  const last = list.at(-1), end = useRef<HTMLDivElement>(null);
  // The newest message, and what the agent does with it, come into view.
  useEffect(() => { const l = end.current?.closest('.lx-l'); if (l && list.length > 1) l.scrollTo({ top: l.scrollHeight, behavior: 'smooth' }); }, [list.length, typing, c.phase]);
  return <div className="px-talks sx-chat sx-par"><article><header><i>{(c.person || c.customer).split(' ').map((w) => w[0]).slice(0, 2).join('')}</i><div><b>{c.person || c.customer}</b><small>{c.customer}</small></div>{last && <span>{HOW[last.how]}</span>}</header>
    <div className="px-lines">{list.map((m, i) => <div key={i} className={`px-m ${m.side}`}><p>{m.text}</p>{m.understood && <p className="un"><b>The agent understood:</b> {m.understood}</p>}<small>{HOW[m.how]}, {d1(m.day)}</small></div>)}{typing && <div className="px-m them dots"><i /><i /><i /></div>}{!typing && last?.side === 'us' && c.phase === 'sent' && <p className="so">Waiting for the answer</p>}<div ref={end} /></div></article><Call run={s.run} /></div>;
}

/* ---------- a call with another customer, at the same time ---------- */
/** While Ritu writes, the Follow-up agent calls another customer about an open quotation and negotiates inside the discount limit. Simulated, in Hindi. */
const CALL: [Msg['side'], string, string][] = [
  ['us', 'नमस्ते दीपक जी, मैं Northstar Castors का AI assistant बोल रहा हूँ। Quotation Q-1187 मिल गई? 80 PU castors, 125 mm, ₹1,120 एक का।', 'Hello Deepak ji, this is the AI assistant of Northstar Castors. Did you get quotation Q-1187? 80 PU castors, 125 mm, ₹1,120 each.'],
  ['them', 'हाँ, मिल गई। लेकिन rate ज़्यादा है। ₹1,030 पर दो, दूसरा supplier इतने में दे रहा है।', 'Yes, I got it. But the rate is high. Give it at ₹1,030, another supplier gives it at that price.'],
  ['us', '₹1,030 मुश्किल है, वो लगभग 8% कम है। आप साल में कितने castors लेते हैं?', '₹1,030 is difficult, that is about 8% less. How many castors do you buy in a year?'],
  ['them', 'लगभग 600 लग जाते हैं।', 'About 600.'],
  ['us', 'तो ऐसा करते हैं: 80 पर ₹1,086.40 (3% कम)। अगर इस order को 150 कर दें, तो ₹1,064 (5% कम), और 90 castors कल ही निकल जाएँगे।', 'Then let us do this: for 80, ₹1,086.40 (3% less). If you make this order 150, then ₹1,064 (5% less), and 90 castors leave tomorrow.'],
  ['them', '₹1,050 कर दो, 150 ले लेते हैं।', 'Make it ₹1,050 and we take 150.'],
  ['us', '₹1,064 मेरा आख़िरी rate है, इससे नीचे सिर्फ़ हमारे sales manager जा सकते हैं। 150 पर ₹1,064 final करें?', '₹1,064 is my last rate. Only our sales manager can go lower. Shall we fix 150 at ₹1,064?'],
  ['them', 'ठीक है, 150 पर ₹1,064 final। PO भेजता हूँ।', 'Okay, 150 at ₹1,064, final. I will send the PO.'],
  ['us', 'धन्यवाद दीपक जी। नई quotation 10 मिनट में WhatsApp पर भेज रहा हूँ।', 'Thank you Deepak ji. The new quotation comes on WhatsApp in 10 minutes.']];
const callStart = new Map<number, number>();
function Call({ run }: { run: number }) {
  const [, tick] = useState(0); if (!callStart.has(run)) callStart.set(run, Date.now());
  const shown = Math.min(CALL.length, Math.floor((Date.now() - callStart.get(run)!) / 3400)), done = shown >= CALL.length, list: Msg[] = CALL.map(([side, text, english], i) => ({ id: i, work: 'Q-1187', with: 'Sample Pumps', person: 'Deepak Arora', side, how: 'phone', text, english, day: '', at: '', understood: '' }));
  useEffect(() => { if (done) return; const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, [done]);
  return <article className="call"><header><i>DA</i><div><b>Deepak Arora</b><small>Sample Pumps, quotation Q-1187</small></div><span>Phone call</span></header>
    <div className="wave" aria-hidden="true">{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ animationDelay: `${(i * 97) % 900}ms`, animationPlayState: done ? 'paused' : 'running' }} />)}</div>
    <div className="px-lines">{shown === 0 && <p className="so">Calling Deepak Arora…</p>}{list.slice(0, shown).map((m) => <div key={m.id} className={`px-m ${m.side}`}><p lang="hi">{m.text}</p><p className="tr">{m.english}</p></div>)}{!done && shown > 0 && <div className={`px-m ${CALL[shown][0]} dots`}><i /><i /><i /></div>}</div>
    {done && <CallButton list={list} />}
    {done && <footer><Icon name="check" size={15} />Deal: 150 castors at ₹1,064 (5% less, inside the limit). The order grew from ₹89,600 to ₹1,59,600 before GST. For more than 5% off, it would have asked Vikram Rao. The new quotation goes out after Neha's yes.</footer>}
    <p className="so sx-callnote">AI call, simulated. No call left this computer.</p></article>;
}
