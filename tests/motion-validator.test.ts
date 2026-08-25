import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDirectorPlan } from '../lib/compile-director-plan';
import { createFallbackPlan } from '../lib/fallback-director';
import { validateMotion, validatePlanMotion, validateShotPrompts } from '../lib/motion-validator';
import type { DirectorInput, Shot } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作一条 20 秒的小红书短片，希望安静、治愈、有电影感。',
  platform: '小红书',
  duration: 20,
  goal: '品牌展示',
  audience: '22到32岁关注生活方式的城市女性',
  style: '安静、治愈、有电影感',
};

const buildPlan = () => compileDirectorPlan(input, createFallbackPlan(input)).plan;
const codes = (shot: Shot) => validateMotion(shot).map((issue) => issue.code);

test('完整的离线方案不触发任何动态语义错误', () => {
  const plan = buildPlan();
  const errors = validatePlanMotion(plan.shots).filter((issue) => issue.level === 'error');
  assert.deepEqual(errors, [], `不应有错误：${JSON.stringify(errors, null, 2)}`);
});

test('固定机位 + 无动作 + 无环境动态 判为静帧风险', () => {
  const plan = buildPlan();
  const shot: Shot = {
    ...plan.shots[0],
    motion: {
      ...plan.shots[0].motion,
      camera: 'static',
      subjectAction: '',
      subjectActionEn: '',
      ambientMotion: [],
      ambientMotionEn: [],
    },
  };

  assert.ok(codes(shot).includes('motion:no-source'));
  const issue = validateMotion(shot).find((item) => item.code === 'motion:no-source');
  assert.equal(issue?.level, 'error');
  assert.equal(issue?.autoFix?.action, 'add-ambient-motion');
});

test('起点与终点相同等于没有时间演进', () => {
  const plan = buildPlan();
  const same = '咖啡杯静静放在桌上';
  const shot: Shot = {
    ...plan.shots[0],
    motion: {
      ...plan.shots[0].motion,
      temporalArc: { start: same, end: same, startEn: 'the cup sits still', endEn: 'the cup sits still' },
    },
  };

  assert.ok(codes(shot).includes('motion:flat-arc'));
});

test('时间演进整个缺失时报缺失而不是报相同', () => {
  const plan = buildPlan();
  const shot: Shot = {
    ...plan.shots[0],
    motion: {
      ...plan.shots[0].motion,
      temporalArc: { start: '', end: '', startEn: '', endEn: '' },
    },
  };

  assert.ok(codes(shot).includes('motion:no-arc'));
  assert.ok(!codes(shot).includes('motion:flat-arc'));
});

test('Prompt 全文没有运动动词时拦截', () => {
  const plan = buildPlan();
  const shot: Shot = {
    ...plan.shots[0],
    prompts: {
      ...plan.shots[0].prompts,
      video: { en: 'A ceramic cup on a table. Warm light.', zh: '陶瓷杯在桌上。暖光。' },
    },
  };

  const found = codes(shot);
  assert.ok(found.includes('motion:no-verb-en'));
  assert.ok(found.includes('motion:no-verb-zh'));
});

test('短镜头用强烈幅度运镜只告警不拦截', () => {
  const plan = buildPlan();
  const shot: Shot = {
    ...plan.shots[0],
    duration: 2,
    motion: { ...plan.shots[0].motion, cameraAmplitude: 'dramatic' },
  };

  const issue = validateMotion(shot).find((item) => item.code === 'motion:amplitude-too-big');
  assert.equal(issue?.level, 'warning');
  assert.deepEqual(issue?.autoFix?.payload, { shotId: shot.id, value: 'moderate' });
});

test('连续三个镜头同一运镜时提示节奏单调', () => {
  const plan = buildPlan();
  const shots = plan.shots.map((shot) => ({
    ...shot,
    motion: { ...shot.motion, camera: 'push_in' as const },
  }));

  const monotonous = validatePlanMotion(shots).filter(
    (issue) => issue.code === 'motion:monotonous-camera',
  );
  assert.ok(monotonous.length > 0);
  assert.equal(monotonous[0].level, 'warning');
});

test('运镜单调只看连续窗口，交替运镜不报警', () => {
  const plan = buildPlan();
  const moves = ['push_in', 'pull_out', 'push_in', 'orbit', 'push_in'] as const;
  const shots = plan.shots.map((shot, index) => ({
    ...shot,
    motion: { ...shot.motion, camera: moves[index % moves.length] },
  }));

  assert.equal(
    validatePlanMotion(shots).filter((issue) => issue.code === 'motion:monotonous-camera').length,
    0,
  );
});

test('结构化运镜与文字描述矛盾时报出来', () => {
  const plan = buildPlan();
  const shot: Shot = {
    ...plan.shots[0],
    camera: '缓慢向前推进',
    motion: { ...plan.shots[0].motion, camera: 'static' },
  };

  assert.ok(codes(shot).includes('motion:camera-mismatch'));
});

test('动态语义与泛化词一次跑完，返回结构化 Issue', () => {
  const plan = buildPlan();
  const issues = validateShotPrompts(plan.shots);

  for (const issue of issues) {
    assert.ok(['error', 'warning', 'info'].includes(issue.level));
    assert.ok(issue.code.length > 0);
    assert.ok(issue.field.length > 0);
    assert.ok(issue.message.length > 0);
  }
});
