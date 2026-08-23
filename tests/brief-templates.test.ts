import assert from 'node:assert/strict';
import test from 'node:test';
import { briefTemplates, defaultBriefTemplate, validateBriefTemplates } from '../lib/brief-templates';
import { createFallbackPlan } from '../lib/fallback-director';
import { MAX_SHOT_COUNT, MIN_SHOT_COUNT, SHOT_MAX_DURATION, SHOT_MIN_DURATION, totalDuration } from '../lib/shot-timing';
import { DirectorInputSchema } from '../lib/storyboard';

test('每个模板都是一份合法 Brief', () => {
  assert.ok(briefTemplates.length >= 5, '模板数量应当足够覆盖不同场景');
  for (const result of validateBriefTemplates()) {
    assert.equal(result.valid, true, `${result.id} 必须通过 DirectorInputSchema`);
  }
  assert.equal(DirectorInputSchema.safeParse(defaultBriefTemplate.input).success, true);
});

test('模板覆盖不同平台、时长与创作目标', () => {
  const platforms = new Set(briefTemplates.map((item) => item.input.platform));
  const goals = new Set(briefTemplates.map((item) => item.input.goal));
  const durations = new Set(briefTemplates.map((item) => item.input.duration));

  assert.ok(platforms.size >= 3, '应当覆盖小红书、抖音与 TikTok');
  assert.ok(goals.size >= 3, '应当覆盖多种创作目标');
  assert.ok(durations.size >= 3, '应当覆盖不同时长');
});

test('每个模板都能生成一份自洽的离线方案', () => {
  for (const template of briefTemplates) {
    const plan = createFallbackPlan(template.input);
    const durations = plan.shots.map((shot) => shot.duration);

    assert.equal(
      totalDuration(plan.shots),
      template.input.duration,
      `${template.id} 的总时长必须闭合`,
    );
    assert.ok(
      durations.every((duration) => duration >= SHOT_MIN_DURATION && duration <= SHOT_MAX_DURATION),
      `${template.id} 的每个镜头都必须落在 ${SHOT_MIN_DURATION}—${SHOT_MAX_DURATION} 秒`,
    );
    assert.ok(
      plan.shots.length >= MIN_SHOT_COUNT && plan.shots.length <= MAX_SHOT_COUNT,
      `${template.id} 的镜头数量必须在 Schema 允许范围内`,
    );
    assert.equal(
      new Set(plan.shots.map((shot) => shot.visual)).size,
      plan.shots.length,
      `${template.id} 不应出现重复画面`,
    );
  }
});

test('长片会拆出更多镜头，而不是生成超过 8 秒的镜头', () => {
  const base = {
    idea: '为一家新中式咖啡店制作清晨氛围短片，用一杯咖啡表达慢下来',
    platform: '小红书' as const,
    goal: '品牌展示' as const,
    audience: '22到30岁的都市女性',
    style: '温暖治愈的新中式电影感',
  };

  // 10—30 秒沿用原有的 5 镜头蓝图，行为不变
  for (const duration of [10, 15, 20, 30]) {
    assert.equal(createFallbackPlan({ ...base, duration }).shots.length, 5);
  }

  const long = createFallbackPlan({ ...base, duration: 60 });
  assert.ok(long.shots.length > 5, '60 秒必须拆得更细');
  assert.ok(long.shots.every((shot) => shot.duration <= SHOT_MAX_DURATION));
  assert.equal(totalDuration(long.shots), 60);
});
