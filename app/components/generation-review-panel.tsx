'use client';

import { useMemo, useRef, useState } from 'react';
import {
  calculateGenerationScore,
  buildNextRunPrompt,
  defaultReviewMetrics,
  generateReviewAdvice,
  compareModelExperiments,
  MIN_EXPERIMENT_SAMPLES,
  type GenerationReview,
  type ReviewMetrics,
  type UploadedAsset,
} from '../../lib/generation-review';
import type { StoryboardPlan } from '../../lib/storyboard';
import { RESULT_ASSET_ACCEPT } from '../../lib/asset-types';
import { saveLocalAsset } from '../../lib/local-asset-store';
import { AssetPreview } from './asset-preview';

type ReviewPatch = Partial<
  Pick<GenerationReview, 'model' | 'cost' | 'generationSeconds' | 'notes' | 'metrics'>
>;
type PromptField = 'imagePrompt' | 'videoPrompt';

const metricLabels: { key: keyof ReviewMetrics; label: string }[] = [
  { key: 'subjectConsistency', label: '主体一致性' },
  { key: 'promptAlignment', label: 'Prompt 还原' },
  { key: 'detailQuality', label: '细节正确性' },
  { key: 'actionCompletion', label: '动作完成度' },
  { key: 'temporalStability', label: '时序稳定 / 闪烁' },
];

function scoreTone(score: number) {
  if (score >= 80) return 'bg-[#dfece5] text-[#1f4f45]';
  if (score >= 60) return 'bg-[#fff0e7] text-[#a44d28]';
  return 'bg-[#f8dddd] text-[#8c2929]';
}

export function GenerationReviewPanel({
  plan,
  workspaceId,
  reviews,
  onAdd,
  onUpdate,
  onApplyPrompt,
  storage = 'cloud',
}: {
  plan: StoryboardPlan;
  workspaceId: string | null;
  reviews: GenerationReview[];
  onAdd: (review: GenerationReview) => void;
  onUpdate: (id: string, patch: ReviewPatch) => void;
  onApplyPrompt: (shotId: string, field: PromptField, prompt: string) => void;
  storage?: 'cloud' | 'browser';
}) {
  const [selectedShotId, setSelectedShotId] = useState(plan.shots[0]?.id ?? '');
  const [model, setModel] = useState('即梦');
  const [cost, setCost] = useState(1);
  const [generationSeconds, setGenerationSeconds] = useState(60);
  const [comparisonShotId, setComparisonShotId] = useState(plan.shots[0]?.id ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [copiedReviewId, setCopiedReviewId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const reviewedShotCount = useMemo(
    () => new Set(reviews.map((review) => review.shotId)).size,
    [reviews],
  );
  const averageScore = useMemo(() => {
    if (reviews.length === 0) return 0;
    return Math.round(
      reviews.reduce((sum, review) => sum + calculateGenerationScore(review.metrics), 0) /
        reviews.length,
    );
  }, [reviews]);
  const comparison = useMemo(
    () => compareModelExperiments(reviews, comparisonShotId),
    [comparisonShotId, reviews],
  );
  const totalCost = useMemo(
    () => Math.round(reviews.reduce((sum, review) => sum + review.cost, 0) * 100) / 100,
    [reviews],
  );

  const upload = async () => {
    if (!workspaceId || !file || !selectedShotId || !model.trim()) return;
    setUploading(true);
    setError('');
    try {
      let asset: UploadedAsset;
      if (storage === 'browser') {
        asset = await saveLocalAsset({ file, workspaceId, scope: 'result' });
      } else {
        const formData = new FormData();
        formData.set('file', file);
        formData.set('workspaceId', workspaceId);
        formData.set('shotId', selectedShotId);
        const response = await fetch('/api/assets', { method: 'POST', body: formData });
        const data = (await response.json()) as { asset?: UploadedAsset; error?: string };
        if (!response.ok || !data.asset) throw new Error(data.error ?? '素材上传失败。');
        asset = data.asset;
      }

      onAdd({
        id: crypto.randomUUID(),
        shotId: selectedShotId,
        createdAt: new Intl.DateTimeFormat('zh-CN', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date()),
        model: model.trim(),
        cost,
        generationSeconds,
        notes: '',
        asset,
        metrics: defaultReviewMetrics(asset.mediaType),
      });
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '素材上传失败。');
    } finally {
      setUploading(false);
    }
  };

  const copyPrompt = async (reviewId: string, prompt: string) => {
    await navigator.clipboard.writeText(prompt);
    setCopiedReviewId(reviewId);
    window.setTimeout(() => setCopiedReviewId(null), 1800);
  };

  return (
    <div className="space-y-6 p-5 md:p-8">
      <section className="rounded-[22px] bg-[#22211f] p-6 text-white md:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#dda07c]">Post-generation review</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
          <div><h2 className="text-2xl font-semibold">用真实生成结果校准方案</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-white/50">上传即梦、可灵、Runway 等工具产出的图片或视频，绑定对应镜头并进行第二阶段复盘。该分数与生成前可执行性评分相互独立。</p></div>
          <div className="flex gap-3 text-center"><div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3"><strong className="block text-xl">{reviewedShotCount}/{plan.shots.length}</strong><span className="text-[10px] text-white/40">已复盘镜头</span></div><div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3"><strong className="block text-xl">{reviews.length > 0 ? averageScore : '—'}</strong><span className="text-[10px] text-white/40">生成结果均分</span></div><div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3"><strong className="block text-xl">¥{totalCost}</strong><span className="text-[10px] text-white/40">累计实验成本</span></div></div>
        </div>
      </section>

      <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#1f4f45]">Upload result</p><h3 className="mt-1 text-lg font-semibold">添加一次真实生成结果</h3></div>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <label><span className="mb-2 block text-[11px] font-semibold text-black/40">对应镜头</span><select value={selectedShotId} onChange={(event) => setSelectedShotId(event.target.value)} className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50">{plan.shots.map((shot, index) => <option key={shot.id} value={shot.id}>镜头 {index + 1} · {shot.title}</option>)}</select></label>
          <label><span className="mb-2 block text-[11px] font-semibold text-black/40">生成工具 / 模型</span><input value={model} onChange={(event) => setModel(event.target.value)} placeholder="例如：即梦 3.0" className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
          <label><span className="mb-2 block text-[11px] font-semibold text-black/40">单次成本 · 元</span><input type="number" min="0" max="10000" step="0.1" value={cost} onChange={(event) => setCost(Number(event.target.value))} className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
          <label><span className="mb-2 block text-[11px] font-semibold text-black/40">生成耗时 · 秒</span><input type="number" min="0" max="86400" step="1" value={generationSeconds} onChange={(event) => setGenerationSeconds(Number(event.target.value))} className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
          <label><span className="mb-2 block text-[11px] font-semibold text-black/40">图片或视频 · 最大 50MB</span><input ref={fileInputRef} type="file" accept={RESULT_ASSET_ACCEPT} onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="block w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-45 file:mr-3 file:rounded-lg file:border-0 file:bg-[#edf3ef] file:px-3 file:py-1.5 file:text-[#1f4f45]" /></label>
        </div>
        {storage === 'browser' && <p className="mt-4 rounded-xl bg-[#f2eee5] px-4 py-3 text-xs leading-5 text-black/55">当前部署没有对象存储，生成结果保存在这台设备的浏览器里，换设备或清理浏览数据后会丢失。完整版本会存入 Cloudflare R2。</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-[#fff0e7] px-4 py-3 text-xs text-[#8f4528]">{error}</p>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-[11px] text-black/38">支持 JPG、PNG、WebP、MP4、WebM、MOV；素材只用于你自己的复盘打分，不会发送给导演模型。</p><button onClick={upload} disabled={!workspaceId || !file || !selectedShotId || !model.trim() || uploading} className="rounded-xl bg-[#1f4f45] px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">{uploading ? '正在上传…' : '上传并开始复盘'}</button></div>
      </section>

      <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#c4663d]">Model A/B lab</p><h3 className="mt-1 text-lg font-semibold">同镜头多模型实验</h3><p className="mt-2 text-xs leading-5 text-black/42">80 分作为可用线；先筛选可用结果，再比较单个可用结果成本与耗时。</p></div><label className="min-w-56"><span className="mb-2 block text-[11px] font-semibold text-black/40">对比镜头</span><select value={comparisonShotId} onChange={(event) => setComparisonShotId(event.target.value)} className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-2.5 text-sm outline-none">{plan.shots.map((shot, index) => <option key={shot.id} value={shot.id}>镜头 {index + 1} · {shot.title}</option>)}</select></label></div>
        {comparison.summaries.length < 2 ? <div className="mt-5 rounded-2xl border border-dashed border-black/12 bg-[#faf9f6] p-6 text-center"><p className="text-sm font-semibold">还不能形成 A/B 结论</p><p className="mt-2 text-xs text-black/42">请为同一个镜头上传至少两个不同模型的结果，并完成复盘评分。</p></div> : <>{!comparison.confident && <div className="mt-5 rounded-2xl border border-[#c4663d]/20 bg-[#fff0e7] px-4 py-3"><p className="text-xs font-semibold text-[#8f4528]">样本不足，以下只是方向参考</p><p className="mt-1 text-[11px] leading-5 text-[#8f4528]/75">每个模型至少需要 {MIN_EXPERIMENT_SAMPLES} 个结果才能下结论{comparison.sampleGaps.length > 0 && <>：{comparison.sampleGaps.map((gap) => `${gap.model} 还差 ${gap.missing} 个`).join('，')}</>}。</p></div>}<div className={`mt-5 grid gap-3 md:grid-cols-3 ${comparison.confident ? '' : 'opacity-55'}`}><div className="rounded-2xl bg-[#edf3ef] p-4"><span className="text-[10px] text-[#1f4f45]/60">{comparison.confident ? '质量最佳' : '质量领先（初步）'}</span><strong className="mt-2 block text-lg text-[#1f4f45]">{comparison.qualityWinner}</strong></div><div className="rounded-2xl bg-[#f2eee5] p-4"><span className="text-[10px] text-black/45">{comparison.confident ? '可用成本最低' : '可用成本领先（初步）'}</span><strong className="mt-2 block text-lg">{comparison.costWinner ?? '暂无可用结果'}</strong></div><div className="rounded-2xl bg-[#fff0e7] p-4"><span className="text-[10px] text-[#a44d28]/65">{comparison.confident ? '综合推荐' : '综合领先（初步）'}</span><strong className="mt-2 block text-lg text-[#a44d28]">{comparison.recommendedModel}</strong></div></div><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="border-b border-black/8 text-black/38"><tr><th className="px-3 py-3 font-medium">模型</th><th className="px-3 py-3 font-medium">样本</th><th className="px-3 py-3 font-medium">平均分</th><th className="px-3 py-3 font-medium">可用率</th><th className="px-3 py-3 font-medium">总成本</th><th className="px-3 py-3 font-medium">单个可用成本</th><th className="px-3 py-3 font-medium">平均耗时</th></tr></thead><tbody>{comparison.summaries.map((summary) => <tr key={summary.model} className="border-b border-black/5 last:border-0"><td className="px-3 py-3 font-semibold">{summary.model}</td><td className="px-3 py-3">{summary.resultCount}{summary.resultCount < MIN_EXPERIMENT_SAMPLES && <span className="ml-1 text-[10px] text-[#a44d28]">不足</span>}</td><td className="px-3 py-3">{summary.averageScore}</td><td className="px-3 py-3">{summary.usableRate}%</td><td className="px-3 py-3">¥{summary.totalCost}</td><td className="px-3 py-3">{summary.costPerUsableResult === null ? '—' : `¥${summary.costPerUsableResult}`}</td><td className="px-3 py-3">{summary.averageSeconds}s</td></tr>)}</tbody></table></div><p className="mt-4 rounded-xl bg-[#faf9f6] px-4 py-3 text-xs leading-5 text-black/50">结论：{comparison.decision}</p></>}
      </section>

      {reviews.length === 0 ? <section className="rounded-[22px] border border-dashed border-black/15 bg-[#f5f4ef] p-8 text-center"><p className="text-sm font-semibold">还没有真实生成结果</p><p className="mt-2 text-xs leading-5 text-black/45">即使暂时没有视频额度，也可以先上传已有图片；视频维度会在上传视频后自动启用。</p></section> : <section className="space-y-4">{[...reviews].reverse().map((review) => {
        const shotIndex = plan.shots.findIndex((shot) => shot.id === review.shotId);
        const shot = plan.shots[shotIndex];
        const score = calculateGenerationScore(review.metrics);
        const advice = shot ? generateReviewAdvice(review, shot) : [];
        const nextPrompt = shot ? buildNextRunPrompt(review, shot) : '';
        const promptField: PromptField = review.asset.mediaType === 'image' ? 'imagePrompt' : 'videoPrompt';
        return <article key={review.id} className="overflow-hidden rounded-[22px] border border-black/8 bg-white"><div className="grid lg:grid-cols-[320px_minmax(0,1fr)]"><div className="relative min-h-56 bg-[#22211f]"><AssetPreview workspaceId={workspaceId} asset={review.asset} source="assets" alt={`${shot?.title ?? '镜头'}生成结果`} sizes="(max-width: 1024px) 100vw, 320px" /></div><div className="p-5 md:p-6"><div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-[#edf3ef] px-2.5 py-1 text-[10px] text-[#1f4f45]">镜头 {shotIndex + 1}</span><span className="rounded-full bg-[#f2eee5] px-2.5 py-1 text-[10px] text-black/45">{review.asset.mediaType === 'image' ? '图片结果' : '视频结果'}</span></div><h3 className="mt-2 font-semibold">{shot?.title ?? '未知镜头'}</h3><p className="mt-1 text-[11px] text-black/35">{review.createdAt} · {(review.asset.size / 1024 / 1024).toFixed(1)}MB · {review.asset.fileName}</p></div><div className={`rounded-2xl px-4 py-3 text-center ${scoreTone(score)}`}><strong className="block text-2xl">{score}</strong><span className="text-[10px]">生成结果分</span></div></div><div className="mt-5 grid gap-4 md:grid-cols-2">{metricLabels.flatMap((metric) => {
          const value = review.metrics[metric.key];
          if (value === null) return [];
          return [<label key={metric.key} className="rounded-xl bg-[#faf9f6] p-3"><span className="flex justify-between text-xs"><span className="text-black/50">{metric.label}</span><strong>{value}/5</strong></span><input type="range" min="1" max="5" step="1" value={value} onChange={(event) => onUpdate(review.id, { metrics: { ...review.metrics, [metric.key]: Number(event.target.value) } })} className="mt-3 w-full accent-[#1f4f45]" /></label>];
        })}</div><div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4"><label><span className="mb-2 block text-[11px] font-semibold text-black/40">生成工具 / 模型</span><input value={review.model} onChange={(event) => onUpdate(review.id, { model: event.target.value })} className="w-full rounded-xl border border-black/10 bg-white px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label><label><span className="mb-2 block text-[11px] font-semibold text-black/40">成本 · 元</span><input type="number" min="0" max="10000" step="0.1" value={review.cost} onChange={(event) => onUpdate(review.id, { cost: Number(event.target.value) })} className="w-full rounded-xl border border-black/10 bg-white px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label><label><span className="mb-2 block text-[11px] font-semibold text-black/40">耗时 · 秒</span><input type="number" min="0" max="86400" step="1" value={review.generationSeconds} onChange={(event) => onUpdate(review.id, { generationSeconds: Number(event.target.value) })} className="w-full rounded-xl border border-black/10 bg-white px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label><label><span className="mb-2 block text-[11px] font-semibold text-black/40">复盘备注</span><input value={review.notes} onChange={(event) => onUpdate(review.id, { notes: event.target.value })} placeholder="记录失败原因或下一轮修改方向" className="w-full rounded-xl border border-black/10 bg-white px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label></div>{shot && <section className="mt-5 rounded-2xl border border-[#c4663d]/12 bg-[#fffaf6] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#c4663d]">Next-run diagnosis</p><h4 className="mt-1 text-sm font-semibold">下一轮生成建议</h4></div><span className="rounded-full bg-white px-2.5 py-1 text-[10px] text-[#a44d28]">{advice.length} 项</span></div><div className="mt-4 grid gap-3 md:grid-cols-2">{advice.map((item) => <div key={item.metric} className="rounded-xl bg-white p-3"><div className="flex items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-[9px] ${item.priority === '高' ? 'bg-[#f8dddd] text-[#8c2929]' : item.priority === '中' ? 'bg-[#fff0e7] text-[#a44d28]' : 'bg-[#edf3ef] text-[#1f4f45]'}`}>{item.priority}优先级</span><strong className="text-xs">{item.title}</strong></div><p className="mt-2 text-[11px] leading-5 text-black/48">{item.action}</p></div>)}</div><div className="mt-4 flex flex-wrap justify-end gap-3"><button onClick={() => copyPrompt(review.id, nextPrompt)} className="rounded-xl border border-black/10 bg-white px-4 py-2.5 text-xs font-semibold text-black/55">{copiedReviewId === review.id ? '已复制' : '复制下一轮 Prompt'}</button><button onClick={() => onApplyPrompt(review.shotId, promptField, nextPrompt)} className="rounded-xl bg-[#c4663d] px-4 py-2.5 text-xs font-semibold text-white">写回镜头 Prompt →</button></div></section>}</div></div></article>;
      })}</section>}
    </div>
  );
}
