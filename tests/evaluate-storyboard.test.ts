import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDynamicEvaluation } from '../lib/evaluate-storyboard';
import { createFallbackPlan } from '../lib/fallback-director';
import type { DirectorInput } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作清晨氛围短片，用一杯咖啡表达慢下来',
  platform: '小红书',
  duration: 20,
  goal: '品牌展示',
  audience: '22到30岁的都市女性',
  style: '温暖治愈的新中式电影感',
};

test('完整方案通过动态规则检查', () => {
  const plan = createFallbackPlan(input);

  assert.ok(plan.evaluation.totalScore >= 85);
  assert.ok(plan.evaluation.hardChecks.every((check) => check.passed));
  assert.equal(
    plan.evaluation.totalScore,
    plan.evaluation.dimensions.reduce((sum, dimension) => sum + dimension.score, 0),
  );
});

test('内容缺陷会降低分数并生成对应风险', () => {
  const healthyPlan = createFallbackPlan(input);
  const brokenPlan = structuredClone(healthyPlan);
  brokenPlan.shots[0].duration = 11;
  brokenPlan.shots[0].action = '人物走进画面，然后拿起杯子，接着喝咖啡，随后转身离开';
  brokenPlan.shots[0].camera = '固定机位同时环绕推进并拉远';
  brokenPlan.shots[0].imagePrompt = '一杯咖啡';
  brokenPlan.shots[0].videoPrompt = '让它动起来';
  brokenPlan.shots[0].negativePrompt = '';

  const evaluated = applyDynamicEvaluation(input, brokenPlan);
  const failedChecks = evaluated.evaluation.hardChecks
    .filter((check) => !check.passed)
    .map((check) => check.label);

  assert.ok(evaluated.evaluation.totalScore <= healthyPlan.evaluation.totalScore - 15);
  assert.ok(evaluated.shots[0].score < healthyPlan.shots[0].score);
  assert.deepEqual(failedChecks, [
    '总时长闭合',
    '单镜头单动作',
    '无冲突运镜',
    '静态/动态 Prompt 分离',
  ]);
  assert.ok(evaluated.evaluation.risks.some((risk) => risk.title === '运镜指令互相冲突'));
  assert.ok(evaluated.evaluation.risks.some((risk) => risk.title === 'Prompt 信息不完整'));
});

test('修复内容后可以重新评测并恢复分数', () => {
  const originalPlan = createFallbackPlan(input);
  const editedPlan = structuredClone(originalPlan);
  editedPlan.shots[0].camera = '固定机位同时环绕推进';
  editedPlan.shots[0].videoPrompt = '让画面动起来';

  const failedPlan = applyDynamicEvaluation(input, editedPlan);
  const repairedPlan = structuredClone(failedPlan);
  repairedPlan.shots[0] = structuredClone(originalPlan.shots[0]);
  const reevaluatedPlan = applyDynamicEvaluation(input, repairedPlan);

  assert.ok(failedPlan.evaluation.totalScore < originalPlan.evaluation.totalScore);
  assert.equal(reevaluatedPlan.evaluation.totalScore, originalPlan.evaluation.totalScore);
  assert.ok(reevaluatedPlan.evaluation.hardChecks.every((check) => check.passed));
});

test('高波动检测不再把「不安排人物动作」这类否定句判成风险', () => {
  const plan = createFallbackPlan(input);
  const staticShot = plan.shots.find((shot) => shot.action.includes('不安排人物动作'));

  assert.ok(staticShot, '离线方案里应当有一个纯光影的静态镜头');
  assert.equal(
    staticShot.issues.some((issue) => issue.includes('高波动')),
    false,
    '只提到「人物」而没有实际运动的镜头不应被判为高波动',
  );
});

test('真正的手部与流体镜头仍被判为高波动并指出具体要素', () => {
  const plan = createFallbackPlan(input);
  const pourShot = plan.shots.find((shot) => shot.action.includes('咖啡液'));
  const handShot = plan.shots.find((shot) => shot.visual.includes('一只手'));

  const volatileIssue = (shot: typeof plan.shots[number] | undefined) =>
    shot?.issues.find((issue) => issue.includes('高波动'));

  assert.match(volatileIssue(pourShot) ?? '', /咖啡液/);
  assert.match(volatileIssue(handShot) ?? '', /一只手/);
});
