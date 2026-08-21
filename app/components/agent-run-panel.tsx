import type { AgentRun } from '../../lib/agent-run';

function formatDuration(milliseconds: number) {
  if (milliseconds < 1000) return `${milliseconds}ms`;
  return `${(milliseconds / 1000).toFixed(1)}s`;
}

export function AgentRunPanel({ run }: { run: AgentRun }) {
  const online = run.engine === 'ai';
  return (
    <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#1f4f45]">Agent run report</p><h3 className="mt-1 text-lg font-semibold">本次方案是怎么生成的</h3><p className="mt-2 text-xs leading-5 text-black/42">展示可审计的运行事件，不展示或伪造模型的隐藏思考过程。</p></div>
        <div className="flex flex-wrap gap-2"><span className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${online ? 'bg-[#dfece5] text-[#1f4f45]' : 'bg-[#fff0e7] text-[#a44d28]'}`}>{online ? '真实模型生成' : '离线规则生成'}</span><span className="rounded-full bg-[#f2eee5] px-3 py-1.5 text-[11px] text-black/48">{formatDuration(run.durationMs)}</span></div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-5">{run.stages.map((stage, index) => <div key={`${stage.id}-${index}`} className={`rounded-2xl border p-4 ${stage.status === 'fallback' ? 'border-[#c4663d]/15 bg-[#fffaf6]' : 'border-black/6 bg-[#faf9f6]'}`}><div className="flex items-center justify-between"><span className={`grid h-7 w-7 place-items-center rounded-full text-[10px] font-semibold ${stage.status === 'fallback' ? 'bg-[#fff0e7] text-[#a44d28]' : 'bg-[#edf3ef] text-[#1f4f45]'}`}>{String(index + 1).padStart(2, '0')}</span><span className="text-[9px] uppercase tracking-[0.08em] text-black/30">{stage.status === 'fallback' ? 'Fallback' : 'Done'}</span></div><h4 className="mt-3 text-xs font-semibold">{stage.label}</h4><p className="mt-2 text-[11px] leading-5 text-black/45">{stage.detail}</p></div>)}</div>

      <div className="mt-4 grid gap-3 rounded-2xl bg-[#22211f] p-4 text-white md:grid-cols-[1fr_auto] md:items-center"><div><span className="text-[10px] uppercase tracking-[0.1em] text-white/35">Engine / model</span><p className="mt-1 text-xs font-medium text-white/75">{run.model}</p>{run.fallbackReason && <p className="mt-2 text-[11px] leading-5 text-[#dda07c]">降级原因：{run.fallbackReason}</p>}</div><span className="text-[10px] text-white/30">Run {run.id.slice(0, 8)}</span></div>
    </section>
  );
}
