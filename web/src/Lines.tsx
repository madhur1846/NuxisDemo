// What the agent checked, line by line. A click on a line opens its own page, with its own proof and its own next step.
import { useState } from 'react';
import type { Action, ItemDetail, Line, Mark } from '../../shared/types.ts';
import { groupsOf, inOrder, toneOf } from '../../shared/lines.ts';
import { inr, lineHref } from './api.ts';
import { Icon } from './ui.tsx';

export const marksFor = (line: Line | undefined, marks: Mark[]) => (line?.at ?? []).flatMap((t) => marks.filter((m) => m.title === t));
/** The lines that one action deals with. */
export const linesOf = (item: ItemDetail, a: Action) => (item.finding?.lines ?? []).map((l, i) => ({ l, i })).filter(({ l }) => l.does === a.title);
export const Sign = ({ result }: { result: string }) => { const t = toneOf(result); return <i className={`sg t-${t}`}>{t === 'ok' ? <Icon name="check" size={13} /> : t === 'ask' ? '?' : '!'}</i>; };
const Facts = ({ l }: { l: Line }) => <>{[...new Set([l.record, l.found])].filter(Boolean).map((t) => <span key={t}>{t}</span>)}</>;

export function Lines({ item }: { item: ItemDetail }) {
  const { lines } = item.finding!, main = lines.filter((l) => !l.extra), groups = groupsOf(main), total = main.reduce((a, l) => a + l.amount, 0);
  const [only, setOnly] = useState('');
  const many = main.length > 4 && groups.length > 1, whole = many && total === item.amount;
  const list = inOrder(lines).filter((i) => !lines[i].extra && (!only || lines[i].result === only)), extra = only ? [] : inOrder(lines).filter((i) => lines[i].extra);

  const row = (i: number) => {
    const l = lines[i], step = item.actions.find((a) => a.title === l.does);
    return (
      <li key={i}><a className="lh" href={lineHref(item.id, i)}>
        <Sign result={l.result} />
        <span className="lw"><b>{l.what}</b><small>{step && step.status !== 'proposed' ? <span className={step.status === 'done' ? 'okd' : ''}>{step.status === 'done' ? `Done by ${step.by === 'Agent' ? 'the agent' : step.by}` : `Left out by ${step.by}`}</span> : <Facts l={l} />}</small></span>
        <span className="n">{l.amount > 0 && inr(l.amount)}</span>
        <span className={`pl1 t-${toneOf(l.result)}`}>{l.result}</span><Icon name="next" size={16} />
      </a></li>
    );
  };

  return (
    <section className="lns">
      <div className="lt"><h2>{whole ? `Where the ${inr(total)} went` : 'What the agent checked'}</h2><small>Click a line to open its proof</small></div>
      {many && <div className="grp">
        {whole && <div className="mix" aria-hidden="true">{groups.map((g) => <i key={g.result} className={`t-${g.tone}${only && only !== g.result ? ' off' : ''}`} style={{ flexGrow: g.amount }} />)}</div>}
        <div className="grps">{groups.map((g) => <button key={g.result} className={`t-${g.tone}`} aria-pressed={only === g.result} onClick={() => setOnly(only === g.result ? '' : g.result)}><span><i />{g.result}</span><b>{inr(g.amount)}</b><small>{g.lines} {g.lines === 1 ? 'line' : 'lines'}</small></button>)}</div>
      </div>}
      <ul className="ln1">{list.map(row)}</ul>
      {only && <button className="lk al" onClick={() => setOnly('')}>Show all {main.length} lines</button>}
      {extra.length > 0 && <><h3 className="ex">Also found</h3><ul className="ln1">{extra.map(row)}</ul></>}
    </section>
  );
}
