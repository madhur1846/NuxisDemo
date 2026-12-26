// One item: the paper on the left, the agent's work and the decision on the right.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ItemDetail, Mark } from '../../shared/types.ts';
import { day, fileName, inr, JOBS, lineHref, post, title, useApp, useItem, type Row } from './api.ts';
import { Badge } from './ui.tsx';
import { Flow } from './Flow.tsx';
import { Lines, marksFor } from './Lines.tsx';
import { Decision } from './Decision.tsx';
import { Problem } from './Problem.tsx';
import { Paper } from './Viewer.tsx';

const TABLE_NAMES: Record<string, string> = { 'gst/gstr2b_2026-11.csv': 'GSTR-2B, November', 'gst/ims_2026-12.csv': 'GST IMS, December', 'bank/payments_sent.csv': 'Bank payments' };
const tabName = (f: string) => TABLE_NAMES[f] ?? (/\.csv$/.test(f) ? fileName(f).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : fileName(f).replace(/^\d{4}-\d\d-\d\d /, ''));

export function Case({ id, live, line }: { id: string; live?: boolean; line?: number }) {
  const item = useItem(id), working = item?.status === 'working';
  const [pick, setPick] = useState(''), [mark, setMark] = useState<Mark | undefined>(), [zoom, setZoom] = useState(1);
  useEffect(() => { setPick(''); setMark(undefined); setZoom(1); }, [id, line]);
  // One line of a finished item has its own page, with only its own papers on the left.
  const one = !working && item?.status !== 'new' && line !== undefined ? item?.finding?.lines[line] : undefined;
  const caught = working ? item?.caught : undefined, fresh = caught && caught.now !== null ? caught.marks[caught.now] : undefined;
  const every = working ? caught?.marks ?? [] : item?.finding?.marks ?? [], focus = marksFor(one, every), now = one ? focus.find((m) => m.title === mark?.title && m.file === mark.file && String(m.on) === String(mark.on)) ?? focus[0] : undefined;
  /** A click on a marked place opens the page of its line. */
  const onMark = (m: Mark) => { if (focus.includes(m)) return setMark(m); const at = (item?.finding?.lines ?? []).findIndex((l) => l.at?.includes(m.title)); if (at >= 0) location.hash = lineHref(id, at); };
  const files = useMemo(() => {
    const m = new Map<string, Row[]>();
    if (item?.file) m.set(item.file, []);
    for (const s of item?.steps ?? []) if (s.file) m.set(s.file, [...(m.get(s.file) ?? []), ...s.rows.filter((r) => !(m.get(s.file) ?? []).some((x) => JSON.stringify(x) === JSON.stringify(r)))]);
    for (const e of [...(item?.finding?.evidence ?? []), ...(item?.finding?.marks ?? []), ...(item?.caught?.marks ?? [])]) if (/\.\w{3,4}$/.test(e.file) && !m.has(e.file)) m.set(e.file, []);
    return m;
  }, [item]);
  // While the agent works, the left side follows the paper it is reading, and turns to a mistake when it finds one. A click on another paper stops that.
  const reading = fresh?.file ?? [...(item?.steps ?? [])].reverse().find((s) => s.file)?.file;
  const marks = one ? focus : every.filter((m) => !m.quiet);
  // A finished item opens on its own paper, or on the one with the mistake. Other papers stand on the page of their line.
  const first = [...marks, ...(item?.finding?.evidence ?? [])].find((e) => files.has(e.file))?.file ?? [...files.keys()][0];
  const main = !item?.file || (marks.length > 0 && !marks.some((m) => m.file === item.file)) ? first : item.file;
  const list = one ? [...new Set(focus.map((m) => m.file))] : working || item?.status === 'new' ? [...files.keys()] : [...new Set([item?.file || main, main, pick])].filter((f) => files.has(f));
  const file = one ? now?.file ?? '' : files.has(pick) ? pick : (working ? reading : main) ?? list[0] ?? '';
  const turn = (f: string) => (one ? setMark(focus.find((m) => m.file === f)) : setPick(f));
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => { tabs.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [file]);

  if (!item) return <div className="case"><div className="dv" /><div className="cv" /></div>;
  return (
    <div className="case">
      <section className="dv" aria-label="Papers">
        <div className="dt" role="tablist" ref={tabs}>{list.map((f) => <button key={f} role="tab" aria-selected={f === file} onClick={() => turn(f)}>{tabName(f)}{marks.some((m) => m.file === f && m.tone === 'problem') && <i className="bad" title="A problem is marked on this paper" />}</button>)}</div>
        {file && <div className="ds"><span>data/{file}</span>{/\.(jpe?g|png|webp)$/i.test(file) && <span className="zm"><button aria-label="Smaller" onClick={() => setZoom(Math.max(0.6, zoom - 0.2))}>−</button><button aria-label="Larger" onClick={() => setZoom(Math.min(2.4, zoom + 0.2))}>+</button></span>}</div>}
        {file ? <Paper file={file} rows={files.get(file)} zoom={zoom} marks={marks.filter((m) => m.file === file)} focus={focus} now={now ?? (fresh?.file === file ? fresh : undefined)} onMark={onMark} /> : <div className="pap"><p className="so" style={{ textAlign: 'center', marginTop: '20vh' }}>The papers appear here as the agent opens them.</p></div>}
      </section>
      {one ? <section className="cv" key={`${id} ${line}`}><Problem item={item} line={line!} now={now} setNow={setMark} name={tabName} /></section> : <Work key={item.id} item={item} live={live} openFile={turn} />}
    </div>
  );
}

function Work({ item, live, openFile }: { item: ItemDetail; live?: boolean; openFile: (f: string) => void }) {
  const { state, me, run } = useApp();
  const box = useRef<HTMLElement>(null);
  const working = item.status === 'working';
  // Proof that a line above already shows is not listed again.
  const used = new Set(item.finding?.lines.flatMap((l) => marksFor(l, item.finding!.marks ?? [])).map((m) => m.file)), rest = item.finding?.evidence.filter((e) => !used.has(e.file)) ?? [];
  useEffect(() => { if (!working) box.current?.scrollTo(0, 0); }, [working]);
  const owner = state.people.find((p) => p.id === item.approver);
  const doneBy = { rules: 'Checked by fixed rules', ai: 'Checked by Claude', qwen: 'Checked by Qwen, for testing', practice: 'Demo answer' };
  return (
    <section className="cv" ref={box} aria-live="off">
      <div className="ch">
        {live ? <span className="so">{JOBS[item.job].name}</span> : <a href="#/all">← {JOBS[item.job].name}</a>}
        <Badge item={item} />
      </div>
      <div className="ct">
        <div><h1>{title(item)}</h1><p>{[item.kind === 'statement' ? `Statement to ${day(item.ref.replace('Statement ', ''))}` : item.party, item.plant ? state.company.plants[item.plant]?.name : '', item.due && `due ${day(item.due)}`].filter(Boolean).join(', ')}</p></div>
        {item.amount > 0 && <div className="am2"><b>{inr(item.amount)}</b><small>{`${JOBS[item.job].sum} ${JOBS[item.job].sumNote}`.trim()}</small></div>}
      </div>
      <div style={{ borderBottom: '1px solid var(--line2)', margin: '12px 0 14px' }} />

      {item.status === 'new' && <><p className="why">{item.reason || 'Not checked yet.'}</p><p className="so">Pending. The agent takes it as soon as it is its turn.</p>
        <div className="ac" style={{ marginTop: 14 }}><button className="b p" onClick={() => run(async () => { await post('next', { id: item.id, user: me.id }); await post('run', { jobs: [item.job], on: true, user: me.id }); })}>Check this one now</button></div></>}
      {working && <><p className="ey">{item.note ? `Working on it again. You said: “${item.note}”` : item.reason}</p><Flow item={item} openFile={openFile} paused={state.paused || !state.running[item.job]} /></>}
      {item.status === 'failed' && <div className="err"><b>The agent could not finish this one.</b><br />{item.headline}<div className="ac" style={{ marginTop: 10 }}><button className="b" onClick={() => run(async () => { await post('next', { id: item.id, user: me.id }); await post('run', { jobs: [item.job], on: true, user: me.id }); })}>Try again</button><LiveButton item={item} /></div></div>}

      {!working && item.finding && item.status !== 'new' && <>
        <h1 style={{ marginBottom: 8, fontSize: 19 }}>{item.headline || item.finding.headline}</h1>
        <p className="why">{item.finding.finding}</p>
        {item.finding.lines.length > 0 && <Lines item={item} />}
        {item.status === 'waiting' && <div className="nt">{item.note ? <>You told the agent: “{item.note}”. {item.actions.some((a) => a.status === 'proposed') ? 'The rest waits below. Approve it when you are ready.' : 'It waits for the answer.'}</> : 'The agent asked and is waiting for the answer. It goes on by itself when the reply comes.'}</div>}
        {item.actions.length > 0 && <Decision item={item} owner={owner} />}
        {rest.length > 0 && <><h2 className="gap" style={{ marginTop: 20 }}>More proof</h2><ul className="ay">{rest.map((e, i) => <li key={i} style={{ padding: '6px 0', borderBottom: '1px solid var(--line2)' }}><button className="lk" onClick={() => openFile(e.file)}>{tabName(e.file)}</button><small style={{ display: 'block', whiteSpace: 'normal' }}>{e.says}</small></li>)}</ul></>}
        <h2 className="gap" style={{ marginTop: 20 }}>What the agent did, {item.steps.length} step{item.steps.length === 1 ? '' : 's'} in {item.seconds} seconds</h2><Flow item={item} openFile={openFile} />
        <p className="so">{item.by ? doneBy[item.by] : ''}. How sure: {item.finding.sure}. {item.finding.sure_why}</p>
        {item.by !== 'rules' && <div className="ac" style={{ marginTop: 14 }}><LiveButton item={item} /></div>}
        {!live && <p style={{ marginTop: 14 }}><button className="lk" onClick={() => run(async () => { await post('next', { id: item.id, user: me.id }); await post('run', { jobs: [item.job], on: true, user: me.id }); })}>Check it again from the start</button></p>}
      </>}
    </section>
  );
}

/** One item with the live AI, while the app runs on saved answers. In Qwen mode it is always Qwen. */
function LiveButton({ item }: { item: ItemDetail }) {
  const { state, me, run } = useApp();
  const qwen = state.ai.engine === 'qwen';
  if (!qwen && !state.ai.hasKey) return null;
  return <><button className="b" onClick={() => run(async () => { await post('next', { id: item.id, user: me.id, live: true }); await post('run', { jobs: [item.job], on: true, user: me.id }); })}>Check live with {qwen ? 'Qwen' : 'Claude'}</button><small>{qwen ? 'Reads the papers on this computer.' : 'Claude reads the papers again, right now.'}</small></>;
}

