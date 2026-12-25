// The five agents behind the AI Purchase Executive. The page of an agent says only what it did, and shows each step exactly.
import { useState } from 'react';
import { TEAM } from '../../../shared/team.ts';
import type { Work } from '../../../shared/purchase.ts';
import { Icon } from '../ui.tsx';
import { d1, dayName, useP } from './kit.tsx';
import { StepView } from './Steps.tsx';

export const agentHref = (key: string) => `#/p/agent/${key}`;
export const member = (role: string) => TEAM.find((m) => m.role === role);

/** Who works on this scene, and who gave it. */
export function By({ w, role, from }: { w: Work; role: string; from?: string }) {
  const p = useP(), m = member(role), h = from ? [...p.hands].reverse().find((x) => x.work === w.id && x.to === role && x.from === from) : undefined;
  if (!m) return null;
  return <p className="px-by"><a href={agentHref(m.key)}><i><Icon name={m.icon} size={15} /></i>{m.role}</a>{h && <span>got this from the {h.from}: “{h.what}”</span>}</p>;
}

/** Right: everything this agent did, newest first. Left: the step that was clicked, exactly as it was done. */
export function AgentPage({ at }: { at: string }) {
  const p = useP(), m = TEAM.find((x) => x.key === at) ?? TEAM[0], [open, setOpen] = useState('');
  const did = p.work.flatMap((w) => w.steps.map((s, i) => ({ s, w, id: `${w.id}-${i}` })).filter(({ s }) => s.who === m.role)).reverse().sort((a, b) => b.s.day.localeCompare(a.s.day) || b.s.at.localeCompare(a.s.at)), days = [...new Set(did.map((x) => x.s.day))], now = did.find((x) => x.id === open) ?? did[0];
  return <div className="lx">
    <header><i className="lx-i"><Icon name={m.icon} size={18} /></i><h1>{m.role}</h1><span className="so">{m.goal}</span></header>
    <div className="lx-l"><div className="lx-s still" key={now?.id}>{now ? <StepView w={now.w} s={now.s} /> : <p className="px-big">Nothing yet. When it does something, you see it here.</p>}</div></div>
    <aside className="lx-r"><h2>What it did</h2>{days.map((d) => <section key={d}><h3>{dayName(d)}, {d1(d)}</h3><ol className="lx-steps">{did.filter((x) => x.s.day === d).map((x) => <li key={x.id}><button aria-pressed={x.id === now?.id} onClick={() => setOpen(x.id)}><small>{x.s.at}</small><span>{x.s.text.replace(/\.$/, '')}<small>{x.w.title}</small></span></button></li>)}</ol></section>)}</aside>
  </div>;
}
