'use client';

import {
  RETRY_FACTOR,
  buildGenerationPlan,
  summarizeGenerationPlan,
} from '../../lib/generation-plan';
import { MODEL_PRESETS, modelPresets, type ModelPreset } from '../../lib/model-presets';
import type { Shot } from '../../lib/storyboard';

export function GenerationPlanPanel({
  shots,
  preset,
  selectedIds,
  onPresetChange,
  onToggleShot,
  onToggleAll,
}: {
  shots: Shot[];
  preset: ModelPreset;
  selectedIds: string[] | null;
  onPresetChange: (preset: ModelPreset) => void;
  onToggleShot: (shotId: string) => void;
  onToggleAll: (selectAll: boolean) => void;
}) {
  const plan = buildGenerationPlan(shots, preset, selectedIds);
  const config = modelPresets[preset];
  const allSelected = plan.shots.every((item) => item.selected);

  return (
    <section className="rounded-2xl border border-black/8 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#1f4f45]">生成计划</p>
          <p className="mt-1 text-[11px] leading-5 text-black/45">
            大多数视频模型单次只能生成几秒。这里先把总时长切成模型真能跑的片段，
            再告诉你要跑几次。
          </p>
        </div>
        <label className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">目标模型</span>
          <select
            value={preset}
            onChange={(event) => onPresetChange(event.target.value as ModelPreset)}
            className="rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#1f4f45]/50"
          >
            {MODEL_PRESETS.map((item) => (
              <option key={item} value={item}>{modelPresets[item].label}</option>
            ))}
          </select>
        </label>
      </div>

      <p className="mt-3 rounded-xl bg-[#f4f8f6] px-3 py-2.5 text-xs leading-5 text-[#1f4f45]">
        {summarizeGenerationPlan(plan)}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-black/40">
        <span>单次上限 {plan.maxSecondsPerRun} 秒</span>
        <span>重试预留 {RETRY_FACTOR} 倍</span>
        <span>主版语言 {config.preferredLanguage === 'en' ? '英文' : '中文'}</span>
        <span>{config.supportsNegativePrompt ? '支持负面 Prompt' : '不使用负面 Prompt'}</span>
        <button
          onClick={() => onToggleAll(!allSelected)}
          className="ml-auto rounded-lg border border-black/10 px-2 py-1 text-[10px] text-black/50 transition hover:border-black/30"
        >
          {allSelected ? '取消全选' : '全选'}
        </button>
      </div>

      <ul className="mt-3 divide-y divide-black/6 border-t border-black/6">
        {plan.shots.map((item, index) => (
          <li key={item.shotId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[11px]">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={item.selected}
                onChange={() => onToggleShot(item.shotId)}
                className="h-3.5 w-3.5 accent-[#1f4f45]"
              />
              <span className="font-mono text-black/35">{String(index + 1).padStart(2, '0')}</span>
              <span className={item.selected ? 'text-black/65' : 'text-black/30'}>{item.title}</span>
            </label>
            <span className="ml-auto tabular-nums text-black/40">{item.duration} 秒</span>
            <span className={`tabular-nums ${item.needsSplit ? 'text-[#a44d28]' : 'text-black/40'}`}>
              {item.needsSplit ? `切 ${item.segments} 段（${item.segmentDurations.join(' + ')} 秒）` : '1 段'}
            </span>
            <span className="w-16 text-right tabular-nums text-black/40">约 {item.attempts} 次</span>
          </li>
        ))}
      </ul>

      <p className="mt-2 text-[10px] leading-4 text-black/30">
        只报生成次数，不折算成额度：各家计费单位不同，编一个系数出来比不报更误导。
        换模型会按新的单次上限重新切片，并重新编译两版 Prompt。
      </p>
    </section>
  );
}
