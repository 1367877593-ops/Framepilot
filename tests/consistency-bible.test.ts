import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDirectorPlan } from '../lib/compile-director-plan';
import {
  bibleHasContent,
  buildAnchorBlock,
  buildContinuityLinks,
  deriveConsistencyBible,
  emptyConsistencyBible,
} from '../lib/consistency-bible';
import { createFallbackPlan } from '../lib/fallback-director';
import type { ReferenceContext } from '../lib/reference-library';
import type { DirectorInput } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作一条 20 秒的小红书短片，希望安静、治愈、有电影感。',
  platform: '小红书', duration: 20, goal: '品牌展示',
  audience: '22到32岁关注生活方式的城市女性', style: '安静、治愈、有电影感',
};

const references: ReferenceContext[] = [
  {
    label: '手冲陶杯',
    role: 'product',
    description: '哑光米白陶杯，杯口有一道靛蓝细线，无品牌文字',
    locks: ['杯身米白', '杯口靛蓝细线', '杯型不变'],
  },
  {
    label: '临街转角店',
    role: 'scene',
    description: '临街转角，深胡桃木吧台在画面左侧，木格窗在右',
    locks: ['吧台在左', '木格窗在右'],
  },
];

test('空 Bible 不往 Prompt 里注入任何内容', () => {
  const empty = emptyConsistencyBible();
  assert.equal(bibleHasContent(empty), false);
  assert.equal(buildAnchorBlock(empty, 'zh'), '');
  assert.equal(buildAnchorBlock(empty, 'en'), '');
});

test('参考素材优先成为锚点：那是用户确认过的，不是模型猜的', () => {
  const plan = createFallbackPlan(input);
  const bible = deriveConsistencyBible({ styleBible: plan.styleBible, references });

  assert.equal(bible.props.length, 1);
  assert.equal(bible.props[0].label, '手冲陶杯');
  assert.match(bible.props[0].anchorDescription, /靛蓝细线/);
  assert.match(bible.space.anchorDescription, /深胡桃木吧台/);
  assert.deepEqual(bible.space.keyLandmarks, ['吧台在左', '木格窗在右']);
});

test('已有的人工编辑不会被推导覆盖', () => {
  const plan = createFallbackPlan(input);
  const edited = { ...emptyConsistencyBible(), lightingRule: '只用一盏窗光，不补光' };
  const bible = deriveConsistencyBible({ styleBible: plan.styleBible, references, existing: edited });

  assert.equal(bible.lightingRule, '只用一盏窗光，不补光');
});

test('同一段锚点文本逐字注入每一个镜头', () => {
  const compiled = compileDirectorPlan(input, createFallbackPlan(input), references).plan;
  const anchor = buildAnchorBlock(compiled.consistency, 'zh');

  assert.ok(anchor.length > 0);
  for (const shot of compiled.shots) {
    assert.ok(shot.prompts.image.zh.includes(anchor), `${shot.title} 的图片 Prompt 缺锚点`);
    assert.ok(shot.prompts.video.zh.includes(anchor), `${shot.title} 的视频 Prompt 缺锚点`);
  }
});

test('锚点在所有镜头里是完全相同的字符串，不是五个版本', () => {
  const compiled = compileDirectorPlan(input, createFallbackPlan(input), references).plan;
  const marker = '【一致性锚点】';
  const blocks = compiled.shots.map((shot) => shot.prompts.video.zh.split(marker)[1]);

  assert.equal(new Set(blocks).size, 1, '锚点段落出现了多个版本');
});

test('英文锚点用英文标记，不往英文 Prompt 里塞中文方括号词', () => {
  const compiled = compileDirectorPlan(input, createFallbackPlan(input)).plan;
  for (const shot of compiled.shots) {
    assert.doesNotMatch(shot.prompts.video.en, /【/);
    assert.doesNotMatch(shot.prompts.image.en, /【/);
  }
});

test('首尾帧衔接：镜头 N 的结束状态成为 N+1 的起始状态', () => {
  const compiled = compileDirectorPlan(input, createFallbackPlan(input)).plan;
  const links = buildContinuityLinks(compiled.shots);

  assert.equal(links.length, compiled.shots.length - 1);
  assert.equal(links[0].previousEnd, compiled.shots[0].motion.temporalArc.end);

  // 第一个镜头没有上一镜，不该出现承接段落
  assert.doesNotMatch(compiled.shots[0].prompts.video.zh, /承接上一镜/);
  assert.match(compiled.shots[1].prompts.video.zh, /承接上一镜/);
  assert.ok(compiled.shots[1].prompts.video.zh.includes(compiled.shots[0].motion.temporalArc.end));
});

test('色板锚点用风格方向的 hex 色卡而不是再描述一遍', async () => {
  const { applyStyleDirection, findStyleDirection } = await import('../lib/style-directions');
  const direction = findStyleDirection('warm-film')!;
  const directed = applyStyleDirection(createFallbackPlan(input), direction);

  assert.equal(directed.consistency.palette.primary, direction.swatch[0]);
  assert.match(buildAnchorBlock(directed.consistency, 'zh'), /#/);
});
