import { z } from 'zod';
import { NEXT_RUN_BLOCK, appendBlock } from './prompt-blocks';
import type { Shot } from './storyboard';

/** 少于这个样本量的模型对比只能当方向参考，不足以下结论。 */
export const MIN_EXPERIMENT_SAMPLES = 3;

export const ReviewMetricsSchema = z.object({
  subjectConsistency: z.number().int().min(1).max(5),
  promptAlignment: z.number().int().min(1).max(5),
  detailQuality: z.number().int().min(1).max(5),
  actionCompletion: z.number().int().min(1).max(5).nullable(),
  temporalStability: z.number().int().min(1).max(5).nullable(),
});

export const UploadedAssetSchema = z.object({
  key: z.string().min(10).max(240),
  fileName: z.string().min(1).max(180),
  contentType: z.string().min(3).max(100),
  size: z.number().int().positive().max(50 * 1024 * 1024),
  mediaType: z.enum(['image', 'video']),
});

export const GenerationReviewSchema = z.object({
  id: z.string().uuid(),
  shotId: z.string().min(1).max(100),
  createdAt: z.string().min(4).max(60),
  model: z.string().min(1).max(80),
  cost: z.number().min(0).max(10000).default(0),
  generationSeconds: z.number().int().min(0).max(86400).default(0),
  notes: z.string().max(800),
  asset: UploadedAssetSchema,
  metrics: ReviewMetricsSchema,
});

export type ReviewMetrics = z.infer<typeof ReviewMetricsSchema>;
export type UploadedAsset = z.infer<typeof UploadedAssetSchema>;
export type GenerationReview = z.infer<typeof GenerationReviewSchema>;
export type ReviewAdvice = {
  metric: keyof ReviewMetrics | 'general';
  priority: '高' | '中' | '低';
  title: string;
  action: string;
  promptPatch: string;
};
export type ModelExperimentSummary = {
  model: string;
  resultCount: number;
  averageScore: number;
  usableRate: number;
  totalCost: number;
  averageSeconds: number;
  costPerUsableResult: number | null;
};
export type ModelComparison = {
  summaries: ModelExperimentSummary[];
  qualityWinner: string | null;
  costWinner: string | null;
  recommendedModel: string | null;
  /** 参与对比的每个模型是否都达到最小样本量。未达到时结论只能当方向参考。 */
  confident: boolean;
  /** 还需要为哪些模型补多少个样本才能下结论。 */
  sampleGaps: { model: string; missing: number }[];
  decision: string;
};

export function calculateGenerationScore(metrics: ReviewMetrics) {
  const values = Object.values(metrics).filter((value): value is number => value !== null);
  if (values.length === 0) return 0;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 20);
}

export function defaultReviewMetrics(mediaType: UploadedAsset['mediaType']): ReviewMetrics {
  return {
    subjectConsistency: 3,
    promptAlignment: 3,
    detailQuality: 3,
    actionCompletion: mediaType === 'video' ? 3 : null,
    temporalStability: mediaType === 'video' ? 3 : null,
  };
}

const adviceFactories: Record<
  keyof ReviewMetrics,
  (shot: Shot) => Omit<ReviewAdvice, 'metric' | 'priority'>
> = {
  subjectConsistency: () => ({
    title: '强化主体一致性锁',
    action: '下一轮沿用同一首帧或参考图，并明确主体外观、关键颜色、数量和空间位置不能变化。',
    promptPatch: '保持主体外观、关键颜色、数量、朝向与空间位置完全一致，不替换主体，不改变材质。',
  }),
  promptAlignment: (shot) => ({
    title: '降低 Prompt 偏航',
    action: '把核心画面和动作放到 Prompt 开头，删除不会直接影响镜头结果的抽象形容词。',
    promptPatch: `优先还原核心画面“${shot.visual}”，仅执行指定动作，不新增情节、人物或道具。`,
  }),
  detailQuality: () => ({
    title: '收紧高风险细节',
    action: '减少手部、文字和密集小物体同时出现；必要时改用更稳定的景别或准备干净首帧。',
    promptPatch: '优先保证主体轮廓与关键细节正确，避免手部畸形、文字乱码、边缘融化和重复物体。',
  }),
  actionCompletion: (shot) => ({
    title: '拆短动作链',
    action: '每次生成只测试一个核心动作，动作完成后预留半秒稳定停留；复杂动作拆到下一个镜头。',
    promptPatch: `只执行一个核心动作：“${shot.action}”。动作连续完成后稳定停留 0.5 秒，不追加第二动作。`,
  }),
  temporalStability: () => ({
    title: '降低时序波动',
    action: '使用固定机位或单向慢速运镜，锁定光线、背景和主体位置，避免生成过程中切景或突然变焦。',
    promptPatch: '采用固定机位或单向缓慢运镜，全程不切景、不突然变焦；锁定背景、光线和主体位置，避免闪烁与漂移。',
  }),
};

export function generateReviewAdvice(review: GenerationReview, shot: Shot): ReviewAdvice[] {
  const advice = (Object.entries(review.metrics) as [keyof ReviewMetrics, number | null][])
    .filter((entry): entry is [keyof ReviewMetrics, number] => entry[1] !== null && entry[1] <= 3)
    .sort((left, right) => left[1] - right[1])
    .map(([metric, score]) => ({
      metric,
      priority: score <= 2 ? '高' as const : '中' as const,
      ...adviceFactories[metric](shot),
    }));

  if (advice.length > 0) return advice;
  return [{
    metric: 'general',
    priority: '低',
    title: '保留当前生成策略',
    action: '各项真实结果已达到可用标准。下一轮只做单变量测试，避免同时改动模型、首帧和 Prompt。',
    promptPatch: '保持当前主体、构图、动作与运镜设置，仅提高输出质量，不改变画面内容。',
  }];
}

export function buildNextRunPrompt(review: GenerationReview, shot: Shot) {
  const basePrompt = review.asset.mediaType === 'image' ? shot.imagePrompt : shot.videoPrompt;
  const patches = generateReviewAdvice(review, shot).map((item) => item.promptPatch);
  const body = `\n${patches.map((patch, index) => `${index + 1}. ${patch}`).join('\n')}`;
  // 反复复盘同一个镜头时，用本轮结论替换上一轮，而不是继续往后追加。
  return appendBlock(basePrompt, NEXT_RUN_BLOCK, body);
}

const roundMoney = (value: number) => Math.round(value * 100) / 100;

export function compareModelExperiments(
  reviews: GenerationReview[],
  shotId: string,
): ModelComparison {
  const groups = new Map<string, GenerationReview[]>();
  for (const review of reviews) {
    if (review.shotId !== shotId) continue;
    const model = review.model.trim();
    groups.set(model, [...(groups.get(model) ?? []), review]);
  }

  const summaries = [...groups.entries()].map(([model, results]) => {
    const scores = results.map((review) => calculateGenerationScore(review.metrics));
    const usableCount = scores.filter((score) => score >= 80).length;
    const totalCost = results.reduce((sum, review) => sum + review.cost, 0);
    return {
      model,
      resultCount: results.length,
      averageScore: Math.round(scores.reduce((sum, score) => sum + score, 0) / results.length),
      usableRate: Math.round((usableCount / results.length) * 100),
      totalCost: roundMoney(totalCost),
      averageSeconds: Math.round(
        results.reduce((sum, review) => sum + review.generationSeconds, 0) / results.length,
      ),
      costPerUsableResult: usableCount > 0 ? roundMoney(totalCost / usableCount) : null,
    };
  });

  if (summaries.length === 0) {
    return {
      summaries: [],
      qualityWinner: null,
      costWinner: null,
      recommendedModel: null,
      confident: false,
      sampleGaps: [],
      decision: '还没有可以比较的真实生成结果。',
    };
  }

  const sampleGaps = summaries
    .filter((summary) => summary.resultCount < MIN_EXPERIMENT_SAMPLES)
    .map((summary) => ({
      model: summary.model,
      missing: MIN_EXPERIMENT_SAMPLES - summary.resultCount,
    }));
  const confident = summaries.length >= 2 && sampleGaps.length === 0;

  const qualityWinner = [...summaries].sort(
    (left, right) => right.averageScore - left.averageScore || right.usableRate - left.usableRate,
  )[0];
  const costCandidates = summaries.filter((summary) => summary.costPerUsableResult !== null);
  const costWinner = costCandidates.length > 0
    ? [...costCandidates].sort(
        (left, right) =>
          (left.costPerUsableResult ?? Infinity) - (right.costPerUsableResult ?? Infinity) ||
          right.averageScore - left.averageScore,
      )[0]
    : null;
  const usableCandidates = summaries.filter((summary) => summary.averageScore >= 80);
  const recommended = usableCandidates.length > 0
    ? [...usableCandidates].sort(
        (left, right) =>
          (left.costPerUsableResult ?? Infinity) - (right.costPerUsableResult ?? Infinity) ||
          left.averageSeconds - right.averageSeconds ||
          right.averageScore - left.averageScore,
      )[0]
    : qualityWinner;

  const verdict = usableCandidates.length > 0
    ? `${recommended.model} 已达到 80 分可用线，并在可用结果成本与耗时之间表现更优。`
    : `当前没有模型达到 80 分可用线，建议先用 ${qualityWinner.model} 继续优化 Prompt，再比较成本。`;
  const gapText = sampleGaps
    .map((gap) => `${gap.model} 还差 ${gap.missing} 个`)
    .join('，');

  return {
    summaries: [...summaries].sort((left, right) => right.averageScore - left.averageScore),
    qualityWinner: qualityWinner.model,
    costWinner: costWinner?.model ?? null,
    recommendedModel: recommended.model,
    confident,
    sampleGaps,
    decision: confident
      ? verdict
      : summaries.length < 2
        ? `只有 ${summaries[0].model} 一个模型的结果，还无法形成对比结论。`
        : `样本不足，以下只是方向参考：每个模型至少需要 ${MIN_EXPERIMENT_SAMPLES} 个结果，${gapText}。${verdict}`,
  };
}
