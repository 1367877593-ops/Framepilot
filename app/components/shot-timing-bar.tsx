'use client';

import {
  MAX_SHOT_COUNT,
  SHOT_MAX_DURATION,
  SHOT_MIN_DURATION,
  durationGap,
  totalDuration,
} from '../../lib/shot-timing';
import type { Shot } from '../../lib/storyboard';

export function ShotTimingBar({
  shots,
  target,
  onRebalance,
}: {
  shots: Shot[];
  target: number;
  onRebalance: () => void;
}) {
  const total = totalDuration(shots);
  const gap = durationGap(shots, target);
  const closed = gap === 0;
  const capacityMin = shots.length * SHOT_MIN_DURATION;
  const capacityMax = shots.length * SHOT_MAX_DURATION;
  const reachable = target >= capacityMin && target <= capacityMax;

  return (
    <section
      role="status"
      className={`flex flex-wrap items-center justify-between gap-4 rounded-[18px] border px-5 py-4 ${
        closed ? 'border-black/8 bg-white' : 'border-[#c4663d]/20 bg-[#fff0e7]'
      }`}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-2">
          <strong className={`text-lg ${closed ? 'text-[#1f4f45]' : 'text-[#8f4528]'}`}>
            {total} / {target} 秒
          </strong>
          <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
            closed ? 'bg-[#edf3ef] text-[#1f4f45]' : 'bg-white/70 text-[#8f4528]'
          }`}>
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
    </section>
  );
}
