// The side panel: questions about the work, on every page.
import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../../shared/types.ts';
import type { PState } from '../../shared/purchase.ts';
import { href, JOBS, post, useApp } from './api.ts';
import { Icon } from './ui.tsx';
import { planTold } from './purchase/Live.tsx';

/** Questions to start with on the pages of the AI Purchase Executive, for the moment the case is in. */
function buyingIdeas(p: PState | null, work?: string) {
  const w = p?.work.find((x) => x.id === work) ?? p?.work.find((x) => x.kind === 'rescue' && x.status !== 'done') ?? (p?.outside.next?.id === 'mail' ? undefined : p?.work.filter((x) => x.kind === 'rescue').at(-1));
  if (!w || w.kind !== 'rescue') return ['What are you waiting for?', 'Which agents are there?', 'What may it do alone?', 'What if nobody can help?'];
  if (!w.options.length || !planTold(w.id)) return ['What is the problem?', 'What did the supplier write?', 'Why does the ERP not show it?', 'What if nobody can help?'];
  const buy = w.ways[w.pick]?.chosen.find((c) => c.kind === 'other_source')?.supplier.split(' ')[0];
  return ['What is the problem?', buy ? `Why ${buy}?` : 'Why this plan?', 'What if nobody can help?', ...(buy && w.status === 'needs_you' ? [`What if ${buy} says no?`] : ['What happens next?']), 'How is the extra cost calculated?', 'Why does the ERP not show it?'];
}

export function Talk({ open, close, item, buying, selling = false, work }: { open: boolean; close: () => void; item?: string; /** True on the pages of the AI Sales Executive. */ selling?: boolean; /** Set on the pages of the AI Purchase Executive. */ buying?: PState | null; work?: string }) {
  const { state, me, job, plant, run } = useApp();
  const [log, setLog] = useState<ChatMessage[]>([]), [q, setQ] = useState(''), [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  const { engine, hasKey } = state.ai, live = engine !== 'saved';
  const about = state.items.find((i) => i.id === item);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [log, busy]);
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  const employee = buying !== undefined, place = selling ? 's' : employee ? 'p' : 'agents';
  useEffect(() => { setLog([]); }, [me.id, place, buying?.first]);

  const ask = async (question: string, withAi = live, again = false) => {
    if (busy || question.trim().length < 2) return;
    const before = log.filter((m) => m.known !== false).map(({ who, text }) => ({ who, text }));
    setQ(''); setBusy(true);
    setLog((l) => (again ? l.filter((m) => m.known !== false) : [...l, { who: 'me', text: question.trim() }]));
    await run(async () => { const a = await post<ChatMessage>(selling ? 's/ask' : employee ? 'p/ask' : 'ask', { question, user: me.id, ...(employee || selling ? { work } : { job, plant, item }), live: withAi, before: before.slice(-8) }); setLog((l) => [...l, a]); });
    setBusy(false);
  };
  if (!open) return null;
  const ideas = selling ? ['What is missing?', 'Why this castor?', 'How is the total calculated?', 'What if a vehicle pulls it?', 'When can we deliver?', 'Which old quotations are worth a message?'].filter((t) => !log.some((m) => m.text === t)) : employee ? buyingIdeas(buying, work).filter((t) => !log.some((m) => m.text === t)) : about ? ['Why is this here?', 'What is the next step?', 'Show me the proof'] : ['What needs my approval?', 'What is due first?', 'Which are the largest open items?', 'How much money can we ask back?', 'What may the agent do alone?'];
  return (
    <aside id="talk" aria-label="Ask AI">
      <header><div><h2>Ask AI</h2><small>{about ? `About ${about.kind === 'statement' ? about.party : about.ref}` : selling ? 'AI Sales Executive' : employee ? 'AI Purchase Executive' : JOBS[job].name}</small></div><button aria-label="Close" onClick={close}><Icon name="close" /></button></header>
      <div className="tl" aria-live="polite">
        {!log.length && <p className="so">{selling ? 'Ask anything about this enquiry, the castor, the price or the follow-up.' : employee ? 'Ask anything about this case, the plan, the suppliers or what the agents did.' : 'Ask anything about the bills, orders, suppliers or what the agent did.'}</p>}
        {log.map((m, i) => <div key={i} className={`tm ${m.who}`}>
          <p>{m.text}</p>
          {!!m.items?.length && <ul>{m.items.map((x) => <li key={x.id}><a href={x.to ?? href(x.id)}>{x.name}</a></li>)}</ul>}
          {m.known === false && hasKey && !live && <button className="b" onClick={() => ask(log[i - 1].text, true, true)}>Ask Claude</button>}
          {m.who === 'agent' && m.known !== false && m.by && <small>{{ ai: 'Answered by Claude', qwen: 'Answered by Qwen, for testing', data: 'From the records' }[m.by]}</small>}
        </div>)}
        {busy && <div className="tm agent"><i className="sp1" /></div>}
        <div ref={end} />
      </div>
      {(!log.length || ((employee || selling) && !busy)) && <div className="ti">{(log.length ? ideas.slice(0, 3) : ideas).map((t) => <button key={t} className="b" onClick={() => ask(t, false)}>{t}</button>)}</div>}
      <form onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
        <textarea ref={box} rows={2} value={q} placeholder="Type your question" aria-label="Your question" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void ask(q); } }} />
        <div className="ac">
          <small>{{ saved: 'Answers from the records.', qwen: 'Qwen answers.', claude: 'Claude answers.' }[engine]}</small>
          <button className="b p" disabled={busy || q.trim().length < 2}>Ask</button>
        </div>
      </form>
    </aside>
  );
}
