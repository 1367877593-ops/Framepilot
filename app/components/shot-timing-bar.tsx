'use client';

import {
  MAX_SHOT_COUNT,
  SHOT_MAX_DURATION,
  SHOT_MIN_DURATION,
  buildTimeline,
  durationGap,
  totalDuration,
} from '../../lib/shot-timing';
import type { Shot } from '../../lib/storyboard';

const riskFill: Record<Shot['riskLevel'], string> = {
  低: 'bg-[#1f4f45]',
  中: 'bg-[#c4663d]',
  高: 'bg-[#8c2929]',
};

const riskLegend: { level: Shot['riskLevel']; label: string }[] = [
  { level: '低', label: '低风险' },
  { level: '中', label: '中风险' },
  { level: '高', label: '高风险' },
];

export function ShotTimingBar({
  shots,
  target,
  stale = false,
  selectedShotId = null,
  onSelectShot,
  onRebalance,
}: {
  shots: Shot[];
  target: number;
  /** 评分已过期时不按风险着色，避免用旧结论误导。 */
  stale?: boolean;
  selectedShotId?: string | null;
  onSelectShot?: (id: string) => void;
  onRebalance: () => void;
}) {
  const total = totalDuration(shots);
  const gap = durationGap(shots, target);
  const closed = gap === 0;
  const capacityMin = shots.length * SHOT_MIN_DURATION;
  const capacityMax = shots.length * SHOT_MAX_DURATION;
  const reachable = target >= capacityMin && target <= capacityMax;
  const timeline = buildTimeline(shots, target);
  const riskById = new Map(shots.map((shot) => [shot.id, shot.riskLevel]));

  return (
    <section
      className={`rounded-[18px] border px-5 py-4 ${
        closed ? 'border-black/8 bg-white' : 'border-[#c4663d]/20 bg-[#fff0e7]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <strong className={`text-lg ${closed ? 'text-[#1f4f45]' : 'text-[#8f4528]'}`}>
              {total} / {target} 秒
            </strong>
            <span
              role="status"
              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                closed ? 'bg-[#edf3ef] text-[#1f4f45]' : 'bg-white/70 text-[#8f4528]'
              }`}
            >
              {closed ? '时长已闭合' : gap > 0 ? `还差 ${gap} 秒` : `超出 ${Math.abs(gap)} 秒`}
            </span>
            <span className="text-[11px] text-black/38">{shots.length} 个镜头</span>
          </div>
          <p className={`mt-1 text-[11px] leading-5 ${closed ? 'text-black/40' : 'text-[#8f4528]/75'}`}>
            {closed
              ? `每个镜头保持在 ${SHOT_MIN_DURATION}—${SHOT_MAX_DURATION} 秒，总时长与 Brief 目标一致。`
              : reachable
                ? '自动补齐会按当前节奏比例把差额分摊到各个镜头，不改动画面、动作与 Prompt。'
                : `当前 ${shots.length} 个镜头只能承载 ${capacityMin}—${capacityMax} 秒。${
                    target > capacityMax
                      ? `请先拆分或增加镜头，最多 ${MAX_SHOT_COUNT} 个。`
                      : '请先删除多余镜头。'
                  }`}
          </p>
        </div>
        {!closed && reachable && (
          <button
            onClick={onRebalance}
            className="shrink-0 rounded-xl bg-[#c4663d] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#a95131]"
          >
            自动补齐时长
          </button>
        )}
      </div>

      <div className="relative mt-4">
        <div className="flex h-11 gap-0.5 overflow-hidden rounded-xl bg-[#ece9e2]">
          {timeline.segments.map((segment, index) => {
            const risk = riskById.get(segment.id) ?? '低';
            const selected = selectedShotId === segment.id;
            const label = `镜头 ${index + 1}｜${segment.title}｜${segment.duration} 秒｜第 ${segment.startAt}—${segment.startAt + segment.duration} 秒${stale ? '' : `｜${risk}风险`}`;
            const className = `relative grid min-w-0 place-items-center text-[10px] font-semibold text-white/90 transition ${
              stale ? 'bg-black/35' : riskFill[risk]
            } ${selected ? 'ring-2 ring-inset ring-white/70' : ''}`;

            return onSelectShot ? (
              <button
                key={segment.id}
                type="button"
                onClick={() => onSelectShot(segment.id)}
                title={label}
                aria-label={label}
                aria-pressed={selected}
                style={{ width: `${segment.widthPercent}%` }}
                className={`${className} cursor-pointer hover:brightness-110`}
              >
                <span className="truncate px-1">{index + 1}</span>
              </button>
            ) : (
              <div
                key={segment.id}
                title={label}
                style={{ width: `${segment.widthPercent}%` }}
                className={className}
              >
                <span className="truncate px-1">{index + 1}</span>
              </div>
            );
          })}
          {timeline.gapPercent > 0 && (
            <div
              style={{ width: `${timeline.gapPercent}%` }}
              title={`还差 ${gap} 秒`}
              className="grid min-w-0 place-items-center border-2 border-dashed border-[#c4663d]/40 bg-[#fff6f0] text-[10px] font-semibold text-[#a44d28]"
            >
              <span className="truncate px-1">缺 {gap}s</span>
            </div>
          )}
        </div>
        {timeline.targetMarkerPercent !== null && (
          <div
            style={{ left: `${timeline.targetMarkerPercent}%` }}
            className="pointer-events-none absolute inset-y-0 w-px bg-[#8c2929]"
          >
            <span className="absolute -top-0.5 left-1 whitespace-nowrap rounded bg-[#8c2929] px-1.5 py-0.5 text-[9px] font-semibold text-white">
              目标 {target}s
            </span>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-[10px] text-black/35">
        <span>{onSelectShot ? '点击色块可跳到对应镜头；宽度即该镜头在成片中的时长占比。' : '宽度即该镜头在成片中的时长占比。'}</span>
        {stale ? (
          <span className="text-[#a44d28]">评分已过期，重新评测后恢复风险配色</span>
        ) : (
          <span className="flex items-center gap-2.5">
            {riskLegend.map((item) => (
              <span key={item.level} className="flex items-center gap-1">
                <span className={`h-2 w-2 rounded-sm ${riskFill[item.level]}`} />
                {item.label}
              </span>
            ))}
          </span>
        )}
      </div>
    </section>
  );
}
