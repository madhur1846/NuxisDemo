// One line of an item on its own page: what is wrong, what has to be proved, the proof, and what the agent wants to do about it.
import { useState } from 'react';
import type { Action, ItemDetail, Mark } from '../../shared/types.ts';
import { inOrder, toneOf } from '../../shared/lines.ts';
import { href, inr, lineHref, post, title, useApp } from './api.ts';
import { linesOf, marksFor } from './Lines.tsx';
import { DoneList, Letter, type Edit } from './Decision.tsx';
import { Guide } from './Guide.tsx';
import { Icon } from './ui.tsx';

export function Problem({ item, line, now, setNow, name }: { item: ItemDetail; line: number; now?: Mark; setNow: (m: Mark) => void; name: (file: string) => string }) {
  const { lines, marks = [] } = item.finding!, l = lines[line], tone = toneOf(l.result), own = marksFor(l, marks);
  // The place on the item's own paper is the problem. Everything else is proof.
  const start = own.filter((m) => m.file === item.file || (m === own[0] && !own.some((x) => x.file === item.file))), proof = own.filter((m) => !start.includes(m));
  const order = inOrder(lines), at = order.indexOf(line), step = item.actions.find((a) => a.title === l.does), next = order[at + 1], prev = order[at - 1];
  const more = l.more, read = item.steps.filter((s, i, a) => s.file && a.findLastIndex((x) => x.file === s.file) === i).flatMap((s) => { const m = own.find((x) => x.file === s.file || s.file.endsWith(`/${x.file}.csv`)); return m ? [{ s, m }] : []; });
  // A line without a place on a paper still shows the steps that dealt with it.
  const about = /^(Rate|Payment days)$/.test(l.what) ? /price_lists/ : /^Quantity/.test(l.what) ? /material_plan|goods_receipts/ : l.what === 'Delivery' ? /contracts\// : null, other = read.length ? [] : item.steps.filter((s, i, a) => (about ? about.test(s.file) : s.tool === 'search_papers') && a.findIndex((x) => x.text === s.text) === i);
  const places = (list: Mark[], count = false) => <ul className="see">{list.map((m, n) => <li key={n}><button className={`${m.tone}${m === now ? ' on' : ''}${count ? ' prfn' : ''}`} aria-pressed={m === now} onClick={() => setNow(m)}>{count && <i>{n + 1}</i>}<b>{m.title}</b><small>{name(m.file)}</small><span>{m.why}</span></button></li>)}</ul>;
  return (
    <>
      <div className="ch">
        <a href={href(item.id)}>← {title(item)}{item.kind === 'statement' ? '' : `, ${item.party}`}</a>
        <span className="pgr">{prev !== undefined ? <a href={lineHref(item.id, prev)} aria-label="Previous line"><Icon name="back" size={16} /></a> : <i />}<small>{at + 1} of {order.length}</small>{next !== undefined ? <a href={lineHref(item.id, next)} aria-label="Next line"><Icon name="next" size={16} /></a> : <i />}</span>
      </div>
      <div className="ct">
        <div><h1>{l.what}</h1><p className="fa">{[...new Set([l.record, l.found])].filter(Boolean).map((t) => <span key={t}>{t}</span>)}</p></div>
        <div className="am2">{l.amount > 0 && <b>{inr(l.amount)}</b>}<span className={`pl1 t-${tone}`}>{l.result}</span></div>
      </div>
      <div className="pb">
        {more && <section><h2>{tone === 'ok' ? 'What was checked' : 'What happened'}</h2><p className="sty">{more.story}</p></section>}
        {start.length > 0 && <section><h2>{tone === 'wrong' ? 'What is wrong' : 'On the paper'}</h2>{places(start)}</section>}
        {!!more?.sum.length && <section><h2>The sum, step by step</h2><table className="lsum"><tbody>{more.sum.map(([what, how, is]) => <tr key={what}><td>{what}{how !== is && <small>{how}</small>}</td><td className="n">{is}</td></tr>)}</tbody></table></section>}
        {l.prove && <section><h2>{{ wrong: 'What we have to prove', ask: 'What is still open', ok: 'Why this is fine' }[tone]}</h2><p className="pv">{l.prove}</p></section>}
        {proof.length > 0 && <section><h2>{tone === 'ask' ? 'What the papers show' : `The proof, ${proof.length} ${proof.length === 1 ? 'place' : 'places'}`}</h2>{places(proof, true)}</section>}
        {read.length + other.length > 0 && <section><h2>How the agent checked it</h2><ol className="how">{read.map(({ s, m }) => <li key={s.id}><button onClick={() => setNow(m)}><span>{s.text}</span><b>{s.detail}</b><small>{name(m.file)}</small></button></li>)}{other.map((s) => <li key={s.id}><div><span>{s.text}</span><b>{s.detail}</b></div></li>)}</ol></section>}
        {more && <section><h2>{tone === 'ok' ? 'What this means' : 'If nobody acts'}</h2><p className="sty">{more.risk}</p></section>}
        <section><h2>What the agent wants to do about this</h2>
          {step ? step.status === 'proposed' ? <Step key={step.id} item={item} action={step} line={line} /> : <DoneList actions={[step]} />
            : <p className="so">{tone === 'ok' ? 'Nothing. This is in order.' : <>There is no separate step for this line. <a href={href(item.id)}>See the steps for all of {title(item)}</a></>}</p>}
        </section>
      </div>
      {next !== undefined && <a className="nxl" href={lineHref(item.id, next)}><small>Next</small><b>{lines[next].what}</b><Icon name="next" size={16} /></a>}
    </>
  );
}

/** The one step for this line. It can be approved here, without the others. */
function Step({ item, action: a, line }: { item: ItemDetail; action: Action; line: number }) {
  const { state, me, run } = useApp(), [edit, setEdit] = useState<Edit>({}), [busy, setBusy] = useState(false), [telling, setTelling] = useState(false);
  const owner = state.people.find((p) => p.id === item.approver), mine = owner?.id === me.id, also = linesOf(item, a).filter((x) => x.i !== line);
  const go = async (skip: boolean) => { setBusy(true); await run(() => post('approve', { id: item.id, user: me.id, edits: { [a.id]: { ...edit, skip } }, only: [a.id] }), skip ? 'Left out. Nothing was done.' : 'Approved. The agent has done it.'); setBusy(false); };
  return (
    <div className="fx">
      <div className="h"><b>{a.title}</b>{a.amount > 0 && <span className="n">{inr(a.amount)}</span>}</div>
      {also.length > 0 && <p className="so al2">The same step also settles {also.map(({ l, i }, n) => <span key={i}>{n ? (n === also.length - 1 ? ' and ' : ', ') : ''}<a href={lineHref(item.id, i)}>{l.what}</a></span>)}.</p>}
      {a.held && <p className="nt am">This step waits. You told the agent: “{a.held}”. Approve it here when you are ready.</p>}
      {a.body && <Letter key={a.body} action={a} edit={edit} mine={mine} set={(p) => setEdit((e) => ({ ...e, ...p }))} />}
      <div className="ac">{mine ? <><button className="b p" disabled={busy} onClick={() => go(false)}>Approve this step</button><button className="b" disabled={busy} onClick={() => go(true)}>Leave it out</button><button className="b" disabled={busy} onClick={() => setTelling(true)}><Icon name="talk" />Tell the agent</button></> : owner && <small>Only {owner.name}, {owner.role}, can approve this.</small>}</div>
      {telling && <Guide item={item} only={a.id} close={() => setTelling(false)} />}
    </div>
  );
}
