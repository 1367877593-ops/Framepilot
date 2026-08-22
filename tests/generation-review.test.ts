import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildNextRunPrompt,
  calculateGenerationScore,
  compareModelExperiments,
  defaultReviewMetrics,
  generateReviewAdvice,
  GenerationReviewSchema,
} from '../lib/generation-review';
import { createFallbackPlan } from '../lib/fallback-director';
import type { DirectorInput } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作清晨氛围短片，用一杯咖啡表达慢下来',
  platform: '小红书',
  duration: 20,
  goal: '品牌展示',
  audience: '22到30岁的都市女性',
  style: '温暖治愈的新中式电影感',
};

test('图片和视频使用各自适用的复盘维度', () => {
  const imageMetrics = defaultReviewMetrics('image');
  const videoMetrics = defaultReviewMetrics('video');

  assert.equal(imageMetrics.actionCompletion, null);
  assert.equal(imageMetrics.temporalStability, null);
  assert.equal(videoMetrics.actionCompletion, 3);
  assert.equal(videoMetrics.temporalStability, 3);
  assert.equal(calculateGenerationScore(imageMetrics), 60);
  assert.equal(calculateGenerationScore(videoMetrics), 60);
});

test('生成结果分数只计算适用维度', () => {
  assert.equal(
    calculateGenerationScore({
      subjectConsistency: 5,
      promptAlignment: 4,
      detailQuality: 3,
      actionCompletion: null,
      temporalStability: null,
    }),
    80,
  );
});

test('生成结果记录拒绝越界评分和过大素材', () => {
  const review = {
    id: '86e1a702-78dd-4c38-bc73-e75d81649cf0',
    shotId: 'shot-1',
    createdAt: '08/21 23:40',
    model: '即梦 3.0',
    notes: '',
    asset: {
      key: 'workspaces/demo/shots/shot-1/file.mp4',
      fileName: 'file.mp4',
      contentType: 'video/mp4',
      size: 51 * 1024 * 1024,
      mediaType: 'video',
    },
    metrics: {
      subjectConsistency: 6,
      promptAlignment: 3,
      detailQuality: 3,
      actionCompletion: 3,
      temporalStability: 3,
    },
  };

  assert.equal(GenerationReviewSchema.safeParse(review).success, false);
});

test('低分维度会生成按优先级排序的下一轮建议', () => {
  const shot = createFallbackPlan(input).shots[2];
  const review = GenerationReviewSchema.parse({
    id: '86e1a702-78dd-4c38-bc73-e75d81649cf0',
    shotId: shot.id,
    createdAt: '08/21 23:40',
    model: '即梦 3.0',
    notes: '',
    asset: {
      key: 'workspaces/demo/shots/shot-3/file.mp4',
      fileName: 'file.mp4',
      contentType: 'video/mp4',
      size: 1024,
      mediaType: 'video',
    },
    metrics: {
      subjectConsistency: 4,
      promptAlignment: 3,
      detailQuality: 4,
      actionCompletion: 1,
      temporalStability: 2,
    },
  });

  const advice = generateReviewAdvice(review, shot);
  const prompt = buildNextRunPrompt(review, shot);

  assert.deepEqual(advice.map((item) => item.metric), [
    'actionCompletion',
    'temporalStability',
    'promptAlignment',
  ]);
  assert.equal(advice[0].priority, '高');
  assert.match(prompt, /下一轮约束/);
  assert.match(prompt, /只执行一个核心动作/);
  assert.ok(prompt.startsWith(shot.videoPrompt));
});

test('全部高分时建议保持策略并进行单变量测试', () => {
  const shot = createFallbackPlan(input).shots[0];
  const review = GenerationReviewSchema.parse({
    id: '86e1a702-78dd-4c38-bc73-e75d81649cf0',
    shotId: shot.id,
    createdAt: '08/21 23:40',
    model: '即梦 3.0',
    notes: '',
    asset: {
      key: 'workspaces/demo/shots/shot-1/file.png',
      fileName: 'file.png',
      contentType: 'image/png',
      size: 1024,
      mediaType: 'image',
    },
    metrics: {
      subjectConsistency: 5,
      promptAlignment: 4,
      detailQuality: 4,
      actionCompletion: null,
      temporalStability: null,
    },
  });

  const advice = generateReviewAdvice(review, shot);
  assert.equal(advice.length, 1);
  assert.equal(advice[0].metric, 'general');
  assert.match(advice[0].action, /单变量测试/);
});

function createReview(model: string, scores: [number, number, number], cost: number, seconds: number) {
  return GenerationReviewSchema.parse({
    id: crypto.randomUUID(),
    shotId: 'shot-1',
    createdAt: '08/22 10:00',
    model,
    cost,
    generationSeconds: seconds,
    notes: '',
    asset: {
      key: `workspaces/demo/shots/shot-1/${model}.png`,
      fileName: `${model}.png`,
      contentType: 'image/png',
      size: 1024,
      mediaType: 'image',
    },
    metrics: {
      subjectConsistency: scores[0],
      promptAlignment: scores[1],
      detailQuality: scores[2],
      actionCompletion: null,
      temporalStability: null,
    },
  });
}

test('A/B 实验区分质量冠军、成本冠军与综合推荐', () => {
  const comparison = compareModelExperiments([
    createReview('即梦', [5, 5, 5], 4, 90),
    createReview('即梦', [5, 4, 4], 4, 70),
    createReview('可灵', [4, 4, 4], 1, 40),
    createReview('可灵', [4, 4, 4], 1, 50),
  ], 'shot-1');

  assert.equal(comparison.qualityWinner, '即梦');
  assert.equal(comparison.costWinner, '可灵');
  assert.equal(comparison.recommendedModel, '可灵');
  assert.equal(comparison.summaries.find((item) => item.model === '可灵')?.usableRate, 100);
});

test('没有模型达到可用线时优先继续优化质量最高者', () => {
  const comparison = compareModelExperiments([
    createReview('即梦', [3, 3, 3], 1, 30),
    createReview('Runway', [3, 3, 2], 1, 30),
  ], 'shot-1');

  assert.equal(comparison.recommendedModel, '即梦');
  assert.match(comparison.decision, /没有模型达到 80 分/);
});

test('样本不足时不下 A/B 结论，只给方向参考', () => {
  const comparison = compareModelExperiments([
    createReview('即梦', [5, 5, 5], 4, 60),
    createReview('可灵', [2, 2, 2], 1, 40),
  ], 'shot-1');

  assert.equal(comparison.confident, false);
  assert.equal(comparison.qualityWinner, '即梦', '仍给出方向性领先者');
  assert.deepEqual(comparison.sampleGaps, [
    { model: '即梦', missing: 2 },
    { model: '可灵', missing: 2 },
  ]);
  assert.match(comparison.decision, /样本不足/);
});

test('每个模型样本量达标后才给出正式结论', () => {
  const comparison = compareModelExperiments([
    ...Array.from({ length: 3 }, () => createReview('即梦', [5, 5, 5], 4, 60)),
    ...Array.from({ length: 3 }, () => createReview('可灵', [2, 2, 2], 1, 40)),
  ], 'shot-1');

  assert.equal(comparison.confident, true);
  assert.deepEqual(comparison.sampleGaps, []);
  assert.doesNotMatch(comparison.decision, /样本不足/);
  assert.equal(comparison.recommendedModel, '即梦');
});

test('单个模型再多样本也不足以形成对比结论', () => {
  const comparison = compareModelExperiments(
    Array.from({ length: 5 }, () => createReview('即梦', [5, 5, 5], 4, 60)),
    'shot-1',
  );

  assert.equal(comparison.confident, false);
  assert.match(comparison.decision, /还无法形成对比结论/);
});

test('反复复盘同一镜头时下一轮约束不会堆积', () => {
  const shot = createFallbackPlan(input).shots[0];
  const review = createReview('即梦', [1, 3, 3], 1, 30);

  const first = buildNextRunPrompt(review, shot);
  const second = buildNextRunPrompt(review, { ...shot, imagePrompt: first });
  const third = buildNextRunPrompt(review, { ...shot, imagePrompt: second });

  assert.equal(third.split('【基于真实结果的下一轮约束】').length - 1, 1, '只应保留最新一轮约束');
  assert.ok(third.startsWith(shot.imagePrompt.trim()));
  assert.equal(second.length, third.length, '重复写回不应让 Prompt 越来越长');
});
