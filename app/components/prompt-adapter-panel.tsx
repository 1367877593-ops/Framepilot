'use client';

import { useMemo, useState } from 'react';
import {
  adaptPlanPrompts,
  buildAdaptedPromptText,
  type PromptTarget,
} from '../../lib/prompt-adapters';
import type { StoryboardPlan } from '../../lib/storyboard';

const targets: { id: PromptTarget; label: string; sublabel: string }[] = [
  { id: 'jimeng', label: '即梦', sublabel: '中文分层' },
  { id: 'kling', label: '可灵', sublabel: '主体运动公式' },
  { id: 'runway', label: 'Runway', sublabel: '运动优先' },
];

export function PromptAdapterPanel({
  plan,
  onCopy,
}: {
  plan: StoryboardPlan;
  onCopy: (value: string, label: string) => void | Promise<void>;
}) {
  const [target, setTarget] = useState<PromptTarget>('jimeng');
  const result = useMemo(() => adaptPlanPrompts(plan, target), [plan, target]);

  return (
    <div className="space-y-5 p-5 md:p-8">
      <section className="rounded-[22px] bg-[#22211f] p-6 text-white md:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#dda07c]">Prompt adapter</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
          <div><h2 className="text-2xl font-semibold">一套分镜，适配三种生成工作流</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-white/50">保留导演意图，同时按照不同工具的 Prompt 习惯重组信息。先选平台，再逐镜复制或一次复制整包。</p></div>
          <button onClick={() => onCopy(buildAdaptedPromptText(result), `${result.label} Prompt 包`)} className="rounded-xl bg-[#dda07c] px-4 py-3 text-xs font-semibold text-[#22211f]">复制全部 Prompt</button>
        </div>
      </section>

      <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6">
        <div className="grid gap-3 md:grid-cols-3">{targets.map((item) => <button key={item.id} onClick={() => setTarget(item.id)} className={`rounded-2xl border p-4 text-left transition ${target === item.id ? 'border-[#1f4f45] bg-[#edf3ef]' : 'border-black/8 bg-[#faf9f6] hover:border-black/15'}`}><strong className="block text-sm">{item.label}</strong><span className="mt-1 block text-[11px] text-black/42">{item.sublabel}</span></button>)}</div>
        <div className="mt-5 rounded-2xl bg-[#faf9f6] p-4"><p className="text-sm font-semibold text-[#1f4f45]">{result.label} 适配原则</p><p className="mt-2 text-xs leading-5 text-black/55">{result.principle}</p><p className="mt-2 text-[11px] leading-5 text-[#a44d28]">边界：{result.caveat}</p></div>
      </section>

      <section className="space-y-4">{result.shots.map((shot, index) => <article key={shot.shotId} className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#c4663d]">Shot {String(index + 1).padStart(2, '0')}</span><h3 className="mt-1 font-semibold">{shot.title}</h3></div><div className="flex flex-wrap gap-2">{shot.settings.map((setting) => <span key={setting} className="rounded-full bg-[#f2eee5] px-2.5 py-1 text-[10px] text-black/48">{setting}</span>)}</div></div><div className="mt-5 grid gap-4 lg:grid-cols-2"><div className="rounded-2xl bg-[#faf9f6] p-4"><div className="flex items-center justify-between gap-3"><strong className="text-xs">图片 Prompt</strong><button onClick={() => onCopy(shot.imagePrompt, `镜头 ${index + 1} 图片 Prompt`)} className="text-[10px] font-semibold text-[#1f4f45]">复制</button></div><p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-black/58">{shot.imagePrompt}</p></div><div className="rounded-2xl bg-[#edf3ef] p-4"><div className="flex items-center justify-between gap-3"><strong className="text-xs text-[#1f4f45]">视频 Prompt</strong><button onClick={() => onCopy(shot.videoPrompt, `镜头 ${index + 1} 视频 Prompt`)} className="text-[10px] font-semibold text-[#1f4f45]">复制</button></div><p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-black/62">{shot.videoPrompt}</p></div></div>{shot.negativePrompt && <div className="mt-4 rounded-xl border border-black/6 px-4 py-3"><span className="text-[10px] font-semibold text-black/38">负面 Prompt</span><p className="mt-1 text-[11px] leading-5 text-black/50">{shot.negativePrompt}</p></div>}<p className="mt-4 text-[11px] leading-5 text-black/38">使用提示：{shot.note}</p></article>)}</section>
    </div>
  );
}
