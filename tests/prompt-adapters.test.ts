import assert from 'node:assert/strict';
import test from 'node:test';
import { createFallbackPlan } from '../lib/fallback-director';
import { adaptPlanPrompts, buildAdaptedPromptText } from '../lib/prompt-adapters';
import type { DirectorInput } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作清晨氛围短片，用一杯咖啡表达慢下来',
  platform: '小红书',
  duration: 20,
  goal: '品牌展示',
  audience: '22到30岁的都市女性',
  style: '温暖治愈的新中式电影感',
};
const plan = createFallbackPlan(input);

test('三种适配器都保留完整镜头数量', () => {
  for (const target of ['jimeng', 'kling', 'runway'] as const) {
    const result = adaptPlanPrompts(plan, target);
    assert.equal(result.shots.length, plan.shots.length);
    assert.ok(result.shots.every((shot) => shot.videoPrompt.length > 20));
  }
});

test('Runway 图生视频适配只描述正向运动，不输出负面 Prompt', () => {
  const result = adaptPlanPrompts(plan, 'runway');
  assert.ok(result.shots.every((shot) => shot.negativePrompt === ''));
  assert.match(result.shots[0].videoPrompt, /The camera/);
  assert.match(result.shots[0].videoPrompt, /The subject/);
});

test('适配后的整包文本包含工具与全部镜头', () => {
  const result = adaptPlanPrompts(plan, 'jimeng');
  const text = buildAdaptedPromptText(result);
  assert.match(text, /即梦 \/ Seedance/);
  assert.match(text, new RegExp(plan.shots.at(-1)?.title ?? 'never'));
});
