import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHOT_MAX_DURATION,
  SHOT_MIN_DURATION,
  createShotId,
  durationGap,
  rebalanceDurations,
  splitActionInTwo,
  splitDurationInTwo,
  totalDuration,
} from '../lib/shot-timing';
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

const durations = (values: number[]) => values.map((duration) => ({ duration }));

test('自动补齐把总时长精确拉回目标值', () => {
  for (const target of [15, 20, 30, 40]) {
    const shots = durations([4, 3, 5, 2, 6]);
    const balanced = rebalanceDurations(shots, target);
    assert.ok(balanced, `目标 ${target} 秒应当可以分配`);
    assert.equal(totalDuration(balanced), target);
    assert.ok(balanced.every((shot) => shot.duration >= SHOT_MIN_DURATION));
    assert.ok(balanced.every((shot) => shot.duration <= SHOT_MAX_DURATION));
    assert.ok(balanced.every((shot) => Number.isInteger(shot.duration * 2)), '时长应当落在 0.5 秒粒度');
  }
});

test('删除镜头后的缺口可以被自动补齐修复', () => {
  const plan = createFallbackPlan(input);
  const remaining = plan.shots.filter((_, index) => index !== 2);

  assert.equal(durationGap(remaining, input.duration), 4);
  const balanced = rebalanceDurations(remaining, input.duration);
  assert.ok(balanced);
  assert.equal(totalDuration(balanced), input.duration);
  assert.equal(durationGap(balanced, input.duration), 0);
});

test('镜头数量无法承载目标时长时拒绝分配', () => {
  // 5 个镜头最多承载 5 × 8 = 40 秒，45 秒必须先加镜头
  assert.equal(rebalanceDurations(durations([4, 3, 5, 2, 6]), 45), null);
  assert.equal(rebalanceDurations(durations([4, 4, 4]), 60), null);
  assert.equal(rebalanceDurations(durations([4, 4, 4, 4, 4, 4, 4, 4, 4, 4]), 5), null);
  assert.equal(rebalanceDurations([], 20), null);
});

test('已经闭合的方案不会被自动补齐改动', () => {
  const shots = durations([4, 4, 4, 4, 4]);
  assert.equal(rebalanceDurations(shots, 20), shots);
});

test('拆分镜头保持总时长不变，过短的镜头拒绝拆分', () => {
  assert.deepEqual(splitDurationInTwo(4), [2, 2]);
  assert.deepEqual(splitDurationInTwo(3), [1.5, 1.5]);
  assert.deepEqual(splitDurationInTwo(5), [2.5, 2.5]);
  assert.deepEqual(splitDurationInTwo(2), [1, 1]);
  assert.equal(splitDurationInTwo(1.5), null);
  assert.equal(splitDurationInTwo(1), null);

  const [first, second] = splitDurationInTwo(7) ?? [0, 0];
  assert.equal(first + second, 7);
});

test('动作链按连接词对半拆开，拆不开时留空给用户补写', () => {
  assert.deepEqual(
    splitActionInTwo('手从右侧进入并放下杯子，然后人物坐下'),
    ['手从右侧进入并放下杯子', '人物坐下'],
  );
  assert.deepEqual(splitActionInTwo('咖啡液持续落入杯中'), ['咖啡液持续落入杯中', '']);
});

test('新镜头 id 不会与已有镜头冲突', () => {
  const plan = createFallbackPlan(input);
  const id = createShotId(plan.shots);
  assert.ok(!plan.shots.some((shot) => shot.id === id));
});
