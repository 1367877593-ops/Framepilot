import { DEFAULT_PRESET, type ModelPreset } from './model-presets';
import type { Shot } from './storyboard';

/**
 * 时长切片与成本预估。
 *
 * 用户选「20 秒」，但绝大多数视频模型单次只能生成 4—10 秒。
 * 不显式把总时长切成模型真能生成的片段，用户就会在点下生成按钮之后
 * 才发现这条片子要跑六次。
 */

/** 各模型单次生成的时长上限（秒）。保守取值：宁可多切一刀，也不要生成失败。 */
const MAX_SECONDS_PER_RUN: Record<ModelPreset, number> = {
  veo: 8,
  runway: 10,
  sora: 10,
  kling: 10,
  jimeng: 10,
  hailuo: 6,
  generic: 8,
};

/**
 * 重试预留系数。
 * 按 1.5 倍估算：AIGC 视频一次成片的概率远低于 100%，
 * 按 1.0 倍报出去的数字对用户没有参考价值。
 */
export const RETRY_FACTOR = 1.5;

export type ShotGenerationPlan = {
  shotId: string;
  title: string;
  duration: number;
  /** 必须拆成几段生成 */
  segments: number;
  /** 每段的时长，加起来等于镜头时长 */
  segmentDurations: number[];
  /** 含重试预留的预计生成次数 */
  attempts: number;
  needsSplit: boolean;
  selected: boolean;
};

export type GenerationPlan = {
  preset: ModelPreset;
  maxSecondsPerRun: number;
  shots: ShotGenerationPlan[];
  selectedShots: number;
  totalSeconds: number;
  totalSegments: number;
  totalAttempts: number;
};

/** 把一个镜头切成不超过上限的若干段，段长尽量平均，总和严格等于镜头时长。 */
export function sliceDuration(duration: number, maxPerRun: number): number[] {
  if (duration <= maxPerRun) return [duration];
  const segments = Math.ceil(duration / maxPerRun);
  // 用整数十分之一秒做分配，避免浮点误差让总时长对不上。
  const tenths = Math.round(duration * 10);
  const base = Math.floor(tenths / segments);
  const remainder = tenths - base * segments;
  return Array.from({ length: segments }, (_, index) =>
    Number(((base + (index < remainder ? 1 : 0)) / 10).toFixed(1)),
  );
}

export function maxSecondsPerRun(preset: ModelPreset) {
  return MAX_SECONDS_PER_RUN[preset];
}

/**
 * 生成计划。
 * `selectedIds` 为空表示全选——用户可以只勾选部分镜头，未勾选的不计入成本。
 */
export function buildGenerationPlan(
  shots: Shot[],
  preset: ModelPreset = DEFAULT_PRESET,
  selectedIds: string[] | null = null,
): GenerationPlan {
  const limit = MAX_SECONDS_PER_RUN[preset];
  const planned = shots.map((shot) => {
    const segmentDurations = sliceDuration(shot.duration, limit);
    const segments = segmentDurations.length;
    return {
      shotId: shot.id,
      title: shot.title,
      duration: shot.duration,
      segments,
      segmentDurations,
      attempts: Math.ceil(segments * RETRY_FACTOR),
      needsSplit: segments > 1,
      selected: selectedIds === null || selectedIds.includes(shot.id),
    };
  });

  const selected = planned.filter((item) => item.selected);
  return {
    preset,
    maxSecondsPerRun: limit,
    shots: planned,
    selectedShots: selected.length,
    totalSeconds: Number(selected.reduce((sum, item) => sum + item.duration, 0).toFixed(1)),
    totalSegments: selected.reduce((sum, item) => sum + item.segments, 0),
    totalAttempts: selected.reduce((sum, item) => sum + item.attempts, 0),
  };
}

/**
 * 一句话汇总。
 * 只报生成次数，不报「消耗多少额度」——各家的计费单位不同，
 * 编一个折算系数出来比不报更误导。用户知道要跑几次，自己就能算。
 */
export function summarizeGenerationPlan(plan: GenerationPlan) {
  if (plan.selectedShots === 0) return '未勾选任何镜头，不会产生生成消耗。';
  const splitNote = plan.totalSegments > plan.selectedShots
    ? `（其中 ${plan.totalSegments - plan.selectedShots} 段来自超过单次上限的镜头拆分）`
    : '';
  return `${plan.selectedShots} 个镜头共 ${plan.totalSeconds} 秒，需要 ${plan.totalSegments} 段生成${splitNote}；按 1.5 倍重试预留，预计跑 ${plan.totalAttempts} 次。`;
}
