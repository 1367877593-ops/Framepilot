import type { Shot } from './storyboard';

/** 单镜头时长的硬边界与编辑粒度，与评测引擎的判定保持一致。 */
export const SHOT_MIN_DURATION = 1;
export const SHOT_MAX_DURATION = 8;
export const DURATION_STEP = 0.5;
/** 方案的镜头数量上下限，与 StoryboardPlanSchema 保持一致。 */
export const MIN_SHOT_COUNT = 3;
export const MAX_SHOT_COUNT = 10;

/** 时长一律换算成 0.5 秒的整数倍再计算，避免浮点误差累积到硬规则判定上。 */
const toSteps = (value: number) => Math.round(value / DURATION_STEP);
const fromSteps = (steps: number) => steps * DURATION_STEP;
const MIN_STEPS = toSteps(SHOT_MIN_DURATION);
const MAX_STEPS = toSteps(SHOT_MAX_DURATION);

export function totalDuration(shots: Pick<Shot, 'duration'>[]) {
  return fromSteps(shots.reduce((sum, shot) => sum + toSteps(shot.duration), 0));
}

export function durationGap(shots: Pick<Shot, 'duration'>[], target: number) {
  return fromSteps(toSteps(target) - toSteps(totalDuration(shots)));
}

/**
 * 按当前时长比例把总时长重新分配到目标值，保持每个镜头落在 1—8 秒之间。
 * 返回 null 表示当前镜头数量无法承载目标时长（例如 3 个镜头凑不出 60 秒）。
 */
export function rebalanceDurations<T extends Pick<Shot, 'duration'>>(
  shots: T[],
  target: number,
): T[] | null {
  if (shots.length === 0) return null;
  const targetSteps = toSteps(target);
  if (targetSteps < shots.length * MIN_STEPS || targetSteps > shots.length * MAX_STEPS) {
    return null;
  }

  const currentSteps = shots.map((shot) => toSteps(shot.duration));
  const currentTotal = currentSteps.reduce((sum, steps) => sum + steps, 0);
  if (currentTotal === targetSteps) return shots;

  const next = currentSteps.map((steps) =>
    Math.min(
      MAX_STEPS,
      Math.max(
        MIN_STEPS,
        currentTotal > 0 ? Math.round((steps * targetSteps) / currentTotal) : MIN_STEPS,
      ),
    ),
  );

  // 比例换算后必然留下不超过 0.5 秒 × 镜头数的余数，逐步补到还有余量的最长镜头上。
  let remainder = targetSteps - next.reduce((sum, steps) => sum + steps, 0);
  while (remainder !== 0) {
    const step = remainder > 0 ? 1 : -1;
    const candidates = next
      .map((steps, index) => ({ steps, index }))
      .filter(({ steps }) => (step > 0 ? steps < MAX_STEPS : steps > MIN_STEPS))
      .sort((left, right) => right.steps - left.steps);
    if (candidates.length === 0) return null;
    next[candidates[0].index] += step;
    remainder -= step;
  }

  return shots.map((shot, index) => ({ ...shot, duration: fromSteps(next[index]) }));
}

/**
 * 把一个镜头的时长对半拆开，总时长严格不变。
 * 返回 null 表示这个镜头短到无法拆成两个合法镜头。
 */
export function splitDurationInTwo(duration: number): [number, number] | null {
  const steps = toSteps(duration);
  const first = Math.floor(steps / 2);
  const second = steps - first;
  if (first < MIN_STEPS || second < MIN_STEPS) return null;
  return [fromSteps(first), fromSteps(second)];
}

const ACTION_SEPARATORS = /(?:然后|接着|随后|同时|并且|之后再|[，,；;])/;

/**
 * 按动作连接词把动作链切成两半，供拆分镜头时各取一半。
 * 切不开时把原动作留给前一个镜头，后一个镜头交给用户补写。
 */
export function splitActionInTwo(action: string): [string, string] {
  const segments = action
    .split(ACTION_SEPARATORS)
    .map((segment) => segment.trim().replace(/[。.]$/, ''))
    .filter((segment) => segment.length > 0);

  if (segments.length < 2) return [action.trim(), ''];
  const middle = Math.ceil(segments.length / 2);
  return [segments.slice(0, middle).join('，'), segments.slice(middle).join('，')];
}

export type TimelineSegment = {
  id: string;
  title: string;
  duration: number;
  /** 该镜头在成片中的起始秒数，与导出的 SRT 时间轴一致。 */
  startAt: number;
  widthPercent: number;
};

export type Timeline = {
  segments: TimelineSegment[];
  /** 总时长不足目标时，末尾留出的缺口占比。 */
  gapPercent: number;
  /** 总时长超出目标时，目标时长所在的位置占比；未超出为 null。 */
  targetMarkerPercent: number | null;
};

/** 占比保留 4 位小数，避免 (20-9)/20*100 这类运算把浮点噪声带进 CSS 宽度。 */
const toPercent = (value: number, scale: number) => Math.round((value / scale) * 1e6) / 1e4;

/**
 * 按时长等比铺开镜头，用于时间轴可视化。
 * 坐标系宽度取「当前总时长」与「目标时长」的较大者，
 * 这样时长不足会显示为末尾缺口，超出则会显示目标刻度线。
 */
export function buildTimeline(
  shots: Pick<Shot, 'id' | 'title' | 'duration'>[],
  target: number,
): Timeline {
  const total = totalDuration(shots);
  const scale = Math.max(total, target);
  if (scale <= 0) return { segments: [], gapPercent: 0, targetMarkerPercent: null };

  let cursor = 0;
  const segments = shots.map((shot) => {
    const startAt = cursor;
    cursor = fromSteps(toSteps(cursor) + toSteps(shot.duration));
    return {
      id: shot.id,
      title: shot.title,
      duration: shot.duration,
      startAt,
      widthPercent: toPercent(shot.duration, scale),
    };
  });

  return {
    segments,
    gapPercent: total < target ? toPercent(target - total, scale) : 0,
    targetMarkerPercent: total > target ? toPercent(target, scale) : null,
  };
}

/** 生成不会与现有镜头冲突的新镜头 id。 */
export function createShotId(existing: Shot[]) {
  const used = new Set(existing.map((shot) => shot.id));
  let candidate = `shot-${Math.random().toString(36).slice(2, 8)}`;
  while (used.has(candidate)) {
    candidate = `shot-${Math.random().toString(36).slice(2, 8)}`;
  }
  return candidate;
}
