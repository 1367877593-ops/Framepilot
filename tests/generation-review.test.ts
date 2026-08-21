import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateGenerationScore,
  defaultReviewMetrics,
  GenerationReviewSchema,
} from '../lib/generation-review';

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
