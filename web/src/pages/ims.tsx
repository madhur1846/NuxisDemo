// GST IMS: what the agent suggests for each bill on the GST portal, before the month's GSTR-2B is made.
import { useState } from 'react';
import type { ImsRow, Item } from '../../../shared/types.ts';
import { day, href, inr, useApp } from '../api.ts';
import { Tabs } from '../ui.tsx';

type Say = ImsRow['say'];
type Part = 'all' | 'Reject' | 'Keep pending' | 'Accept' | 'Not in IMS' | 'open';
const PARTS: [Part, string][] = [['all', 'All'], ['Reject', 'Reject'], ['Keep pending', 'Keep pending'], ['Accept', 'Accept'], ['Not in IMS', 'Not in IMS'], ['open', 'Not checked yet']];
const RANK: Say[] = ['Reject', 'Keep pending', 'Not in IMS', 'Accept', ''];
const CLS: Record<Say, string> = { Reject: 'failed', 'Keep pending': 'needs', 'Not in IMS': 'wait', Accept: 'fin', '': 'off' };

/** GSTR-2B for a month is made on the 14th of the next month. */
function deadline(today: string) {
  const [y, m, d] = today.split('-').map(Number), end = new Date(y, m, 14);
  return { date: end, days: Math.round((end.getTime() - new Date(y, m - 1, d).getTime()) / 864e5) };
}
const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;

export function Ims() {
  const { state, items, say } = useApp();
  const [part, setPart] = useState<Part>('all');
  const rows = items.flatMap((item) => { const r = state.ims.find((x) => x.id === item.id); return r ? [{ ...r, item }] : []; }).sort((a, b) => RANK.indexOf(a.say) - RANK.indexOf(b.say) || b.gst - a.gst);
  const is = (p: Part) => rows.filter((r) => p === 'all' || (p === 'open' ? !r.say : r.say === p));
  const sum = (l: ImsRow[]) => l.reduce((a, r) => a + r.gst, 0), wrong = [...is('Reject'), ...is('Keep pending')], shown = is(part), end = deadline(state.company.today);
  const status = (r: ImsRow & { item: Item }) => !r.say ? '' : r.say === 'Not in IMS' ? 'Supplier has to act' : r.listed ? 'On the tax team’s list' : r.item.status === 'waiting' ? 'Waiting for reply' : r.item.status === 'done' ? 'Suggested' : 'Approval required';
  const save = () => {
    const text = [['Supplier', 'Bill', 'Bill date', 'GST credit', 'Suggested in IMS', 'Why', 'Status'], ...rows.filter((r) => r.say).map((r) => [r.item.party, r.item.ref, r.date, r.gst, r.say, r.why, status(r)])];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text.map((l) => l.map(cell).join(',')).join('\n')], { type: 'text/csv' })); a.download = 'GST IMS list.csv'; a.click(); URL.revokeObjectURL(a.href);
    say('The list is saved in your downloads.');
  };
  const last = end.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return (
    <>
      <div className="hd" style={{ marginBottom: 0 }}>
        <div><h1 className="lead">GST IMS</h1><p className="sub">For each bill on hold, the agent suggests what the tax team should answer on the GST portal. If nobody answers by {last}, the portal counts the bill as accepted.</p></div>
        <div className="ac"><button className="b" disabled={!rows.some((r) => r.say)} onClick={save}>Download the list</button></div>
      </div>
      <section className="job1">
        <dl><div><dt>Days left, to {last}</dt><dd>{end.days}</dd></div><div><dt>GST on these bills</dt><dd>{inr(sum(rows))}</dd></div><div><dt>Do not take this credit yet</dt><dd>{inr(sum(wrong))}</dd></div><div><dt>Credit is fine</dt><dd>{inr(sum(is('Accept')))}</dd></div>{is('Not in IMS').length > 0 && <div><dt>Not reported by the supplier</dt><dd>{inr(sum(is('Not in IMS')))}</dd></div>}</dl>
      </section>
      <section className="cos">
        <h2>Bill by bill</h2>
        <Tabs value={part} onChange={setPart} tabs={PARTS.filter(([k]) => k === 'all' || k === part || is(k).length).map(([k, name]) => [k, name, is(k).length])} />
        <div className="tw"><table className="t rows firms">
          <colgroup><col style={{ width: '24%' }} /><col style={{ width: 176 }} /><col style={{ width: 118 }} /><col style={{ width: 130 }} /><col /></colgroup>
          <thead><tr><th>Bill</th><th>Answer in IMS<small>suggested</small></th><th>Bill date</th><th className="n">GST credit<small>on this bill</small></th><th>Why</th></tr></thead>
          <tbody>{shown.map((r) => <tr key={r.id} onClick={() => { location.hash = href(r.id); }}>
            <td><a className="nm" href={href(r.id)} onClick={(e) => e.stopPropagation()}>{r.item.ref}</a><small>{r.item.party}</small></td>
            <td><span className={`s ${CLS[r.say]}`}>{r.say || 'Not checked yet'}</span><small className="fr">{status(r)}</small></td>
            <td className="nw">{day(r.date)}</td>
            <td className="n">{inr(r.gst)}</td>
            <td>{r.why || <span className="so">{r.item.reason}</span>}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
      <p className="so" style={{ marginTop: 14 }}>The tax team decides and answers on the GST portal. The agent does not log in there. A sample file stands in for the portal in the demo.</p>
    </>
  );
}
