import { z } from 'zod';
import { applyDynamicEvaluation } from './evaluate-storyboard';
import { REFERENCE_BLOCK, stripBlock } from './prompt-blocks';
import type { DirectorInput, StoryboardPlan } from './storyboard';
import {
  buildReferenceConstraint,
  referenceRoleLabels,
  type ReferenceContext,
} from './reference-library';

type StoryboardDraft = Omit<StoryboardPlan, 'evaluation'> | StoryboardPlan;

/**
 * 编译层每修补一处机械约束，就留下一条可读记录。
 * kind='fix' 表示模型漏写、由系统补齐，计入自主达标率；
 * kind='reference' 表示用户启用参考素材后注入的规则，不算模型失分。
 */
export const CompilePatchSchema = z.object({
  scope: z.string().min(1).max(80),
  shotId: z.string().max(100).nullable(),
  field: z.string().min(1).max(40),
  kind: z.enum(['fix', 'reference']),
  reason: z.string().min(2).max(120),
  change: z.string().min(1).max(400),
});

export const CompileReportSchema = z.object({
  engine: z.enum(['ai', 'offline']),
  rawScore: z.number().min(0).max(100),
  compiledScore: z.number().min(0).max(100),
  checkpointTotal: z.number().int().min(0),
  checkpointPassed: z.number().int().min(0),
  autonomyRate: z.number().int().min(0).max(100),
  patches: z.array(CompilePatchSchema).max(200),
});

export type CompilePatch = z.infer<typeof CompilePatchSchema>;
export type CompileReport = z.infer<typeof CompileReportSchema>;
export type CompileResult = {
  plan: StoryboardDraft;
  patches: CompilePatch[];
  checkpointTotal: number;
  checkpointPassed: number;
};

const containsFraming = (value: string) => /远景|全景|中景|近景|特写|构图|景别/.test(value);
const containsVisualDetail = (value: string) => /光|色|风格|质感|写实|插画|电影/.test(value);
const containsAspect = (value: string) => /9:16|16:9|1:1|竖屏|横屏|画幅/.test(value);
const containsDuration = (value: string) => /\d+(?:\.\d+)?\s*秒|时长/.test(value);
const containsCamera = (value: string) => /推进|拉远|固定|跟随|环绕|镜头|摄像机|运镜/.test(value);
const containsContinuityLock = (value: string) =>
  /保持/.test(value) && /主体/.test(value) && /场景/.test(value) && /光线/.test(value) && /不新增/.test(value);
const containsMovingCamera = (value: string) =>
  /推进|推近|拉远|后退|跟随|环绕|弧线|横移|摇摄|上升|下降/.test(value);

function appendSentence(value: string, addition: string) {
  const trimmed = value.trim().replace(/[。；;]+$/, '');
  return `${trimmed}。${addition}`;
}

function stripReferenceConstraint(value: string) {
  return stripBlock(value, REFERENCE_BLOCK);
}

/** 收集编译过程中的每一次修补，并统计机械约束的自主达标情况。 */
class PatchCollector {
  readonly patches: CompilePatch[] = [];
  total = 0;
  passed = 0;

  /**
   * 记录一个机械约束检查点。
   * @param satisfied 模型输出是否已经自行满足
   */
  checkpoint(
    satisfied: boolean,
    detail: { scope: string; shotId: string | null; field: string; reason: string; change: string },
  ) {
    this.total += 1;
    if (satisfied) {
      this.passed += 1;
      return;
    }
    this.patches.push({ ...detail, kind: 'fix' });
  }

  reference(detail: { scope: string; shotId: string | null; field: string; change: string }) {
    this.patches.push({ ...detail, kind: 'reference', reason: '启用了参考素材一致性规则' });
  }
}

function compileImagePrompt(
  input: DirectorInput,
  plan: StoryboardDraft,
  shot: StoryboardDraft['shots'][number],
  referenceConstraint: string,
  collector: PatchCollector,
) {
  const source = stripReferenceConstraint(shot.imagePrompt);
  const additions: string[] = [];
  const scope = shot.title;
  const field = '图片 Prompt';

  const hasFraming = containsFraming(source);
  collector.checkpoint(hasFraming, {
    scope, shotId: shot.id, field,
    reason: '缺少景别或构图信息',
    change: `补充「${shot.framing}构图」`,
  });
  if (!hasFraming) additions.push(`${shot.framing}构图`);

  const hasStyle = source.includes(input.style);
  collector.checkpoint(hasStyle, {
    scope, shotId: shot.id, field,
    reason: '未继承 Brief 中的视觉风格原文',
    change: `补充「${input.style}」`,
  });
  if (!hasStyle) additions.push(input.style);

  const hasVisualDetail = containsVisualDetail(source);
  collector.checkpoint(hasVisualDetail, {
    scope, shotId: shot.id, field,
    reason: '缺少光线、色彩或质感描述',
    change: `补充「${plan.styleBible.lighting}，${plan.styleBible.texture}」`,
  });
  if (!hasVisualDetail) additions.push(`${plan.styleBible.lighting}，${plan.styleBible.texture}`);

  const hasAspect = containsAspect(source);
  collector.checkpoint(hasAspect, {
    scope, shotId: shot.id, field,
    reason: '缺少画幅信息',
    change: '补充「9:16竖屏」',
  });
  if (!hasAspect) additions.push('9:16竖屏');

  if (referenceConstraint) {
    additions.push(`${REFERENCE_BLOCK}${referenceConstraint}`);
    collector.reference({ scope, shotId: shot.id, field, change: '注入参考素材一致性规则' });
  }

  return additions.length > 0
    ? appendSentence(source, `${additions.join('，')}。`)
    : source;
}

function compileCamera(
  shot: StoryboardDraft['shots'][number],
  collector: PatchCollector,
) {
  const value = shot.camera;
  const conflicted = /固定/.test(value) && containsMovingCamera(value);
  collector.checkpoint(!conflicted, {
    scope: shot.title, shotId: shot.id, field: '运镜',
    reason: '固定机位与移动运镜同时出现',
    change: '移除「固定机位」，只保留移动运镜',
  });
  if (!conflicted) return value.trim();
  return value
    .replace(/固定(?:机位|镜头)?[，,、\s]*/g, '')
    .replace(/^[，,、\s]+|[，,、\s]+$/g, '')
    .trim();
}

function compileVideoPrompt(
  shot: StoryboardDraft['shots'][number],
  camera: string,
  referenceConstraint: string,
  collector: PatchCollector,
) {
  const withoutReference = stripReferenceConstraint(shot.videoPrompt);
  const source =
    /固定/.test(withoutReference) && containsMovingCamera(withoutReference)
      ? withoutReference.replace(/固定(?:机位|镜头)?[，,、\s]*/g, '')
      : withoutReference;
  const additions: string[] = [];
  const scope = shot.title;
  const field = '视频 Prompt';

  const hasDuration = containsDuration(source);
  collector.checkpoint(hasDuration, {
    scope, shotId: shot.id, field,
    reason: '缺少镜头时长',
    change: `补充「时长${shot.duration}秒」`,
  });
  if (!hasDuration) additions.push(`时长${shot.duration}秒`);

  const hasCamera = containsCamera(source);
  collector.checkpoint(hasCamera, {
    scope, shotId: shot.id, field,
    reason: '缺少运镜指令',
    change: `补充「摄像机${camera}」`,
  });
  if (!hasCamera) additions.push(`摄像机${camera}`);

  const hasContinuityLock = containsContinuityLock(source);
  collector.checkpoint(hasContinuityLock, {
    scope, shotId: shot.id, field,
    reason: '缺少主体与场景的稳定性约束',
    change: '补充完整的一致性锁定句',
  });
  if (!hasContinuityLock) {
    additions.push('保持主体外观、场景布局、光线方向与色彩不变，不新增人物或物体，运动稳定连续');
  }

  if (referenceConstraint) {
    additions.push(`${REFERENCE_BLOCK}全程继承${referenceConstraint}`);
    collector.reference({ scope, shotId: shot.id, field, change: '注入参考素材一致性规则' });
  }

  return additions.length > 0
    ? appendSentence(source, `${additions.join('。')}。`)
    : source.trim();
}

function compileNegativePrompt(
  shot: StoryboardDraft['shots'][number],
  collector: PatchCollector,
) {
  const value = shot.negativePrompt;
  const complete = value.trim().length >= 12;
  collector.checkpoint(complete, {
    scope: shot.title, shotId: shot.id, field: '负面 Prompt',
    reason: '负面约束过短或缺失',
    change: '补充常见失败项：主体变形、背景漂移、闪烁、多余人物、文字乱码',
  });
  if (complete) return value.trim();
  return [value.trim(), '主体变形，背景漂移，画面闪烁，多余人物或物体，文字乱码']
    .filter(Boolean)
    .join('，');
}

function ensureMetadata(input: DirectorInput, plan: StoryboardDraft, collector: PatchCollector) {
  const scope = '全局设定';
  const hasDuration = plan.logline.includes(`${input.duration}`);
  collector.checkpoint(hasDuration, {
    scope, shotId: null, field: '一句话简介',
    reason: '未写明目标时长',
    change: `补充「目标时长${input.duration}秒」`,
  });
  const logline = hasDuration
    ? plan.logline
    : appendSentence(plan.logline, `目标时长${input.duration}秒。`);

  const metadata = [
    plan.title,
    logline,
    plan.creativeAngle,
    plan.hook,
    plan.structure,
    plan.audienceInsight,
  ].join(' ');

  const checks: [boolean, string, string][] = [
    [metadata.includes(input.platform), '未写明发布平台', `发布平台：${input.platform}`],
    [metadata.includes(input.goal), '未写明创作目标', `创作目标：${input.goal}`],
    [metadata.includes(input.audience), '未原样覆盖目标受众', `目标受众：${input.audience}`],
  ];
  const missing: string[] = [];
  for (const [satisfied, reason, addition] of checks) {
    collector.checkpoint(satisfied, {
      scope, shotId: null, field: '受众洞察',
      reason,
      change: `补充「${addition}」`,
    });
    if (!satisfied) missing.push(addition);
  }

  return {
    logline,
    audienceInsight:
      missing.length > 0
        ? appendSentence(plan.audienceInsight, `${missing.join('；')}。`)
        : plan.audienceInsight,
  };
}

export function compileDirectorPlan(
  input: DirectorInput,
  plan: StoryboardDraft,
  references: ReferenceContext[] = [],
): CompileResult {
  const collector = new PatchCollector();
  const metadata = ensureMetadata(input, plan, collector);
  const referenceConstraint = buildReferenceConstraint(references);
  const requiredLocks = ['主体外观与关键颜色', '场景布局与空间关系', '光线方向与色彩', '9:16竖屏画幅'];
  const referencePrefixes = Object.values(referenceRoleLabels).map((label) => `${label}：`);
  const consistencyLocks = plan.styleBible.consistencyLocks.filter(
    (lock) => !referencePrefixes.some((prefix) => lock.startsWith(prefix)),
  );

  collector.checkpoint(consistencyLocks.length >= 3, {
    scope: '全局设定', shotId: null, field: '一致性锁',
    reason: '一致性锁少于 3 条',
    change: '补齐到 3 条默认锁定项',
  });

  for (const reference of references) {
    const lock = `${referenceRoleLabels[reference.role]}：${reference.label}`;
    if (!consistencyLocks.includes(lock)) {
      consistencyLocks.push(lock);
      collector.reference({
        scope: '全局设定', shotId: null, field: '一致性锁',
        change: `加入「${lock}」`,
      });
    }
  }
  for (const lock of requiredLocks) {
    if (consistencyLocks.length >= 3) break;
    if (!consistencyLocks.includes(lock)) consistencyLocks.push(lock);
  }

  const compiledPlan: StoryboardDraft = {
    ...plan,
    ...metadata,
    styleBible: {
      ...plan.styleBible,
      consistencyLocks,
    },
    shots: plan.shots.map((shot) => {
      const camera = compileCamera(shot, collector);
      return {
        ...shot,
        camera,
        imagePrompt: compileImagePrompt(input, plan, shot, referenceConstraint, collector),
        videoPrompt: compileVideoPrompt(shot, camera, referenceConstraint, collector),
        negativePrompt: compileNegativePrompt(shot, collector),
      };
    }),
  };

  return {
    plan: compiledPlan,
    patches: collector.patches,
    checkpointTotal: collector.total,
    checkpointPassed: collector.passed,
  };
}

/**
 * 生成前把同一份方案评两次：编译前的原始分反映模型自身水平，
 * 编译后的终分反映交付给用户的方案质量。两者之差就是系统兜底的部分。
 */
export function buildCompileReport({
  input,
  rawPlan,
  result,
  compiledScore,
  engine,
}: {
  input: DirectorInput;
  rawPlan: StoryboardDraft;
  result: CompileResult;
  compiledScore: number;
  engine: CompileReport['engine'];
}): CompileReport {
  return CompileReportSchema.parse({
    engine,
    rawScore: applyDynamicEvaluation(input, rawPlan).evaluation.totalScore,
    compiledScore,
    checkpointTotal: result.checkpointTotal,
    checkpointPassed: result.checkpointPassed,
    autonomyRate:
      result.checkpointTotal === 0
        ? 100
        : Math.round((result.checkpointPassed / result.checkpointTotal) * 100),
    patches: result.patches,
  });
}
