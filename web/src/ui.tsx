import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Item } from '../../shared/types.ts';
import { JOBS, day, href, inr, statusOf, title, useApp } from './api.ts';

const PATHS: Record<string, ReactNode> = {
  today: <><circle cx="10" cy="10" r="7" /><path d="M10 6v4l2.500 2" /></>, live: <path d="M3 10h3l2-5 4 10 2-5h3" />, needs: <><path d="M4 4h12v12H4z" /><path d="M7 10l2 2 4-4" /></>, all: <path d="M4 5.500h12M4 10h12M4 14.500h12" />,
  docs: <path d="M3 6V4.500h5L9.500 6H17v9.500H3z" />, bills: <><path d="M5 3h10v14l-2.500-1.500L10 17l-2.500-1.500L5 17z" /><path d="M8 7h4M8 10h4" /></>, payments: <><path d="M3 6h14v9H3z" /><path d="M3 9h14" /></>, statements: <path d="M4 4h5v12H4zM11 4h5v12h-5z" />, orders: <><path d="M4 4h2l1.500 8.500H15L16.500 7H7" /><circle cx="8.500" cy="15.500" r="1" /><circle cx="14" cy="15.500" r="1" /></>,
  control: <><path d="M4 6h7M15 6h1M4 14h1M9 14h7" /><circle cx="13" cy="6" r="2" /><circle cx="7" cy="14" r="2" /></>, link: <path d="M8 12l4-4M7 9l-2 2a2.800 2.800 0 004 4l2-2M13 11l2-2a2.800 2.800 0 00-4-4L9 7" />, people: <><circle cx="10" cy="7" r="3" /><path d="M4 17c.5-4 3-5.500 6-5.500s5.500 1.500 6 5.500" /></>, audit: <><path d="M10 3l6 2.500V10c0 3.500-2.500 6-6 7-3.500-1-6-3.500-6-7V5.500z" /><path d="M7.500 10l2 2 3-3.500" /></>, results: <path d="M4 16V9M8.500 16V4M13 16v-5M17 16H3" />,
  close: <path d="M5 5l10 10M15 5L5 15" />, guide: <path d="M4 16l1-4L13.500 3.500l3 3L8 15z" />,
  talk: <path d="M3.500 4.500h13v9H9l-3.500 3v-3h-2z" />, plant: <path d="M3 16.500V8l4.500 3V8l4.500 3V4h4.500v12.500z" />,
  d365: <><rect x="3.500" y="3.500" width="5" height="13" /><path d="M11 7h5.500M11 10h5.500M11 13h5.500" /></>, tally: <path d="M5 4v12M8.500 4v12M12 4v12M15.500 4v12M3 13.500L17.500 7" />, gst: <path d="M3 8l7-4.500L17 8zM5 8v6.500M8.500 8v6.500M11.500 8v6.500M15 8v6.500M3 16.500h14" />, bank: <><path d="M3 6h14v8.500H3z" /><circle cx="10" cy="10.200" r="2" /></>, mail: <><path d="M3 5h14v10.500H3z" /><path d="M3 6l7 5 7-5" /></>, papers: <><path d="M5 3h7l3.500 3.500V17H5z" /><path d="M8 9.500h5M8 12.500h5" /></>,
  truck: <><path d="M2.500 5.500h9v8h-9zM11.500 8.500h3.500l2.500 2.500v2.500h-6" /><circle cx="6" cy="14.500" r="1.500" /><circle cx="14" cy="14.500" r="1.500" /></>, box: <path d="M3 6.500L10 3l7 3.500v7L10 17l-7-3.500zM3 6.500L10 10l7-3.500M10 10v7" />, phone: <path d="M5 3.500h2.500l1.500 4-2 1.500c1 2 2 3 4 4l1.500-2 4 1.500V15c0 1-.8 1.500-1.500 1.500C9 16.500 3.500 11 3.500 5c0-.8.6-1.500 1.500-1.500z" />, play: <path d="M7 5l8 5-8 5z" />, brain: <><circle cx="10" cy="7" r="3" /><path d="M4.500 16.500c0-3 2.500-4.500 5.500-4.500s5.500 1.500 5.500 4.500M14 3.500l1 1M16.500 7H15" /></>,
  back2: <path d="M7 5L3.500 8.500 7 12M3.500 8.500H12a4 4 0 0 1 0 8H8" />, down: <path d="M5.500 8l4.500 4.500L14.500 8" />, next: <path d="M8 5.500l4.500 4.500L8 14.500" />, back: <path d="M12 5.500L7.500 10l4.500 4.500" />,
  search: <><circle cx="9" cy="9" r="5.500" /><path d="M13 13l4 4" /></>, check: <path d="M5.500 10.500l3 3 6-7" />, left: <path d="M12 5l-5 5 5 5" />, right: <path d="M8 5l5 5-5 5" />, dot: <circle cx="10" cy="10" r="2" />,
};
export const Icon = ({ name, size = 18 }: { name: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.500" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;

export function Badge({ item }: { item: Item }) {
  const s = statusOf(item);
  return <span className={`s ${s.cls}`}>{s.text}</span>;
}

/** Whose approval it is. A second line under the status in every list. */
export function From({ item }: { item: Item }) {
  const { state, me } = useApp();
  if (item.status !== 'needs_you') return null;
  return <small className="fr">{item.approver === me.id ? 'From you' : `From ${state.people.find((p) => p.id === item.approver)?.name ?? 'a person'}`}</small>;
}

/** The part of a deduction that is wrong. It is known only after the check. */
export function Disputed({ items }: { items: Item[] }) {
  const known = items.filter((i) => typeof i.disputed === 'number'), sum = known.reduce((a, i) => a + i.disputed!, 0);
  if (!known.length) return <span className="so">Pending</span>;
  return sum ? <b>{inr(sum)}</b> : <span className="so">None</span>;
}

export function ItemTable({ items, empty }: { items: Item[]; empty: string }) {
  const { state } = useApp(), due = items.some((i) => i.due), pay = items[0]?.job === 'payments';
  if (!items.length) return <p className="card none">{empty}</p>;
  return (
    <div className="tw card"><table className="t rows firms">
      <colgroup><col style={{ width: '24%' }} /><col style={{ width: due ? 176 : 294 }} />{due && <col style={{ width: 118 }} />}<col style={{ width: 130 }} />{pay && <col style={{ width: 130 }} />}<col /></colgroup>
      <thead><tr><th>Item</th><th>Status</th>{due && <th>Due</th>}<th className="n">{JOBS[items[0].job].sum}{JOBS[items[0].job].sumNote && <small>{JOBS[items[0].job].sumNote}</small>}</th>{pay && <th className="n">Disputed amount</th>}<th>Details</th></tr></thead>
      <tbody>
        {items.map((i) => (
          <tr key={i.id} onClick={() => { location.hash = href(i.id); }}>
            <td><a href={href(i.id)} onClick={(e) => e.stopPropagation()}>{title(i)}</a><small>{i.kind === 'statement' ? `To ${day(i.ref.replace('Statement ', ''))}` : i.party || 'New file'}{Object.keys(state.company.plants).length > 1 && i.plant ? `, Plant ${i.plant}` : ''}</small></td>
            <td><Badge item={i} /><From item={i} /></td>
            {due && <td className="nw">{i.due ? day(i.due) : <span className="so">No date</span>}</td>}
            <td className="n">{inr(i.amount)}</td>{pay && <td className="n"><Disputed items={[i]} /></td>}
            <td>{i.headline || <span className="so">{i.reason}</span>}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: [T, string, number?][] }) {
  return <div className="tabs" role="tablist">{tabs.map(([k, name, count]) => <button key={k} role="tab" aria-selected={k === value} onClick={() => onChange(k)}>{name}{count !== undefined && <span> {count}</span>}</button>)}</div>;
}

interface Option<T> { key: T; name: string; more: string; icon?: string; /** A small heading above this one. */ head?: string }
/** A button that opens a list to choose one from. Arrow keys, Esc and a click outside work. */
export function Picker<T extends string>({ label, value, options, onChange, light = false }: { label: string; value: T; options: Option<T>[]; onChange: (v: T) => void; light?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const rows = () => [...box.current!.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]')];
  const shut = () => { setOpen(false); box.current?.querySelector('button')?.focus(); };
  const chosen = options.find((o) => o.key === value) ?? options[0];
  useEffect(() => {
    if (!open) return;
    rows().find((b) => b.getAttribute('aria-checked') === 'true')?.focus();
    const f = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('click', f);
    return () => removeEventListener('click', f);
  }, [open]);
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open) { e.preventDefault(); shut(); }
    if (e.key === 'Tab') setOpen(false);
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!open) return setOpen(true);
    const all = rows(), at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
  };
  return (
    <div className={`ags${light ? ' pale' : ''}`} ref={box} onKeyDown={keys}>
      <button className="agb" aria-haspopup="menu" aria-expanded={open} aria-label={`${label}: ${chosen.name}`} onClick={() => setOpen(!open)}>{chosen.icon && <Icon name={chosen.icon} />}<span>{chosen.name}</span><Icon name="down" size={16} /></button>
      {open && <div className="agm" role="menu" aria-label={label}>{options.map((o) => <Fragment key={o.key}>{o.head && <p>{o.head}</p>}<button role="menuitemradio" aria-checked={o.key === chosen.key} onClick={() => { onChange(o.key); shut(); }}>{o.icon && <Icon name={o.icon} />}<span><b>{o.name}</b><small>{o.more}</small></span>{o.key === chosen.key && <Icon name="check" />}</button></Fragment>)}</div>}
    </div>
  );
}

/** A box over the page. It closes with the cross, the Esc key or a click outside it. */
export function Box({ close, busy = false, keep = false, children }: { close: () => void; busy?: boolean; /** A click outside does not close it, so typed text is not lost. */ keep?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const outside = (e: { target: EventTarget; clientX: number; clientY: number }) => { const r = ref.current!.getBoundingClientRect(); return e.target === ref.current && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
  return (
    <dialog ref={ref} className="gd" onClose={close} onCancel={(e) => { if (busy) e.preventDefault(); }} onMouseDown={(e) => { if (!busy && !keep && outside(e)) close(); }}>
      <button className="x" aria-label="Close" title="Close" disabled={busy} onClick={close}><Icon name="close" size={18} /></button>
      {children}
    </dialog>
  );
}
