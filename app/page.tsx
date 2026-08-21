'use client';

import { useMemo, useState } from 'react';
import type { DirectorInput, Shot, StoryboardPlan } from '../lib/storyboard';

type ViewTab = 'overview' | 'shots' | 'evaluation';
type DirectorResponse = {
  plan?: StoryboardPlan;
  mode?: 'offline' | 'ai';
  note?: string;
  error?: string;
};

const initialInput: DirectorInput = {
  idea: '为一家新中式咖啡店制作一条 20 秒的小红书短片，希望安静、治愈、有电影感。',
  platform: '小红书',
  duration: 20,
  goal: '品牌展示',
  audience: '22—32 岁、关注生活方式与情绪价值的城市女性',
  style: '新中式、安静治愈、自然电影光、克制高级',
};

const tabs: { id: ViewTab; label: string; step: string }[] = [
  { id: 'overview', label: '创意概要', step: '01' },
  { id: 'shots', label: '分镜与 Prompt', step: '02' },
  { id: 'evaluation', label: '生成前评测', step: '03' },
];

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.08em] text-black/45">{children}</span>;
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  options: (string | number)[];
}) {
  return (
    <label>
      <FieldLabel>{label}</FieldLabel>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none transition focus:border-[#1f4f45]/50 focus:ring-4 focus:ring-[#1f4f45]/8"
      >
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
    </label>
  );
}

function ScoreRing({ score }: { score: number }) {
  return (
    <div
      className="relative grid h-28 w-28 shrink-0 place-items-center rounded-full"
      style={{ background: `conic-gradient(#c4663d ${score * 3.6}deg, #e7e4dc 0deg)` }}
      aria-label={`生成前评分 ${score} 分`}
    >
      <div className="grid h-[88px] w-[88px] place-items-center rounded-full bg-[#faf9f6] text-center">
        <div><strong className="text-3xl font-semibold tracking-[-0.05em]">{score}</strong><span className="text-xs text-black/35"> / 100</span><p className="mt-0.5 text-[10px] text-black/45">可执行性</p></div>
      </div>
    </div>
  );
}

function LoadingCanvas() {
  const stages = ['理解创作 Brief', '拆解镜头节奏', '编译双层 Prompt', '执行硬规则检查'];
  return (
    <div className="grid min-h-[620px] place-items-center bg-[#22211f] px-8 text-white">
      <div className="w-full max-w-lg">
        <div className="mb-8 flex items-center gap-4">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#c4663d] text-sm font-bold">AI</span>
          <div><p className="text-xs uppercase tracking-[0.14em] text-[#dda07c]">Director agent</p><h2 className="mt-1 text-2xl font-semibold">正在搭建你的导演方案</h2></div>
        </div>
        <div className="space-y-3">
          {stages.map((stage, index) => (
            <div key={stage} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <span className={`grid h-8 w-8 place-items-center rounded-full text-xs ${index === 0 ? 'bg-[#edf3ef] text-[#1f4f45]' : 'bg-white/8 text-white/45'}`}>{String(index + 1).padStart(2, '0')}</span>
              <span className={index === 0 ? 'text-sm' : 'text-sm text-white/45'}>{stage}</span>
              {index === 0 && <span className="ml-auto h-2 w-2 animate-pulse rounded-full bg-[#dda07c]" />}
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-xs text-white/35">本阶段不消耗任何视频生成额度</p>
      </div>
    </div>
  );
}

function EmptyCanvas() {
  return (
    <div className="grid min-h-[620px] place-items-center bg-[#22211f] px-8 text-center text-white">
      <div className="max-w-md">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-white/12 bg-white/5 text-xl">01</div>
        <h2 className="mt-6 text-2xl font-semibold tracking-[-0.04em]">从一份真实 Brief 开始</h2>
        <p className="mt-3 text-sm leading-6 text-white/45">Agent 将创意策划、分镜拆解、Prompt 编译与生成前质量检查串成一个完整闭环。</p>
        <div className="mt-8 grid grid-cols-3 gap-2 text-[11px] text-white/50">
          {['需求遵循', '镜头可执行', '风险可解释'].map((item) => <span key={item} className="rounded-xl border border-white/10 px-2 py-3">{item}</span>)}
        </div>
      </div>
    </div>
  );
}

function Overview({ plan, onNext }: { plan: StoryboardPlan; onNext: () => void }) {
  return (
    <div className="space-y-6 p-5 md:p-8">
      <section className="grid gap-6 rounded-[22px] bg-[#f2eee5] p-5 md:grid-cols-[1fr_auto] md:p-7">
        <div>
          <div className="flex flex-wrap gap-2 text-[11px] font-medium">
            <span className="rounded-full bg-white/80 px-3 py-1.5 text-[#1f4f45]">创意已收敛</span>
            <span className="rounded-full bg-white/80 px-3 py-1.5 text-black/45">{plan.shots.length} 个镜头</span>
            <span className="rounded-full bg-white/80 px-3 py-1.5 text-black/45">总时长 {plan.shots.reduce((sum, shot) => sum + shot.duration, 0)} 秒</span>
          </div>
          <h2 className="mt-5 text-3xl font-semibold tracking-[-0.055em] md:text-4xl">{plan.title}</h2>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-black/55">{plan.logline}</p>
        </div>
        <ScoreRing score={plan.evaluation.totalScore} />
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          ['创意切口', plan.creativeAngle],
          ['开场钩子', plan.hook],
          ['节奏结构', plan.structure],
        ].map(([title, body], index) => (
          <article key={title} className="rounded-[20px] border border-black/8 bg-white p-5">
            <span className="text-xs font-semibold text-[#c4663d]">0{index + 1}</span>
            <h3 className="mt-4 text-sm font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-black/50">{body}</p>
          </article>
        ))}
      </div>

      <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#1f4f45]">Style bible</p><h3 className="mt-1 text-lg font-semibold">全局视觉一致性锁</h3></div><span className="rounded-full bg-[#edf3ef] px-3 py-1.5 text-[11px] text-[#1f4f45]">自动继承到全部镜头</span></div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {[['色彩', plan.styleBible.palette], ['光线', plan.styleBible.lighting], ['质感', plan.styleBible.texture]].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-[#faf9f6] p-4"><p className="text-[11px] font-semibold text-black/35">{label}</p><p className="mt-2 text-sm leading-6 text-black/60">{value}</p></div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">{plan.styleBible.consistencyLocks.map((lock) => <span key={lock} className="rounded-full border border-black/8 px-3 py-1.5 text-xs text-black/50">锁定 · {lock}</span>)}</div>
      </section>

      <div className="flex justify-end"><button onClick={onNext} className="rounded-xl bg-[#1f4f45] px-5 py-3 text-sm font-semibold text-white">查看完整分镜 →</button></div>
    </div>
  );
}

function ShotCard({
  shot,
  index,
  selected,
  onSelect,
  onChange,
  onCopy,
}: {
  shot: Shot;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onChange: (field: keyof Shot, value: string) => void;
  onCopy: (value: string, label: string) => void;
}) {
  return (
    <article className={`overflow-hidden rounded-[22px] border bg-white transition ${selected ? 'border-[#1f4f45]/50 shadow-[0_14px_34px_rgba(31,79,69,.1)]' : 'border-black/8'}`}>
      <button onClick={onSelect} className="grid w-full text-left md:grid-cols-[128px_minmax(0,1fr)_auto]">
        <div className={`grid min-h-28 place-items-center p-4 text-center ${index % 2 === 0 ? 'bg-[#e9e3d8]' : 'bg-[#dfe8e3]'}`}>
          <div><span className="text-3xl font-semibold tracking-[-0.07em] text-[#1f4f45]/75">{String(index + 1).padStart(2, '0')}</span><p className="mt-1 text-[10px] uppercase tracking-[0.12em] text-black/35">{shot.framing}</p></div>
        </div>
        <div className="p-4 md:p-5">
          <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{shot.title}</h3><span className="rounded-full bg-[#f2eee5] px-2.5 py-1 text-[10px] text-black/45">{shot.duration} 秒</span><span className={`rounded-full px-2.5 py-1 text-[10px] ${shot.riskLevel === '中' ? 'bg-[#fff0e7] text-[#a44d28]' : 'bg-[#edf3ef] text-[#1f4f45]'}`}>{shot.riskLevel}风险</span></div>
          <p className="mt-2 text-sm leading-6 text-black/55">{shot.visual}</p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-black/38"><span>{shot.camera}</span><span>{shot.generationMethod}</span><span>可执行性 {shot.score}</span></div>
        </div>
        <div className="grid place-items-center px-5 text-black/30">{selected ? '−' : '+'}</div>
      </button>

      {selected && (
        <div className="border-t border-black/7 bg-[#faf9f6] p-4 md:p-5">
          <div className="grid gap-4 md:grid-cols-2">
            <label><FieldLabel>画面描述 · 可编辑</FieldLabel><textarea value={shot.visual} onChange={(event) => onChange('visual', event.target.value)} className="min-h-24 w-full resize-y rounded-xl border border-black/10 bg-white p-3 text-sm leading-6 outline-none focus:border-[#1f4f45]/50" /></label>
            <label><FieldLabel>主体动作 · 可编辑</FieldLabel><textarea value={shot.action} onChange={(event) => onChange('action', event.target.value)} className="min-h-24 w-full resize-y rounded-xl border border-black/10 bg-white p-3 text-sm leading-6 outline-none focus:border-[#1f4f45]/50" /></label>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-black/8 bg-white p-4"><div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold text-[#1f4f45]">图片 Prompt</p><button onClick={() => onCopy(shot.imagePrompt, '图片 Prompt')} className="text-[11px] text-black/40 hover:text-black">复制</button></div><textarea value={shot.imagePrompt} onChange={(event) => onChange('imagePrompt', event.target.value)} className="mt-3 min-h-32 w-full resize-y bg-transparent text-xs leading-6 text-black/55 outline-none" /></div>
            <div className="rounded-2xl border border-[#c4663d]/15 bg-[#fffaf6] p-4"><div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold text-[#c4663d]">视频 Prompt</p><button onClick={() => onCopy(shot.videoPrompt, '视频 Prompt')} className="text-[11px] text-black/40 hover:text-black">复制</button></div><textarea value={shot.videoPrompt} onChange={(event) => onChange('videoPrompt', event.target.value)} className="mt-3 min-h-32 w-full resize-y bg-transparent text-xs leading-6 text-black/55 outline-none" /></div>
          </div>
          <div className="mt-4 rounded-xl border border-black/7 bg-white px-4 py-3 text-xs leading-5 text-black/45"><strong className="mr-2 text-black/60">负面约束</strong>{shot.negativePrompt}</div>
          {shot.issues.length > 0 && <div className="mt-3 rounded-xl bg-[#fff0e7] px-4 py-3 text-xs leading-5 text-[#8f4528]">生成风险：{shot.issues.join('；')}</div>}
        </div>
      )}
    </article>
  );
}

function Evaluation({ plan }: { plan: StoryboardPlan }) {
  return (
    <div className="space-y-6 p-5 md:p-8">
      <section className="grid gap-6 rounded-[22px] bg-[#22211f] p-6 text-white md:grid-cols-[auto_1fr] md:items-center md:p-8">
        <ScoreRing score={plan.evaluation.totalScore} />
        <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#dda07c]">Pre-generation review</p><h2 className="mt-2 text-2xl font-semibold">方案已通过生成前评测</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-white/50">{plan.evaluation.verdict}</p></div>
      </section>

      <section className="grid gap-6 rounded-[22px] border border-black/8 bg-white p-5 md:grid-cols-2 md:p-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#1f4f45]">评分维度</p><div className="mt-5 space-y-4">{plan.evaluation.dimensions.map((dimension) => <div key={dimension.name}><div className="flex justify-between text-xs"><span className="text-black/55">{dimension.name}</span><span className="font-semibold">{dimension.score} / {dimension.max}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-[#ece9e2]"><div className="h-full rounded-full bg-[#1f4f45]" style={{ width: `${(dimension.score / dimension.max) * 100}%` }} /></div></div>)}</div></div>
        <div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#1f4f45]">硬规则检查</p><div className="mt-5 space-y-3">{plan.evaluation.hardChecks.map((check) => <div key={check.label} className="flex gap-3 rounded-xl bg-[#faf9f6] p-3"><span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] ${check.passed ? 'bg-[#dfece5] text-[#1f4f45]' : 'bg-[#fff0e7] text-[#a44d28]'}`}>{check.passed ? '✓' : '!'}</span><div><p className="text-xs font-semibold">{check.label}</p><p className="mt-1 text-[11px] leading-5 text-black/45">{check.detail}</p></div></div>)}</div></div>
      </section>

      <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6"><div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#c4663d]">Risk notes</p><h3 className="mt-1 text-lg font-semibold">在花视频额度前，先处理这些风险</h3></div><span className="rounded-full bg-[#fff0e7] px-3 py-1.5 text-[11px] text-[#a44d28]">{plan.evaluation.risks.length} 项</span></div><div className="mt-5 grid gap-3 md:grid-cols-2">{plan.evaluation.risks.map((risk) => <article key={risk.title} className="rounded-2xl bg-[#faf9f6] p-4"><span className="text-[10px] font-semibold text-[#c4663d]">{risk.level}风险</span><h4 className="mt-2 text-sm font-semibold">{risk.title}</h4><p className="mt-2 text-xs leading-6 text-black/50">{risk.advice}</p></article>)}</div></section>

      <div className="rounded-2xl border border-dashed border-black/15 bg-[#f5f4ef] p-5 text-center"><p className="text-sm font-semibold">生成后效果尚未评估</p><p className="mt-1 text-xs leading-5 text-black/45">真实视频上传后，才能继续判断主体稳定性、动作完成度、物理合理性与画面闪烁。</p></div>
    </div>
  );
}

export default function Home() {
  const [form, setForm] = useState<DirectorInput>(initialInput);
  const [plan, setPlan] = useState<StoryboardPlan | null>(null);
  const [tab, setTab] = useState<ViewTab>('overview');
  const [selectedShot, setSelectedShot] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'offline' | 'ai' | null>(null);
  const [note, setNote] = useState('');
  const [toast, setToast] = useState('');

  const totalDuration = useMemo(() => plan?.shots.reduce((sum, shot) => sum + shot.duration, 0) ?? 0, [plan]);

  const updateForm = <K extends keyof DirectorInput>(key: K, value: DirectorInput[K]) => setForm((current) => ({ ...current, [key]: value }));

  const generate = async () => {
    setLoading(true);
    setError('');
    setTab('overview');
    const started = Date.now();
    try {
      const response = await fetch('/api/director', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const data = (await response.json()) as DirectorResponse;
      if (!response.ok) throw new Error(data.error ?? 'Agent 暂时无法生成方案。');
      if (!data.plan || !data.mode) throw new Error('Agent 返回了不完整的分镜方案。');
      const remaining = Math.max(0, 900 - (Date.now() - started));
      await new Promise((resolve) => setTimeout(resolve, remaining));
      setPlan(data.plan);
      setMode(data.mode);
      setNote(data.note ?? '');
      setSelectedShot(data.plan.shots[0]?.id ?? null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '生成失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  };

  const updateShot = (id: string, field: keyof Shot, value: string) => {
    setPlan((current) => current ? { ...current, shots: current.shots.map((shot) => shot.id === id ? { ...shot, [field]: value } : shot) } : current);
  };

  const copyText = async (value: string, label: string) => {
    await navigator.clipboard.writeText(value);
    setToast(`${label} 已复制`);
    window.setTimeout(() => setToast(''), 1800);
  };

  const exportPlan = () => {
    if (!plan) return;
    const body = [`# ${plan.title}`, '', plan.logline, '', `生成前评分：${plan.evaluation.totalScore}/100`, '', ...plan.shots.flatMap((shot, index) => [`## 镜头 ${index + 1}｜${shot.title}｜${shot.duration}秒`, '', `画面：${shot.visual}`, `动作：${shot.action}`, `运镜：${shot.camera}`, `旁白：${shot.voiceover}`, '', `图片 Prompt：${shot.imagePrompt}`, '', `视频 Prompt：${shot.videoPrompt}`, ''])].join('\n');
    const url = URL.createObjectURL(new Blob([body], { type: 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${plan.title}-分镜制作单.md`;
    anchor.click();
    URL.revokeObjectURL(url);
    setToast('制作单已导出');
  };

  return (
    <main className="min-h-screen bg-[#f5f4ef] text-[#22211f]">
      <header className="sticky top-0 z-30 border-b border-black/8 bg-[#f5f4ef]/92 px-5 py-3 backdrop-blur-xl md:px-8">
        <div className="mx-auto flex max-w-[1540px] items-center justify-between gap-4">
          <div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#1f4f45] text-sm font-bold text-white">镜</span><div><p className="text-[15px] font-semibold tracking-tight">镜策 FramePilot</p><p className="text-[10px] text-black/40">AI 短视频分镜导演</p></div></div>
          <div className="hidden items-center gap-2 md:flex"><span className="rounded-full border border-black/8 bg-white px-3 py-1.5 text-[11px] text-black/45">不消耗视频额度</span>{mode && <span className={`rounded-full px-3 py-1.5 text-[11px] ${mode === 'ai' ? 'bg-[#dfece5] text-[#1f4f45]' : 'bg-[#eeeae1] text-black/45'}`}>{mode === 'ai' ? 'AI Agent 在线' : '离线导演引擎'}</span>}</div>
          <button onClick={exportPlan} disabled={!plan} className="rounded-xl border border-black/10 bg-white px-4 py-2 text-xs font-semibold transition hover:border-black/20 disabled:cursor-not-allowed disabled:opacity-35">导出制作单</button>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1540px] gap-5 p-4 md:p-6 xl:grid-cols-[370px_minmax(0,1fr)] xl:p-8">
        <aside className="self-start rounded-[24px] border border-black/8 bg-white p-5 shadow-[0_18px_50px_rgba(45,43,35,0.05)] xl:sticky xl:top-[88px]">
          <div className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#c4663d]">创作 Brief</p><h1 className="mt-2 text-2xl font-semibold tracking-[-0.045em]">把想法交给导演 Agent</h1></div><span className="rounded-full bg-[#edf3ef] px-2.5 py-1 text-[10px] font-medium text-[#1f4f45]">MVP</span></div>
          <p className="mt-2 text-xs leading-5 text-black/42">先验证脚本、镜头和 Prompt 是否可执行，再决定把额度花在哪些镜头上。</p>

          <label className="mt-5 block"><FieldLabel>你想拍什么？</FieldLabel><textarea value={form.idea} onChange={(event) => updateForm('idea', event.target.value)} className="min-h-32 w-full resize-y rounded-2xl border border-black/10 bg-[#faf9f6] p-4 text-sm leading-6 outline-none transition focus:border-[#1f4f45]/50 focus:ring-4 focus:ring-[#1f4f45]/8" /></label>
          <div className="mt-4 grid grid-cols-2 gap-3"><SelectField label="发布平台" value={form.platform} options={['小红书', '抖音', 'TikTok']} onChange={(value) => updateForm('platform', value as DirectorInput['platform'])} /><SelectField label="目标时长" value={`${form.duration} 秒`} options={['15 秒', '20 秒', '30 秒']} onChange={(value) => updateForm('duration', Number(value.replace(' 秒', '')))} /></div>
          <div className="mt-4"><SelectField label="创作目标" value={form.goal} options={['种草转化', '品牌展示', '知识分享', '故事表达']} onChange={(value) => updateForm('goal', value as DirectorInput['goal'])} /></div>
          <label className="mt-4 block"><FieldLabel>目标观众</FieldLabel><input value={form.audience} onChange={(event) => updateForm('audience', event.target.value)} className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
          <label className="mt-4 block"><FieldLabel>视觉风格</FieldLabel><input value={form.style} onChange={(event) => updateForm('style', event.target.value)} className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
          {error && <p role="alert" className="mt-4 rounded-xl bg-[#fff0e7] px-3 py-2.5 text-xs leading-5 text-[#8f4528]">{error}</p>}
          <button onClick={generate} disabled={loading || form.idea.trim().length < 10} className="mt-5 w-full rounded-2xl bg-[#1f4f45] px-4 py-3.5 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(31,79,69,0.22)] transition hover:bg-[#183f37] disabled:cursor-not-allowed disabled:opacity-45">{loading ? '导演 Agent 工作中…' : plan ? '重新生成方案' : '生成创意与分镜'}</button>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[10px] text-black/38">{[['1', '需求理解'], ['2', '镜头拆解'], ['3', '风险评测']].map(([step, label]) => <div key={step} className="rounded-xl bg-[#f5f4ef] px-1 py-2.5"><strong className="mr-1 text-[#1f4f45]">{step}</strong>{label}</div>)}</div>
          {note && <p className="mt-4 border-t border-black/7 pt-4 text-[11px] leading-5 text-black/38">{note}</p>}
        </aside>

        <section className="min-w-0 overflow-hidden rounded-[24px] border border-black/8 bg-white shadow-[0_18px_60px_rgba(35,33,31,0.07)]">
          {loading ? <LoadingCanvas /> : !plan ? <EmptyCanvas /> : (
            <>
              <div className="bg-[#22211f] px-4 pt-5 text-white md:px-7 md:pt-6">
                <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#dda07c]">Director canvas</p><h2 className="mt-1 text-xl font-semibold">{plan.title}</h2></div><div className="flex gap-3 pb-1 text-[11px] text-white/40"><span>{plan.shots.length} 镜头</span><span>{totalDuration} 秒</span><span>{plan.evaluation.totalScore} 分</span></div></div>
                <nav className="mt-6 flex gap-1 overflow-x-auto" aria-label="方案视图">{tabs.map((item) => <button key={item.id} onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-3 py-3 text-xs transition md:px-4 ${tab === item.id ? 'border-[#dda07c] text-white' : 'border-transparent text-white/40 hover:text-white/70'}`}><span className="mr-2 text-[10px]">{item.step}</span>{item.label}</button>)}</nav>
              </div>
              <div className="bg-[#faf9f6]">
                {tab === 'overview' && <Overview plan={plan} onNext={() => setTab('shots')} />}
                {tab === 'shots' && <div className="space-y-3 p-4 md:p-7"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold text-[#1f4f45]">SHOT LIST</p><h3 className="mt-1 text-xl font-semibold">点击镜头，检查并修改 Prompt</h3></div><span className="rounded-full border border-black/8 bg-white px-3 py-1.5 text-[11px] text-black/40">所有修改仅保存在当前页面</span></div>{plan.shots.map((shot, index) => <ShotCard key={shot.id} shot={shot} index={index} selected={selectedShot === shot.id} onSelect={() => setSelectedShot(selectedShot === shot.id ? null : shot.id)} onChange={(field, value) => updateShot(shot.id, field, value)} onCopy={copyText} />)}<div className="flex justify-end pt-3"><button onClick={() => setTab('evaluation')} className="rounded-xl bg-[#1f4f45] px-5 py-3 text-sm font-semibold text-white">查看生成前评测 →</button></div></div>}
                {tab === 'evaluation' && <Evaluation plan={plan} />}
              </div>
            </>
          )}
        </section>
      </div>

      {toast && <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#22211f] px-4 py-2.5 text-xs text-white shadow-xl">{toast}</div>}
    </main>
  );
}
