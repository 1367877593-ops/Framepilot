import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCompileReport, compileDirectorPlan } from '../lib/compile-director-plan';
import { applyDynamicEvaluation } from '../lib/evaluate-storyboard';
import { createFallbackPlan } from '../lib/fallback-director';
import type { DirectorInput } from '../lib/storyboard';
import type { ReferenceContext } from '../lib/reference-library';

const input: DirectorInput = {
  idea: '为一款便携咖啡杯制作通勤场景短片，突出防漏和保温体验',
  platform: '小红书',
  duration: 15,
  goal: '种草转化',
  audience: '22到32岁的都市通勤者',
  style: '自然生活感，低饱和电影光影',
};

test('编译层重建 Prompt 文本但不改写模型的创意内容', () => {
  const draft = createFallbackPlan(input);
  draft.logline = '用通勤中的一个小意外证明杯子的可靠性';
  draft.audienceInsight = '观众更相信可观察的使用证据';
  draft.styleBible.consistencyLocks = [];
  draft.shots[0].negativePrompt = '';

  const compiled = compileDirectorPlan(input, draft).plan;
  const first = compiled.shots[0];

  assert.match(compiled.logline, /15秒/);
  assert.match(compiled.audienceInsight, /小红书/);
  assert.match(compiled.audienceInsight, /种草转化/);
  assert.match(compiled.audienceInsight, /22到32岁的都市通勤者/);
  assert.ok(compiled.styleBible.consistencyLocks.length >= 3);

  // Prompt 文本由结构化数据重新编译，机械约束必须齐全
  assert.match(first.imagePrompt, /远景|全景|中景|近景|特写|构图|景别/);
  assert.match(first.imagePrompt, /自然生活感/);
  assert.match(first.imagePrompt, /9:16/);
  assert.match(first.videoPrompt, /\d+\s*秒/);
  assert.match(first.videoPrompt, /摄像机|镜头|推进|固定|跟随|环绕|拉远|运镜/);
  assert.match(first.videoPrompt, /保持|稳定|不变|一致|不新增/);
  assert.ok(first.negativePrompt.length >= 12);

  // 创意内容原样保留：编译层不发明画面，也不改写动作
  assert.equal(first.visual, draft.shots[0].visual);
  assert.equal(first.action, draft.shots[0].action);
  assert.equal(first.voiceover, draft.shots[0].voiceover);
  assert.equal(first.motion.subjectAction, draft.shots[0].motion.subjectAction);

  // 双语同源产出，两版都不为空且不相等
  assert.ok(first.prompts.video.en.length > 0);
  assert.ok(first.prompts.video.zh.length > 0);
  assert.notEqual(first.prompts.video.en, first.prompts.video.zh);
  assert.equal(first.videoPrompt, first.prompts.video.zh, '中文镜像版应与 prompts.video.zh 一致');
});

test('编译后的完整 Prompt 可以通过静态动态分离硬检查', () => {
  const draft = createFallbackPlan(input);
  for (const shot of draft.shots) {
    shot.imagePrompt = `${shot.visual}，${shot.framing}`;
    shot.videoPrompt = shot.action;
    shot.negativePrompt = '';
  }

  const evaluated = applyDynamicEvaluation(input, compileDirectorPlan(input, draft).plan);
  const promptCheck = evaluated.evaluation.hardChecks.find(
    (check) => check.label === '静态/动态 Prompt 分离',
  );

  assert.equal(promptCheck?.passed, true);
});

test('编译层消除固定机位与移动运镜的机械冲突', () => {
  const draft = createFallbackPlan(input);
  draft.shots[0].camera = '固定机位，轻微弧线环绕';
  draft.shots[0].videoPrompt = '杯身雾气显现，镜头固定轻微弧线环绕，持续3秒，保持主体、场景、光线不变，不新增物体';

  const compiled = compileDirectorPlan(input, draft).plan;
  const evaluated = applyDynamicEvaluation(input, compiled);
  const cameraCheck = evaluated.evaluation.hardChecks.find(
    (check) => check.label === '无冲突运镜',
  );

  assert.equal(compiled.shots[0].camera, '轻微弧线环绕');
  assert.doesNotMatch(compiled.shots[0].videoPrompt, /固定/);
  assert.equal(cameraCheck?.passed, true);
});

test('启用参考素材后所有镜头继承一致性规则，关闭后可以清理', () => {
  const draft = createFallbackPlan(input);
  const references: ReferenceContext[] = [{
    label: '砖红保温杯正面',
    role: 'product',
    description: '哑光砖红杯身，黑色圆形杯盖，无品牌文字',
    locks: ['杯身砖红色', '杯盖黑色', '圆柱比例不变'],
  }];

  const compiled = compileDirectorPlan(input, draft, references).plan;
  assert.ok(compiled.shots.every((shot) => shot.imagePrompt.includes('【参考素材一致性】')));
  assert.ok(compiled.shots.every((shot) => shot.videoPrompt.includes('砖红保温杯正面')));
  assert.ok(compiled.styleBible.consistencyLocks.includes('商品参考：砖红保温杯正面'));

  const cleared = compileDirectorPlan(input, compiled, []).plan;
  assert.ok(cleared.shots.every((shot) => !shot.imagePrompt.includes('【参考素材一致性】')));
  assert.ok(cleared.shots.every((shot) => !shot.videoPrompt.includes('【参考素材一致性】')));
  assert.ok(cleared.styleBible.consistencyLocks.every((lock) => !lock.startsWith('商品参考：')));
});

test('完整方案的自主达标率为满分且不产生任何补齐', () => {
  const draft = createFallbackPlan(input);
  const result = compileDirectorPlan(input, draft);
  const report = buildCompileReport({
    input,
    rawPlan: draft,
    result,
    compiledScore: applyDynamicEvaluation(input, result.plan).evaluation.totalScore,
    engine: 'offline',
  });

  assert.equal(report.autonomyRate, 100);
  assert.equal(report.checkpointPassed, report.checkpointTotal);
  assert.equal(report.patches.filter((patch) => patch.kind === 'fix').length, 0);
  assert.equal(report.rawScore, report.compiledScore);
});

test('缺字段的方案会记录每一处补齐，并让编译前后的分数拉开差距', () => {
  const draft = createFallbackPlan(input);
  for (const shot of draft.shots) {
    // 抹掉动态语义层与英文同源版本，模拟模型只写了中文静态描述
    shot.negativePrompt = '';
    shot.visualEn = '';
    shot.motion.subjectAction = '';
    shot.motion.subjectActionEn = '';
    shot.motion.temporalArc = { start: '', end: '', startEn: '', endEn: '' };
    shot.prompts = { image: { en: '', zh: '' }, video: { en: '', zh: '' }, negative: { en: '', zh: '' } };
    shot.imagePrompt = shot.visual;
    shot.videoPrompt = shot.action;
  }
  draft.styleBible.consistencyLocks = [];
  draft.styleBible.paletteEn = '';
  draft.styleBible.lensSet = [];

  const result = compileDirectorPlan(input, draft);
  const report = buildCompileReport({
    input,
    rawPlan: draft,
    result,
    compiledScore: applyDynamicEvaluation(input, result.plan).evaluation.totalScore,
    engine: 'ai',
  });
  const fixes = report.patches.filter((patch) => patch.kind === 'fix');

  assert.ok(report.autonomyRate < 100);
  assert.ok(report.rawScore < report.compiledScore, '编译后分数应当高于模型原始分');
  assert.equal(report.checkpointTotal - report.checkpointPassed, fixes.length);
  assert.ok(fixes.some((patch) => patch.field === '动态语义'), '应记录主体动作缺失');
  assert.ok(fixes.some((patch) => patch.field === '时间演进'), '应记录时间演进缺失');
  assert.ok(fixes.some((patch) => patch.field === '英文画面'), '应记录英文版缺失');
  assert.ok(fixes.some((patch) => patch.field === '负面 Prompt'));
  assert.ok(fixes.some((patch) => patch.field === '一致性锁' && patch.shotId === null));
  assert.ok(fixes.some((patch) => patch.field === '镜头设定' && patch.shotId === null));
  assert.ok(fixes.every((patch) => patch.change.trim().length > 0));
});

test('参考素材注入不计入模型自主达标率', () => {
  const draft = createFallbackPlan(input);
  const references: ReferenceContext[] = [{
    label: '砖红保温杯正面',
    role: 'product',
    description: '哑光砖红杯身，黑色圆形杯盖，无品牌文字',
    locks: ['杯身砖红色', '杯盖黑色'],
  }];

  const withReferences = compileDirectorPlan(input, draft, references);
  const baseline = compileDirectorPlan(input, draft, []);

  assert.equal(withReferences.checkpointTotal, baseline.checkpointTotal);
  assert.equal(withReferences.checkpointPassed, baseline.checkpointPassed);
  assert.ok(withReferences.patches.some((patch) => patch.kind === 'reference'));
  assert.ok(withReferences.patches.every((patch) => patch.kind !== 'fix'));
});
