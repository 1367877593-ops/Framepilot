import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDirectorPlan } from '../lib/compile-director-plan';
import { createFallbackPlan } from '../lib/fallback-director';
import { validateShotPrompts } from '../lib/motion-validator';
import { detectPlanRisks } from '../lib/risk-rules';
import { applyShotFix, type ShotFixAction } from '../lib/shot-fixes';
import type { DirectorInput, Shot } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作一条 20 秒短片，希望安静克制。',
  platform: '小红书', duration: 20, goal: '品牌展示',
  audience: '22到32岁关注生活方式的城市女性', style: '安静克制',
};

const plan = () => compileDirectorPlan(input, createFallbackPlan(input)).plan;

/**
 * 这条是回归测试。
 * 动态语义校验器发出的修复动作曾经没有对应实现，按钮点下去什么都不会发生，
 * 而 UI 上看不出区别——每一个 autoFix 都必须被执行器认得。
 */
test('所有校验器发出的修复动作都能被执行器认出来', () => {
  const compiled = plan();
  const broken: Shot[] = compiled.shots.map((shot) => ({
    ...shot,
    camera: '缓慢向前推进',
    motion: {
      ...shot.motion,
      camera: 'static',
      subjectAction: '',
      subjectActionEn: '',
      ambientMotion: [],
      ambientMotionEn: [],
      cameraAmplitude: 'dramatic',
      temporalArc: { start: '', end: '', startEn: '', endEn: '' },
    },
    duration: 2,
    prompts: { ...shot.prompts, video: { en: 'A cup on a table.', zh: '一个杯子在桌上。' } },
  }));

  const issues = [...validateShotPrompts(broken), ...detectPlanRisks(broken)];
  assert.ok(issues.length > 0, '这份坏方案应当触发若干问题');

  for (const issue of issues) {
    if (!issue.autoFix) continue;
    const target = broken.find((shot) => shot.id === issue.shotId)!;
    const outcome = applyShotFix(
      target,
      issue.autoFix.action as ShotFixAction,
      { ...issue.autoFix.payload, field: issue.field },
    );
    assert.notEqual(outcome.kind, 'unhandled', `动作 ${issue.autoFix.action} 没有实现`);
  }
});

test('补环境动态真的补上了，且不覆盖已有的', () => {
  const compiled = plan();
  const bare: Shot = {
    ...compiled.shots[0],
    motion: { ...compiled.shots[0].motion, ambientMotion: [], ambientMotionEn: [] },
  };
  const filled = applyShotFix(bare, 'add-ambient-motion');
  assert.equal(filled.kind, 'shot');
  assert.ok(filled.kind === 'shot' && filled.shot.motion.ambientMotion.length > 0);

  const existing = applyShotFix(compiled.shots[0], 'add-ambient-motion');
  assert.ok(existing.kind === 'shot' && existing.shot.motion.ambientMotion.length === compiled.shots[0].motion.ambientMotion.length);
});

test('推导时间演进会写出两个不同的状态', () => {
  const compiled = plan();
  const flat: Shot = {
    ...compiled.shots[0],
    motion: { ...compiled.shots[0].motion, temporalArc: { start: '', end: '', startEn: '', endEn: '' } },
  };
  const outcome = applyShotFix(flat, 'derive-temporal-arc');
  assert.ok(outcome.kind === 'shot');
  const arc = outcome.kind === 'shot' ? outcome.shot.motion.temporalArc : null;
  assert.ok(arc && arc.start && arc.end && arc.start !== arc.end);
});

test('换运镜会换成一个不同的运镜，并同步文字描述', () => {
  const compiled = plan();
  const outcome = applyShotFix(compiled.shots[0], 'vary-camera');
  assert.ok(outcome.kind === 'shot');
  if (outcome.kind !== 'shot') return;
  assert.notEqual(outcome.shot.motion.camera, compiled.shots[0].motion.camera);
  assert.notEqual(outcome.shot.camera, compiled.shots[0].camera);
});

test('从文字描述反推运镜', () => {
  const compiled = plan();
  const mismatched: Shot = {
    ...compiled.shots[0],
    camera: '缓慢环绕主体',
    motion: { ...compiled.shots[0].motion, camera: 'static' },
  };
  const outcome = applyShotFix(mismatched, 'derive-camera');
  assert.ok(outcome.kind === 'shot' && outcome.shot.motion.camera === 'orbit');
});

test('加强负面约束不会重复叠加同一句', () => {
  const compiled = plan();
  const once = applyShotFix(compiled.shots[0], 'strengthen-negative', { terms: '凭空出现的物体' });
  assert.ok(once.kind === 'shot');
  const twice = once.kind === 'shot'
    ? applyShotFix(once.shot, 'strengthen-negative', { terms: '凭空出现的物体' })
    : null;
  assert.ok(twice?.kind === 'shot');
  if (once.kind === 'shot' && twice?.kind === 'shot') {
    assert.equal(twice.shot.negativePrompt, once.shot.negativePrompt);
  }
});

test('精简动作只留第一个核心动作', () => {
  const compiled = plan();
  const overloaded: Shot = {
    ...compiled.shots[0],
    motion: { ...compiled.shots[0].motion, subjectAction: '推开门，然后走向吧台，接着放下背包' },
  };
  const outcome = applyShotFix(overloaded, 'simplify-action');
  assert.ok(outcome.kind === 'shot' && outcome.shot.motion.subjectAction === '推开门');
  assert.ok(outcome.kind === 'shot' && outcome.shot.action === '推开门');
});

test('泛化词一键展开作用在正确的语言与槽位上', () => {
  const compiled = plan();
  const vague: Shot = {
    ...compiled.shots[0],
    prompts: {
      ...compiled.shots[0].prompts,
      video: { en: 'a cinematic shot of a cup', zh: '一个很有电影感的杯子' },
    },
  };
  const en = applyShotFix(vague, 'expand-vague-term', { code: 'cinematic', field: 'prompts.video.en' });
  assert.ok(en.kind === 'shot');
  if (en.kind === 'shot') {
    assert.match(en.shot.prompts.video.en, /35mm lens/);
    assert.equal(en.shot.prompts.video.zh, vague.prompts.video.zh, '不该动另一个语言版本');
  }
});
