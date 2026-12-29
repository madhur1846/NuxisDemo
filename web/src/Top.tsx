// The two choices in the top bar: which agent, and who does the reading.
import { TEAM } from '../../shared/team.ts';
import { STEAM } from '../../shared/sales.ts';
import { useState } from 'react';
import type { Engine, Job } from '../../shared/types.ts';
import { JOB_KEYS, JOBS, post, useApp } from './api.ts';
import { Box, Picker } from './ui.tsx';

export type Choice = Job | 'employee' | 'sales';
export function AgentPicker({ pick, employee = false, selling = false, forYou = 0, toSell = 0 }: { pick: (j: Choice) => void; employee?: boolean; selling?: boolean; forYou?: number; toSell?: number }) {
  const { state, job } = useApp();
  const options = JOB_KEYS.map((k, n) => { const l = state.items.filter((i) => i.job === k), w = l.filter((i) => i.status === 'needs_you').length; return { key: k as Choice, name: JOBS[k].name, icon: k as string, more: `${l.length} items${w ? `, ${w} for approval` : ''}`, head: n ? undefined : 'AI agents' }; });
  return <Picker<Choice> label="Agent" value={selling ? 'sales' : employee ? 'employee' : job} onChange={pick} options={[...options, { key: 'employee', name: 'AI Purchase Executive', icon: 'brain', more: forYou ? `${forYou} for approval` : `A team of ${TEAM.length} agents`, head: 'AI employees' }, { key: 'sales', name: 'AI Sales Executive', icon: 'mail', more: toSell ? `${toSell} for approval` : `A team of ${STEAM.length} agents` }]} />;
}

const ENGINES: { key: Engine; name: string; help: string }[] = [
  { key: 'saved', name: 'Demo', help: 'Demo answers, prepared before on the same files.' },
  { key: 'qwen', name: 'Qwen', help: 'Runs on this computer, for testing.' },
  { key: 'claude', name: 'Claude', help: 'Claude reads the files live.' },
];

/** Dark in the top bar, and the same choice in light on the AI control page. */
export function EnginePicker({ light = false }: { light?: boolean }) {
  const { state, me, run } = useApp();
  const { ai } = state;
  const [asking, setAsking] = useState(false);
  const close = () => setAsking(false);
  const choose = (engine: Engine, done: string) => run(() => post('engine', { user: me.id, engine }), done);
  const click = (k: Engine) => {
    if (k === ai.engine) return;
    if (k === 'claude') return setAsking(true);
    void choose(k, k === 'saved' ? 'Demo answers.' : 'Qwen is starting on this computer.');
  };
  const starting = ai.engine === 'qwen' && ai.qwen !== 'ready';
  return (
    <>
      <div className={light ? 'seg' : 'eng'} role="group" aria-label="Who does the reading">{ENGINES.map((e) => <button key={e.key} title={e.help} aria-pressed={ai.engine === e.key} onClick={() => click(e.key)}>{e.key === 'qwen' && starting && <i className="sp1" />}{e.name}</button>)}</div>
      {asking && <Box close={close}>
        {ai.hasKey ? <>
          <h1>Use Claude from now on?</h1>
          <p className="so">Claude then reads the papers live and answers the questions. It needs the internet.</p>
          <div className="ac"><button className="b p" onClick={() => { close(); void choose('claude', 'Claude is on.'); }}>Use Claude</button><button className="b" onClick={close}>Cancel</button></div>
        </> : <>
          <h1>Claude needs an API key</h1>
          <p className="so">Paste your key after ANTHROPIC_API_KEY= in the .env file and start the demo again.</p>
          <div className="ac"><button className="b" onClick={close}>Close</button></div>
        </>}
      </Box>}
    </>
  );
}
