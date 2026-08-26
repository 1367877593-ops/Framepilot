import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDirectorPlan } from '../lib/compile-director-plan';
import { applyDynamicEvaluation } from '../lib/evaluate-storyboard';
import { createFallbackPlan } from '../lib/fallback-director';
import {
  buildExportArtifacts,
  buildStoryboardCsv,
  buildVoiceoverSrt,
  sanitizeFilename,
} from '../lib/export-package';
import type { DirectorInput } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作清晨氛围短片，用一杯咖啡表达慢下来',
  platform: '小红书',
  duration: 20,
  goal: '品牌展示',
  audience: '22到30岁的都市女性',
  style: '温暖治愈的新中式电影感',
};

test('CSV 带 BOM 并正确转义逗号与引号', () => {
  const plan = createFallbackPlan(input);
  plan.shots[0].visual = '咖啡杯, 上面写着 "慢"';
  const csv = buildStoryboardCsv(plan);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /"咖啡杯, 上面写着 ""慢"""/);
});

test('SRT 时间轴按镜头时长连续累加', () => {
  const plan = createFallbackPlan(input);
  plan.shots[0].duration = 4;
  plan.shots[1].duration = 3;
  plan.shots[0].voiceover = '第一句';
  plan.shots[1].voiceover = '第二句';
  const srt = buildVoiceoverSrt(plan);
  assert.match(srt, /00:00:00,000 --> 00:00:04,000\n第一句/);
  assert.match(srt, /00:00:04,000 --> 00:00:07,000\n第二句/);
});

test('制作包包含五种可交付文件', () => {
  const plan = createFallbackPlan(input);
  const artifacts = buildExportArtifacts({ input, plan, reviews: [] });
  assert.deepEqual(artifacts.map((artifact) => artifact.extension), ['md', 'csv', 'json', 'srt', 'txt']);
  assert.doesNotMatch(sanitizeFilename('品牌/短片:*?'), /[/:*?]/);
  const json = JSON.parse(artifacts.find((artifact) => artifact.id === 'json')?.content ?? '{}');
  assert.equal(json.plan.title, plan.title);
});

test('导出包含中英双语 Prompt 与平台标注', () => {
  const brief: DirectorInput = {
    idea: '为一家新中式咖啡店制作一条 20 秒的小红书短片，希望安静克制。',
    platform: '小红书', duration: 20, goal: '品牌展示',
    audience: '22到32岁关注生活方式的城市女性', style: '安静克制',
  };
  const compiled = applyDynamicEvaluation(brief, compileDirectorPlan(brief, createFallbackPlan(brief)).plan);
  const withCover = {
    ...compiled,
    shots: compiled.shots.map((shot, index) => ({ ...shot, isCoverFrame: index === 2 })),
  };
  const artifacts = buildExportArtifacts({ input: brief, plan: withCover, reviews: [], preset: 'runway' });

  const markdown = artifacts.find((item) => item.id === 'markdown')!.content;
  assert.match(markdown, /\*\*EN\*\*/, 'Markdown 缺英文 Prompt');
  assert.match(markdown, /\*\*中文\*\*/, 'Markdown 缺中文 Prompt');
  assert.match(markdown, /封面帧/);
  assert.match(markdown, /钩子镜头/);
  assert.match(markdown, /安全区/);
  assert.match(markdown, /一致性锚点/);
  assert.ok(markdown.includes(withCover.shots[0].prompts.video.en));

  const csv = artifacts.find((item) => item.id === 'csv')!.content;
  assert.match(csv, /视频Prompt_EN/);
  assert.match(csv, /视频Prompt_ZH/);
  assert.match(csv, /封面帧/);

  const txt = artifacts.find((item) => item.id === 'prompts')!.content;
  assert.match(txt, /ENGLISH PROMPTS/);
  assert.match(txt, /中文 PROMPT/);

  const json = JSON.parse(artifacts.find((item) => item.id === 'json')!.content);
  assert.equal(json.targetModel, 'runway');
  assert.ok(json.generationPlan.totalAttempts > 0);
  assert.ok(json.plan.shots[0].prompts.video.en.length > 0);
  assert.ok(json.platform.rule.hookWindowSeconds > 0);
});
