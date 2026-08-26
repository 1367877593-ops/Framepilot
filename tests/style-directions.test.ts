import assert from 'node:assert/strict';
import test from 'node:test';
import { createFallbackPlan } from '../lib/fallback-director';
import {
  STYLE_DIRECTIONS,
  applyStyleDirection,
  describeDirection,
  findStyleDirection,
  platformFit,
  suggestStyleDirections,
} from '../lib/style-directions';
import type { DirectorInput } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作一条 20 秒的小红书短片，希望安静、治愈、有电影感。',
  platform: '小红书', duration: 20, goal: '品牌展示',
  audience: '22到32岁关注生活方式的城市女性', style: '安静、治愈、有电影感',
};

test('每次给出 3 个方向', () => {
  assert.equal(suggestStyleDirections(input).length, 3);
});

test('三个方向来自互斥的风格家族，不会是三个近义词', () => {
  const families = suggestStyleDirections(input).map((direction) => direction.family);
  assert.equal(new Set(families).size, 3, `家族重复：${families.join('、')}`);
});

test('Brief 命中的方向排在前面', () => {
  const directions = suggestStyleDirections(input);
  // 「新中式 / 咖啡 / 治愈」应当同时命中暖调胶片与水墨留白
  const ids = directions.map((direction) => direction.id);
  assert.ok(ids.includes('warm-film') || ids.includes('ink-negative-space'), ids.join('、'));
});

test('「都不是」会把这一批排除掉，不会随机重抽出同一批', () => {
  const first = suggestStyleDirections(input);
  const second = suggestStyleDirections(input, first.map((direction) => direction.id));

  assert.equal(second.length, 3);
  for (const direction of second) {
    assert.ok(!first.some((item) => item.id === direction.id), `${direction.id} 不该再出现`);
  }
});

test('候选池被排干净时回退到完整目录而不是返回空', () => {
  const all = STYLE_DIRECTIONS.map((direction) => direction.id);
  assert.equal(suggestStyleDirections(input, all).length, 3);
});

test('每个方向的关键词都是可执行描述，不含泛化评价词', () => {
  const banned = /电影感|高级感|氛围感|治愈感|有质感|4K|高清/;
  for (const direction of STYLE_DIRECTIONS) {
    assert.ok(direction.keywords.length >= 5, `${direction.name} 关键词少于 5 个`);
    assert.ok(direction.keywords.length <= 8, `${direction.name} 关键词超过 8 个`);
    for (const keyword of direction.keywords) {
      assert.doesNotMatch(keyword, banned, `${direction.name} 的「${keyword}」是评价词`);
    }
    assert.equal(direction.swatch.length >= 3, true);
  }
});

test('选定方向会覆盖视觉圣经，但不动一致性锁', () => {
  const plan = createFallbackPlan(input);
  const locks = [...plan.styleBible.consistencyLocks];
  const direction = findStyleDirection('cool-minimal')!;

  const directed = applyStyleDirection(plan, direction);
  assert.equal(directed.styleBible.palette, direction.bible.palette);
  assert.equal(directed.styleBible.lightingEn, direction.bible.lightingEn);
  assert.deepEqual(directed.styleBible.lensSet, direction.bible.lensSet);
  assert.deepEqual(directed.styleBible.consistencyLocks, locks, '一致性锁属于另一层，不该被风格方向覆盖');
});

test('混入的关键词会写进质感描述，方向自带的不重复写一遍', () => {
  const plan = createFallbackPlan(input);
  const direction = findStyleDirection('warm-film')!;
  const mixed = applyStyleDirection(plan, direction, [...direction.keywords, '5600K 冷白光']);

  assert.match(mixed.styleBible.texture, /另外混入：5600K 冷白光/);
  assert.equal((mixed.styleBible.texture.match(/另外混入/g) ?? []).length, 1);
});

test('传给模型的方向说明包含定位、关键词与运镜倾向', () => {
  const direction = findStyleDirection('neon-night')!;
  const described = describeDirection(direction);

  assert.match(described, /高反差霓虹/);
  assert.match(described, /运镜倾向/);
  for (const keyword of direction.keywords) assert.ok(described.includes(keyword));
});

test('平台适配说明在不匹配时也给出可用的话术', () => {
  const direction = findStyleDirection('retro-tape')!;
  const fit = platformFit(direction, input);
  assert.ok(fit.length > 0);
  assert.match(fit, /小红书/);
});
