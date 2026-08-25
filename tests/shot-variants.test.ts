import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDirectorPlan } from '../lib/compile-director-plan';
import { createFallbackPlan } from '../lib/fallback-director';
import { buildShotVariants, lockVariant, unlockVariant } from '../lib/shot-variants';
import type { DirectorInput, Shot } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作一条 20 秒的小红书短片，希望安静、治愈、有电影感。',
  platform: '小红书', duration: 20, goal: '品牌展示',
  audience: '22到32岁关注生活方式的城市女性', style: '安静、治愈、有电影感',
};

const plan = () => compileDirectorPlan(input, createFallbackPlan(input)).plan;

test('每个镜头恰好两个变体，不多不少', () => {
  const compiled = plan();
  for (const shot of compiled.shots) {
    const variants = buildShotVariants(shot, compiled.styleBible, input);
    assert.equal(variants.length, 2);
    assert.deepEqual(variants.map((variant) => variant.id), ['A', 'B']);
  }
});

test('稳的那个幅度更小，险的那个视觉主张更强', () => {
  const compiled = plan();
  const [safe, bold] = buildShotVariants(compiled.shots[0], compiled.styleBible, input);

  assert.equal(safe.shot.motion.cameraAmplitude, 'subtle');
  assert.notEqual(bold.shot.motion.cameraAmplitude, 'subtle');
  assert.ok(bold.whyDifferent.length > 10);
  assert.notEqual(safe.prompts.video.en, bold.prompts.video.en);
});

test('whyDifferent 说明的是差异本身而不是空话', () => {
  const compiled = plan();
  for (const shot of compiled.shots) {
    const [, bold] = buildShotVariants(shot, compiled.styleBible, input);
    assert.doesNotMatch(bold.whyDifferent, /更好|更棒|效果更佳/);
    assert.match(bold.whyDifferent, /运镜|推镜|环绕|手持|升降|幅度|变焦|摇摄|横移/);
  }
});

test('短镜头不给强烈幅度：注定失败的选项不算选项', () => {
  const compiled = plan();
  const short: Shot = { ...compiled.shots[0], duration: 2 };
  const [, bold] = buildShotVariants(short, compiled.styleBible, input);

  assert.notEqual(bold.shot.motion.cameraAmplitude, 'dramatic');
});

const ctx = (bible: ReturnType<typeof plan>['styleBible']) => ({ bible, input });

test('锁定变体后再次派生仍以原始快照为基准，不会一路漂走', () => {
  const compiled = plan();
  const original = compiled.shots[0];
  const [, bold] = buildShotVariants(original, compiled.styleBible, input);

  const locked = lockVariant(original, bold, ctx(compiled.styleBible));
  assert.equal(locked.lockedVariant, 'B');
  assert.deepEqual(locked.variantBase, { motion: original.motion, camera: original.camera });

  // 从锁定后的镜头再派生，两个变体应与第一次完全一致
  const [safeAgain, boldAgain] = buildShotVariants(locked, compiled.styleBible, input);
  assert.equal(boldAgain.shot.motion.camera, bold.shot.motion.camera);
  assert.equal(boldAgain.shot.motion.cameraAmplitude, bold.shot.motion.cameraAmplitude);
  assert.equal(safeAgain.shot.motion.camera, original.motion.camera);
});

test('再点一次同一个变体等于解锁，恢复到原始动态语义', () => {
  const compiled = plan();
  const original = compiled.shots[0];
  const [, bold] = buildShotVariants(original, compiled.styleBible, input);

  const locked = lockVariant(original, bold, ctx(compiled.styleBible));
  const restored = lockVariant(locked, bold, ctx(compiled.styleBible));

  assert.equal(restored.lockedVariant, null);
  assert.equal(restored.variantBase, null);
  assert.deepEqual(restored.motion, original.motion);
});

test('解锁会连 Prompt 一起重新编译，不留下「显示未锁定、用的却是变体 Prompt」的镜头', () => {
  const compiled = plan();
  const original = compiled.shots[0];
  const [, bold] = buildShotVariants(original, compiled.styleBible, input);

  const locked = lockVariant(original, bold, ctx(compiled.styleBible));
  assert.notEqual(locked.prompts.video.en, original.prompts.video.en, '锁定应当改变 Prompt');

  const restored = lockVariant(locked, bold, ctx(compiled.styleBible));
  assert.equal(restored.prompts.video.en, original.prompts.video.en, 'Prompt 必须跟着回到原始');
  assert.equal(restored.videoPrompt, original.videoPrompt);
  assert.equal(restored.camera, original.camera);
});

test('未锁定过的镜头解锁是安全的空操作', () => {
  const compiled = plan();
  const restored = unlockVariant(compiled.shots[0], ctx(compiled.styleBible));
  assert.equal(restored.lockedVariant, null);
  assert.deepEqual(restored.motion, compiled.shots[0].motion);
});

test('变体的 Prompt 与镜头文本字段保持同步', () => {
  const compiled = plan();
  const [safe, bold] = buildShotVariants(compiled.shots[1], compiled.styleBible, input);

  for (const variant of [safe, bold]) {
    assert.equal(variant.shot.videoPrompt, variant.prompts.video.zh);
    assert.equal(variant.shot.imagePrompt, variant.prompts.image.zh);
    assert.ok(variant.prompts.video.en.length > 0);
  }
});
