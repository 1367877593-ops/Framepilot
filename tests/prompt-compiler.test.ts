import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDirectorPlan } from '../lib/compile-director-plan';
import { createFallbackPlan } from '../lib/fallback-director';
import { compileShotPrompts, estimateTokens, preferredLanguage } from '../lib/prompt-compiler';
import { countVagueTerms } from '../lib/prompt-lint';
import type { DirectorInput } from '../lib/storyboard';

/** 验收标准指定的默认 Brief。 */
const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作一条 20 秒的小红书短片，希望安静、治愈、有电影感。',
  platform: '小红书',
  duration: 20,
  goal: '品牌展示',
  audience: '22到32岁关注生活方式的城市女性',
  style: '安静、治愈、有电影感',
};

const CJK = /[一-鿿]/;

test('每个镜头都产出中英双语 Prompt，且两版不是同一串文本', () => {
  const plan = compileDirectorPlan(input, createFallbackPlan(input)).plan;

  for (const shot of plan.shots) {
    assert.ok(shot.prompts.image.en.length > 0, `${shot.title} 缺英文图片 Prompt`);
    assert.ok(shot.prompts.image.zh.length > 0, `${shot.title} 缺中文图片 Prompt`);
    assert.ok(shot.prompts.video.en.length > 0, `${shot.title} 缺英文视频 Prompt`);
    assert.ok(shot.prompts.video.zh.length > 0, `${shot.title} 缺中文视频 Prompt`);
    assert.notEqual(shot.prompts.video.en, shot.prompts.video.zh);
  }
});

test('英文版是地道英文而不是夹带中文的直译腔', () => {
  const plan = compileDirectorPlan(input, createFallbackPlan(input)).plan;

  for (const shot of plan.shots) {
    assert.ok(!CJK.test(shot.prompts.image.en), `${shot.title} 英文图片 Prompt 混入中文：${shot.prompts.image.en}`);
    assert.ok(!CJK.test(shot.prompts.video.en), `${shot.title} 英文视频 Prompt 混入中文：${shot.prompts.video.en}`);
  }
});

test('动态语义独立成句且前置，不埋在形容词堆里', () => {
  const plan = compileDirectorPlan(input, createFallbackPlan(input)).plan;

  for (const shot of plan.shots) {
    const en = shot.prompts.video.en;
    assert.match(en, /Camera: /, `${shot.title} 英文视频 Prompt 缺独立的运镜句`);
    // 运镜句必须出现在光影句之前：动态在前，静态修饰在后
    assert.ok(
      en.indexOf('Camera: ') < en.indexOf('Lighting: '),
      `${shot.title} 的运镜句排在了光影句后面`,
    );
    assert.match(shot.prompts.video.zh, /运镜|【运镜】/);
  }
});

test('时间演进写进 Prompt，说明这几秒从什么变成什么', () => {
  const plan = compileDirectorPlan(input, createFallbackPlan(input)).plan;

  for (const shot of plan.shots) {
    assert.match(
      shot.prompts.video.en,
      new RegExp(`Over the ${shot.duration} seconds`),
      `${shot.title} 英文版缺时间演进`,
    );
    assert.match(shot.prompts.video.zh, new RegExp(`这 ${shot.duration} 秒内`));
  }
});

test('全片 Prompt 里的泛化评价词数量为 0', () => {
  const plan = compileDirectorPlan(input, createFallbackPlan(input)).plan;
  const everything = plan.shots
    .flatMap((shot) => [
      shot.prompts.image.en, shot.prompts.image.zh,
      shot.prompts.video.en, shot.prompts.video.zh,
    ])
    .join('\n');

  assert.equal(countVagueTerms(everything), 0, `仍有泛化词：${everything.slice(0, 400)}`);
});

test('图片 Prompt 只描述静态首帧，不写时长与摄像机运动', () => {
  const plan = compileDirectorPlan(input, createFallbackPlan(input)).plan;

  for (const shot of plan.shots) {
    assert.doesNotMatch(shot.prompts.image.zh, /这 \d+ 秒内/);
    assert.doesNotMatch(shot.prompts.image.en, /Over the \d+ seconds/);
    assert.match(shot.prompts.image.en, /Static first frame/);
  }
});

test('模型方言改变运镜措辞但不改变镜头语义', () => {
  const plan = compileDirectorPlan(input, createFallbackPlan(input)).plan;
  const shot = plan.shots.find((item) => item.motion.camera === 'push_in');
  assert.ok(shot, '样例方案里应当有一个推镜');

  const runway = compileShotPrompts({ shot, bible: plan.styleBible, input, preset: 'runway' });
  const kling = compileShotPrompts({ shot, bible: plan.styleBible, input, preset: 'kling' });

  assert.match(runway.video.en, /push in/);
  assert.match(kling.video.zh, /镜头推进/);
  // Runway 图生视频不接受负面 Prompt
  assert.equal(runway.negative.en, '');
  assert.ok(kling.negative.zh.length > 0);
});

test('模型预设决定先看哪个语言版本', () => {
  assert.equal(preferredLanguage('runway'), 'en');
  assert.equal(preferredLanguage('kling'), 'zh');
  assert.equal(preferredLanguage('jimeng'), 'zh');
});

test('token 估算区分中英文密度', () => {
  assert.ok(estimateTokens('a'.repeat(400)) < estimateTokens('镜'.repeat(400)));
  assert.equal(estimateTokens(''), 0);
});
