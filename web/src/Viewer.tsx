// Shows a file from the data folder: a picture, a PDF, a mail or a table, and marks the places the agent points at.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Mark } from '../../shared/types.ts';
import { cellsOf, spanOf } from '../../shared/marks.ts';
import { day, fileUrl, get, label, type Row } from './api.ts';

const isPic = (f: string) => /\.(jpe?g|png|webp|gif)$/i.test(f);
const same = (a: Row, b: Row) => Object.keys(b).every((k) => a[k] === b[k]);

type Open = { mark: Mark; at: DOMRect } | null;
const Point = createContext<(o: Open) => void>(() => {});
/** The marks of the line a person looks at, the one in front, and what a click on a mark does. */
const Focus = createContext<{ focus: Mark[]; now?: Mark; onMark?: (m: Mark) => void }>({ focus: [] });

/** A marked place. Pointing at it, clicking it or reaching it with the keyboard shows what the agent says about it. */
function Spot({ mark, style, children }: { mark: Mark; style?: CSSProperties; children?: ReactNode }) {
  const open = useContext(Point), { focus, now, onMark } = useContext(Focus), show = (e: { currentTarget: HTMLElement }) => open({ mark, at: e.currentTarget.getBoundingClientRect() });
  return <mark className={`mk ${mark.tone}${focus.length ? (focus.includes(mark) ? (now === mark ? ' at1' : '') : ' dim') : now === mark ? ' fresh' : ''}`} style={style} tabIndex={0} aria-label={children ? undefined : mark.title} aria-describedby="mkpop" onMouseEnter={show} onMouseLeave={() => open(null)} onFocus={show} onBlur={() => open(null)} onClick={(e) => { show(e); onMark?.(mark); }}>{children}</mark>;
}

/** The box beside the marked place. It goes under the place, or above it when there is no room. */
function Pop({ open }: { open: NonNullable<Open> }) {
  const { mark, at } = open, box = useRef<HTMLDivElement>(null), [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    const w = box.current!.offsetWidth, h = box.current!.offsetHeight, below = at.bottom + 10;
    // It stays over the papers, so the work on the right can still be read.
    const side = document.querySelector('.dv')?.getBoundingClientRect(), from = (side?.left ?? 0) + 10, to = Math.max(side?.right ?? 0, from + w) - w - 10;
    setPos({ left: Math.max(from, Math.min(at.left, to)), top: below + h < innerHeight - 8 ? below : Math.max(8, at.top - h - 10) });
  }, [at, mark]);
  return <div id="mkpop" role="tooltip" ref={box} className={`mkpop ${mark.tone}`} style={pos}><small>{mark.tone === 'problem' ? 'Problem' : 'Proof'}</small><b>{mark.title}</b><p>{mark.why}</p></div>;
}

export function Paper({ file, rows = [], zoom = 1, marks = [], focus = [], now, onMark }: { file: string; rows?: Row[]; zoom?: number; marks?: Mark[]; focus?: Mark[]; now?: Mark; onMark?: (m: Mark) => void }) {
  const [open, setOpen] = useState<Open>(null);
  const placed = marks.filter((m) => m.on), notes = marks.filter((m) => !m.on), wrong = placed.filter((m) => m.tone === 'problem').length;
  // The agent has just found this one: its box opens by itself.
  const fresh = !focus.length && !!now;
  useEffect(() => { setOpen(null); }, [file, marks.length, fresh, fresh && now?.title]);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); }; addEventListener('keydown', esc); return () => removeEventListener('keydown', esc); }, []);
  return (
    <Point.Provider value={setOpen}><Focus.Provider value={{ focus, now, onMark }}>
      {marks.length > 0 && <div className="mkn">
        {notes.map((m, i) => <p key={i} className={`${m.tone}${fresh && now === m ? ' fresh' : ''}`}><b>{m.title}.</b> {m.why}</p>)}
        {placed.length > 0 && <p className={wrong ? 'problem' : 'proof'}>{wrong ? <><b>{wrong} problem{wrong === 1 ? '' : 's'} here.</b> Click a red part to see why.{wrong < placed.length && ' Gold is the proof.'}</> : <><b>Proof is here.</b> Click a gold part to see why.</>}</p>}
      </div>}
      <Sheet key={file} file={file} rows={rows} zoom={zoom} marks={placed} now={now} fresh={fresh} moved={() => setOpen(null)} />
      {open && <Pop open={open} />}
    </Focus.Provider></Point.Provider>
  );
}

function Sheet({ file, rows, zoom, marks, now, fresh, moved: hide }: { file: string; rows: Row[]; zoom: number; marks: Mark[]; now?: Mark; fresh: boolean; moved: () => void }) {
  const [data, setData] = useState<{ file: string; kind: string; text?: string; rows?: Row[] } | null>(null);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null), point = useContext(Point);
  // First the red mark lands, then its box opens beside it.
  const timer = useRef(0);
  const tell = () => { clearTimeout(timer.current); timer.current = window.setTimeout(() => { const el = box.current?.querySelector('.mk.fresh'); if (el && now) point({ mark: now, at: el.getBoundingClientRect() }); }, 480); };
  const moved = fresh ? tell : hide;
  // Brings the first marked place into view, inside the paper only.
  const toMark = useCallback(() => {
    const p = box.current, m = p?.querySelector<HTMLElement>('.mk.at1, .mk.fresh') ?? p?.querySelector<HTMLElement>('.mk.problem') ?? p?.querySelector<HTMLElement>('.mk');
    if (!p || !m) return;
    const a = p.getBoundingClientRect(), b = m.getBoundingClientRect();
    if (b.bottom > a.bottom - 20 || b.top < a.top) p.scrollTop += b.top - a.top - a.height / 2;
    // A wide table scrolls inside its own box.
    for (let el = m.parentElement; el && p.contains(el); el = el.parentElement) {
      const c = el.getBoundingClientRect(), d = m.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth && (d.right > c.right - 20 || d.left < c.left)) el.scrollLeft += d.left - c.left - Math.max(20, (c.width - d.width) / 2);
    }
  }, []);
  useEffect(toMark, [data, marks.length, now?.title, now?.on, toMark]);
  useEffect(() => { if (fresh) tell(); return () => clearTimeout(timer.current); }, [fresh, data, now?.title, now?.on]);
  useEffect(() => {
    if (!file || isPic(file) || /\.pdf$/i.test(file)) return;
    let live = true;
    get<{ kind: string; text?: string; rows?: Row[] }>(fileUrl(file)).then((d) => live && setData({ ...d, file })).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [file]);
  if (isPic(file)) return <div className="pap" ref={box} onScroll={moved}><div className="picb" style={{ width: `${100 * zoom}%` }}><img className="pic" src={fileUrl(file)} alt={file} onLoad={() => { toMark(); if (fresh) tell(); }} onError={() => setError('This picture could not be opened.')} />
    {!error && marks.map((m, i) => m.box && <Spot key={i} mark={m} style={{ left: `calc(${100 * m.box[0]}% - 5px)`, top: `calc(${100 * m.box[1]}% - 4px)`, width: `calc(${100 * m.box[2]}% + 10px)`, height: `calc(${100 * m.box[3]}% + 8px)` }} />)}</div>{error && <p>{error}</p>}</div>;
  if (/\.pdf$/i.test(file)) return <div className="pap" style={{ padding: 0 }}><iframe src={fileUrl(file)} title={file} /></div>;
  if (error) return <div className="pap"><article className="txt">{error}</article></div>;
  if (!data || data.file !== file) return <div className="pap" ref={box} />;
  return <div className="pap" ref={box} onScroll={moved}>{data.kind === 'csv' ? <Table all={data.rows!} rows={rows} marks={marks} /> : data.kind === 'mail' ? <Mail text={data.text!} marks={marks} /> : <article className="txt"><Marked text={data.text!} marks={marks} /></article>}</div>;
}

/** Text with the marked words in it. */
function Marked({ text, marks }: { text: string; marks: Mark[] }) {
  const hits = marks.flatMap((m) => { const s = spanOf(text, m.on); return s ? [{ m, from: s[0], to: s[1] }] : []; }).sort((a, b) => a.from - b.from);
  const out: ReactNode[] = [];
  let at = 0;
  for (const h of hits) { if (h.from < at) continue; out.push(text.slice(at, h.from), <Spot key={h.from} mark={h.m}>{text.slice(h.from, h.to)}</Spot>); at = h.to; }
  return <>{out}{text.slice(at)}</>;
}

function Mail({ text, marks }: { text: string; marks: Mark[] }) {
  const [head, ...rest] = text.replace(/\r/g, '').split('\n\n');
  const h = Object.fromEntries(head.split('\n').map((l) => { const i = l.indexOf(':'); return [l.slice(0, i), l.slice(i + 1).trim()]; }));
  return <article className="mailp"><header><b>{h.Subject}</b><p>From {h.From}<br />To {h.To}<br />{h.Date}</p></header>{rest.map((p, i) => <p key={i} style={{ whiteSpace: 'pre-line' }}><Marked text={p} marks={marks} /></p>)}</article>;
}

const show = (k: string, v: string) => /^\d{4}-\d\d-\d\d$/.test(v) ? day(v) : (/^-?\d{4,}(\.\d+)?$/.test(v) && !/utr|voucher|receipt|gstin|code|hsn|irn/i.test(k) ? Number(v).toLocaleString('en-IN') : v || '–');

/** The rows the agent used come first. The whole file is one click away. */
function Table({ all, rows: read, marks }: { all: Row[]; rows: Row[]; marks: Mark[] }) {
  // A row the agent points at is shown too, even if no step listed it.
  const rows = [...read, ...all.filter((r) => marks.some((m) => cellsOf(r, m).length) && !read.some((x) => same(r, x)))];
  const cell = (r: Row, c: string) => { const m = marks.find((x) => cellsOf(r, x).includes(c)); return m ? <Spot mark={m}>{show(c, r[c])}</Spot> : show(c, r[c]); };
  const [full, setFull] = useState(!rows.length);
  const on = useRef<HTMLTableRowElement>(null);
  useEffect(() => { setFull(!rows.length); }, [all, rows.length]);
  useLayoutEffect(() => { if (full) on.current?.scrollIntoView({ block: 'center' }); }, [full]);
  const list = full ? all : rows, cols = Object.keys(list[0] ?? {});
  const toggle = rows.length > 0 && <p style={{ marginTop: 14 }}><button className="lk" onClick={() => setFull(!full)}>{full ? 'Show only what the agent used' : `Show the whole file, ${all.length} rows`}</button></p>;
  if (!full && rows.length <= 2) return <article>{rows.map((r, i) => <div className="rec" key={i}><dl>{Object.keys(r).map((k) => <Pair key={k} k={k} v={cell(r, k)} />)}</dl></div>)}<div style={{ padding: '0 26px 22px' }}>{toggle}</div></article>;
  let first = true;
  return (
    <article className="csvt"><table className="t"><thead><tr>{cols.map((c) => <th key={c}>{label(c)}</th>)}</tr></thead>
      <tbody>{list.map((r, i) => { const hit = full && rows.some((x) => same(r, x)); const ref = hit && first ? on : undefined; if (hit) first = false; return <tr key={i} ref={ref} className={hit ? 'on' : ''}>{cols.map((c) => <td key={c}>{cell(r, c)}</td>)}</tr>; })}</tbody></table>{toggle}</article>
  );
}
const Pair = ({ k, v }: { k: string; v: ReactNode }) => <><dt>{label(k)}</dt><dd>{v}</dd></>;
