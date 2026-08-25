import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDirectorPlan } from '../lib/compile-director-plan';
import { createFallbackPlan } from '../lib/fallback-director';
import {
  buildGenerationPlan,
  maxSecondsPerRun,
  sliceDuration,
  summarizeGenerationPlan,
} from '../lib/generation-plan';
import type { DirectorInput } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作一条 60 秒的小红书长片，希望安静、治愈。',
  platform: '小红书', duration: 60, goal: '品牌展示',
  audience: '22到32岁关注生活方式的城市女性', style: '安静克制',
};

const shots = () => compileDirectorPlan(input, createFallbackPlan(input)).plan.shots;

test('不超过上限的镜头不切片', () => {
  assert.deepEqual(sliceDuration(6, 8), [6]);
});

test('切片总时长严格等于镜头时长，段数最少', () => {
  for (const [duration, limit] of [[20, 8], [15, 6], [9.5, 4], [12, 10]] as const) {
    const parts = sliceDuration(duration, limit);
    const sum = Number(parts.reduce((total, item) => total + item, 0).toFixed(1));
    assert.equal(sum, duration, `${duration} 秒切成 ${parts.join('+')} 后总和对不上`);
    assert.equal(parts.length, Math.ceil(duration / limit));
    assert.ok(parts.every((part) => part <= limit + 0.1), `有一段超过上限：${parts.join('+')}`);
  }
});

test('不同模型的单次上限不同，切片结果跟着变', () => {
  assert.ok(maxSecondsPerRun('hailuo') < maxSecondsPerRun('runway'));
  const list = shots();
  const hailuo = buildGenerationPlan(list, 'hailuo');
  const runway = buildGenerationPlan(list, 'runway');
  assert.ok(hailuo.totalSegments >= runway.totalSegments);
});

test('生成次数按 1.5 倍重试预留，不按 1.0 倍报', () => {
  const plan = buildGenerationPlan(shots(), 'runway');
  for (const item of plan.shots) {
    assert.equal(item.attempts, Math.ceil(item.segments * 1.5));
    assert.ok(item.attempts >= item.segments);
  }
});

test('未勾选的镜头不计入成本', () => {
  const list = shots();
  const all = buildGenerationPlan(list, 'runway');
  const partial = buildGenerationPlan(list, 'runway', [list[0].id]);

  assert.equal(partial.selectedShots, 1);
  assert.ok(partial.totalAttempts < all.totalAttempts);
  assert.equal(partial.totalSeconds, list[0].duration);
});

test('一个都不勾选时明确说明不会产生消耗', () => {
  const plan = buildGenerationPlan(shots(), 'runway', []);
  assert.equal(plan.totalAttempts, 0);
  assert.match(summarizeGenerationPlan(plan), /不会产生生成消耗/);
});

test('汇总句给出镜头数、总时长、段数与预计次数', () => {
  const summary = summarizeGenerationPlan(buildGenerationPlan(shots(), 'hailuo'));
  assert.match(summary, /个镜头/);
  assert.match(summary, /段生成/);
  assert.match(summary, /预计跑 \d+ 次/);
});
