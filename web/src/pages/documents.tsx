import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post, useApp, useChanges } from '../api.ts';
import { Paper } from '../Viewer.tsx';

const FOLDERS: [string, string][] = [
  ['inbox/bills', 'Inbox, supplier bills'], ['inbox/statements', 'Inbox, supplier statements'], ['inbox/customer-payments', 'Inbox, customer payments'],
  ['mailbox/', 'Emails'], ['contracts/', 'Contracts and quotations'], ['stores/', 'Stores'], ['quality/', 'Quality'], ['planning/', 'Planning'],
  ['statements/', 'Pinnacle papers'], ['customer-files/', 'Apex Motors papers'], ['erp/', 'ERP exports'], ['bank/', 'Bank'], ['gst/', 'GST'], ['try-these/', 'Sample bills to try'],
];

export function Documents({ path }: { path: string }) {
  const { run, state } = useApp();
  const [files, setFiles] = useState<{ path: string; name: string }[]>([]);
  const [over, setOver] = useState(false), [zoom, setZoom] = useState(1);
  const input = useRef<HTMLInputElement>(null);
  const load = useCallback(() => { get<typeof files>('/api/files').then(setFiles).catch(() => {}); }, []);
  useEffect(load, [load]);
  useChanges(load);
  const add = (list: FileList | null) => run(async () => { for (const f of list ?? []) await post(`upload?name=${encodeURIComponent(f.name)}`, f); load(); }, 'Added to the inbox. The agent picks it up from there.');
  const open = files.find((f) => f.path === path)?.path ?? '';
  const item = state.items.find((i) => i.file === open);
  return (
    <div className="fold">
      <div className="fl1">
        <h1>Documents</h1><p className="so">These are the real files in the data folder. The agent reads the same ones.</p>
        <label className={`drop ${over ? 'ov' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }}>
          <b>Drop a supplier bill here</b><span>JPG, PNG or PDF</span><input ref={input} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf" aria-label="Add a supplier bill" onChange={(e) => { void add(e.target.files); e.target.value = ''; }} /></label>
        <button className="lk" onClick={() => run(() => post('sample-bill'), 'A new bill arrived in the inbox folder.')}>Or send a sample bill</button>
        {FOLDERS.map(([dir, name]) => { const list = files.filter((f) => f.path.startsWith(dir)); return list.length > 0 && <div key={dir}><h2>{name}</h2><ul>{list.map((f) => <li key={f.path}><button title={f.path} aria-current={f.path === open || undefined} onClick={() => { location.hash = `#/documents/${encodeURIComponent(f.path)}`; }}>{f.name}</button></li>)}</ul></div>; })}
      </div>
      <section className="dv">
        {open ? <><div className="ds"><span>data/{open}{item && <> · <a href={`#/case/${encodeURIComponent(item.id)}`}>open the case</a></>}</span>{/\.(jpe?g|png|webp)$/i.test(open) && <span className="zm"><button aria-label="Smaller" onClick={() => setZoom(Math.max(0.5, zoom - 0.2))}>−</button><button aria-label="Larger" onClick={() => setZoom(Math.min(2.4, zoom + 0.2))}>+</button></span>}</div><Paper file={open} zoom={zoom * 0.8} /></> : <div className="pap"><p className="so" style={{ textAlign: 'center', marginTop: '30vh' }}>Pick a file to read it.</p></div>}
      </section>
    </div>
  );
}
