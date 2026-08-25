import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDirectorPlan } from '../lib/compile-director-plan';
import { createFallbackPlan } from '../lib/fallback-director';
import { annotatePlatform, platformRules, safeAreaHint } from '../lib/platform-rules';
import type { DirectorInput, Shot } from '../lib/storyboard';

const brief = (platform: DirectorInput['platform']): DirectorInput => ({
  idea: '为一家新中式咖啡店制作一条 20 秒短片，希望安静克制。',
  platform, duration: 20, goal: '品牌展示',
  audience: '22到32岁关注生活方式的城市女性', style: '安静克制',
});

const shotsFor = (platform: DirectorInput['platform']) =>
  compileDirectorPlan(brief(platform), createFallbackPlan(brief(platform))).plan.shots;

test('三个平台的钩子窗口与安全区各不相同', () => {
  const windows = new Set(Object.values(platformRules).map((rule) => rule.hookWindowSeconds));
  assert.equal(windows.size, 3, '平台差异必须落到具体数值，不能只是文案不同');
  assert.ok(platformRules.抖音.safeArea.bottom > platformRules.小红书.safeArea.bottom);
});

test('钩子镜头按平台的时间窗划定', () => {
  const list = shotsFor('小红书');
  const xhs = annotatePlatform(list, brief('小红书'));
  const douyin = annotatePlatform(list, brief('抖音'));

  assert.ok(xhs.hookShotIds.length >= 1);
  // 抖音窗口更长，覆盖的镜头不会更少
  assert.ok(douyin.hookShotIds.length >= xhs.hookShotIds.length);
});

test('第一镜超过钩子窗口时给出可执行提示', () => {
  const list = shotsFor('小红书');
  const slow: Shot[] = [{ ...list[0], duration: 6 }, ...list.slice(1)];
  const issue = annotatePlatform(slow, brief('小红书')).issues.find(
    (item) => item.code === 'platform:slow-hook',
  );

  assert.ok(issue);
  assert.equal(issue!.autoFix?.action, 'split-shot');
  assert.match(issue!.message, /1\.5 秒/);
});

test('没指定封面帧时推荐一个候选，指定后不再提示', () => {
  const list = shotsFor('小红书');
  const before = annotatePlatform(list, brief('小红书'));
  assert.ok(before.coverCandidateId);
  assert.equal(before.coverFrameId, null);
  assert.ok(before.issues.some((issue) => issue.code === 'platform:no-cover-frame'));

  const marked = list.map((shot) => ({ ...shot, isCoverFrame: shot.id === before.coverCandidateId }));
  const after = annotatePlatform(marked, brief('小红书'));
  assert.equal(after.coverFrameId, before.coverCandidateId);
  assert.ok(!after.issues.some((issue) => issue.code === 'platform:no-cover-frame'));
});

test('TikTok 提示国内特有文化符号，小红书不提示', () => {
  const list = shotsFor('TikTok');
  const withMarker = list.map((shot, index) =>
    index === 0 ? { ...shot, voiceover: '这家老字号新中式咖啡店' } : shot,
  );

  assert.ok(annotatePlatform(withMarker, brief('TikTok')).issues.some(
    (issue) => issue.code === 'platform:local-culture',
  ));
  assert.ok(!annotatePlatform(withMarker, brief('小红书')).issues.some(
    (issue) => issue.code === 'platform:local-culture',
  ));
});

test('安全区提示给出具体像素而不是「注意安全区」', () => {
  const hint = safeAreaHint(platformRules.抖音);
  assert.match(hint, /\d+px/);
  assert.match(hint, /9:16/);
});
