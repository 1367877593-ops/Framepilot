import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDirectorPlan, renderPlanPrompts } from '../lib/compile-director-plan';
import { createFallbackPlan } from '../lib/fallback-director';
import { countMovingSubjects, detectRisks } from '../lib/risk-rules';
import { applyShotFix, type ShotFixAction } from '../lib/shot-fixes';
import type { DirectorInput, Shot } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作一条 20 秒的小红书短片，希望安静、治愈。',
  platform: '小红书', duration: 20, goal: '品牌展示',
  audience: '22到32岁关注生活方式的城市女性', style: '安静克制',
};

const base = () => compileDirectorPlan(input, createFallbackPlan(input)).plan;
const codes = (shot: Shot) => detectRisks(shot).map((issue) => issue.code);

/** 测试只关心「改完的镜头长什么样」，把 outcome 拆开的活收在这里。 */
const fix = (shot: Shot, action: ShotFixAction, payload?: Record<string, unknown>) => {
  const outcome = applyShotFix(shot, action, payload);
  return outcome.kind === 'shot' ? outcome.shot : null;
};

test('每条风险都凑齐 what / why / fix 三要素', () => {
  const plan = base();
  const shot: Shot = { ...plan.shots[0], visual: '吧台上立着写有清晰的文字的木牌', framing: '特写' };

  for (const issue of detectRisks(shot)) {
    assert.equal(issue.shotId, shot.id, 'what：必须指到具体镜头');
    assert.ok(issue.field.length > 0, 'what：必须指到具体字段');
    assert.ok(issue.message.length > 8, 'why：必须说明为什么会崩');
    assert.ok(issue.autoFix, 'fix：只给文字建议的规则不该存在');
    assert.ok(issue.autoFix!.label.length > 0);
  }
});

test('画面内文字判为乱码风险，修复后画面不再要求文字并加进负面约束', () => {
  const plan = base();
  const shot: Shot = { ...plan.shots[0], visual: '窗边挂着写有品牌名的木牌' };
  assert.ok(codes(shot).includes('risk:text-render'));

  const fixed = fix(shot, 'text-to-overlay')!;
  assert.doesNotMatch(fixed.visual, /品牌名/);
  assert.match(fixed.visual, /文字后期叠加/);
  assert.match(fixed.negativePrompt, /任何文字/);
  assert.ok(!codes(fixed).includes('risk:text-render'), '修复后这条风险必须消失');
});

test('特写手部动作判为畸变风险，修复后改为过肩构图', () => {
  const plan = base();
  const shot: Shot = { ...plan.shots[0], framing: '特写', visual: '一只手正在注水', action: '手指捏住壶柄注水' };
  assert.ok(codes(shot).includes('risk:hand-detail'));

  const fixed = fix(shot, 'reframe-hands')!;
  assert.equal(fixed.framing, '过肩中近景');
  assert.match(fixed.visualEn, /over the shoulder/);
  // 修不掉自己触发条件的修复等于没修：用户会一直看到同一条提示
  assert.ok(!codes(fixed).includes('risk:hand-detail'), '修复后这条风险必须消失');
});

test('超过模型单次上限判为拦截级，且随模型变化', () => {
  const plan = base();
  const shot: Shot = { ...plan.shots[0], duration: 9 };

  const onHailuo = detectRisks(shot, 'hailuo').find((issue) => issue.code === 'risk:over-model-limit');
  assert.equal(onHailuo?.level, 'error');
  assert.equal(detectRisks(shot, 'runway').some((issue) => issue.code === 'risk:over-model-limit'), false);
});

test('快速运镜叠加密集纹理时建议降速，修复后速度真的变了', () => {
  const plan = base();
  const shot: Shot = {
    ...plan.shots[0],
    visual: '镜头掠过一整面书架',
    motion: { ...plan.shots[0].motion, cameraSpeed: 'fast' },
  };
  assert.ok(codes(shot).includes('risk:fast-dense'));

  const fixed = fix(shot, 'slow-camera', { value: 'medium' })!;
  assert.equal(fixed.motion.cameraSpeed, 'medium');
  assert.ok(!codes(fixed).includes('risk:fast-dense'), '修复后这条风险必须消失');
});

test('正面全身走动改为背面跟拍', () => {
  const plan = base();
  const shot: Shot = { ...plan.shots[0], framing: '全景', visual: '人物正面走来', action: '人物向镜头走' };
  assert.ok(codes(shot).includes('risk:frontal-walk'));

  const fixed = fix(shot, 'reframe-walking')!;
  assert.equal(fixed.framing, '中景');
  assert.equal(fixed.motion.camera, 'follow');
  assert.ok(!codes(fixed).includes('risk:frontal-walk'), '修复后这条风险必须消失');
});

test('拆镜头属于结构变更，执行器明确把它标成 split 而不是悄悄改镜头', () => {
  const outcome = applyShotFix(base().shots[0], 'split-shot');
  assert.equal(outcome.kind, 'split');
});

test('修复之后重新编译，Prompt 文本确实跟着变了', () => {
  const plan = base();
  const shot: Shot = {
    ...plan.shots[0],
    visual: '镜头掠过一整面书架',
    motion: { ...plan.shots[0].motion, cameraSpeed: 'fast' },
  };
  const before = renderPlanPrompts(input, { ...plan, shots: [shot] }).shots[0];
  const fixed = fix(shot, 'slow-camera', { value: 'medium' })!;
  const after = renderPlanPrompts(input, { ...plan, shots: [fixed] }).shots[0];

  assert.notEqual(after.prompts.video.en, before.prompts.video.en);
  assert.match(after.prompts.video.en, /at a steady pace/);
});

test('运动主体计数把环境动态也算进拥挤度', () => {
  const plan = base();
  const shot: Shot = {
    ...plan.shots[0],
    visual: '店员和顾客在吧台前',
    action: '行人从窗外经过',
    motion: { ...plan.shots[0].motion, ambientMotion: ['蒸汽', '光斑', '帘布'] },
  };
  assert.ok(countMovingSubjects(shot) >= 3);
  assert.ok(codes(shot).includes('risk:crowded-subjects'));
});
