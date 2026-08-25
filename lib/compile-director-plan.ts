import { z } from 'zod';
import { bibleHasContent, deriveConsistencyBible } from './consistency-bible';
import { applyDynamicEvaluation } from './evaluate-storyboard';
import type { ModelPreset } from './model-presets';
import { compileShotPrompts } from './prompt-compiler';
import type { DirectorInput, Shot, ShotMotion, StoryboardPlan } from './storyboard';
import {
  buildReferenceConstraint,
  referenceRoleLabels,
  type ReferenceContext,
} from './reference-library';
import { cameraTerms, detectCameraMove, detectCameraSpeed, isStillCamera } from './taxonomy';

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

function appendSentence(value: string, addition: string) {
  const trimmed = value.trim().replace(/[。；;]+$/, '');
  return `${trimmed}。${addition}`;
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

/**
 * 补齐动态语义层。
 *
 * 这里的检查点衡量的是模型有没有写出「镜头怎么动」的结构化描述——
 * 比过去检查「Prompt 里有没有出现 9:16」更有信息量：画幅是模板填空题，
 * 时间演进不是。补齐动作全部机械可复现，不发明画面内容。
 */
function compileMotion(shot: Shot, collector: PatchCollector): ShotMotion {
  const scope = shot.title;
  const motion = shot.motion;
  const field = '动态语义';

  // 运镜：模型没写结构化字段时，运镜信息通常还留在 camera 文字描述里。
  const detected = detectCameraMove(shot.camera);
  const cameraMissing = motion.camera === 'static' && detected !== null && detected !== 'static';
  collector.checkpoint(!cameraMissing, {
    scope, shotId: shot.id, field: '运镜',
    reason: '结构化运镜为空，实际运镜写在文字描述里',
    change: `按「${shot.camera}」识别为${detected ? cameraTerms[detected].label : ''}`,
  });
  const camera = cameraMissing && detected ? detected : motion.camera;

  const speedDetected = detectCameraSpeed(shot.camera);
  const cameraSpeed = motion.cameraSpeed === 'slow' && speedDetected ? speedDetected : motion.cameraSpeed;

  const hasAction = motion.subjectAction.trim().length > 0;
  collector.checkpoint(hasAction, {
    scope, shotId: shot.id, field,
    reason: '缺少主体动作的结构化描述',
    change: `按动作字段补充「${shot.action}」`,
  });
  const subjectAction = hasAction ? motion.subjectAction : shot.action;

  const hasActionEn = motion.subjectActionEn.trim().length > 0;
  collector.checkpoint(hasActionEn, {
    scope, shotId: shot.id, field: '英文动作',
    reason: '英文版主体动作缺失，英文 Prompt 只能回落中文原文',
    change: '标记为需要人工补写英文动作',
  });

  const arc = motion.temporalArc;
  const hasArc = arc.start.trim().length > 0 && arc.end.trim().length > 0 && arc.start.trim() !== arc.end.trim();
  collector.checkpoint(hasArc, {
    scope, shotId: shot.id, field: '时间演进',
    reason: '没有写清这几秒的起点与终点状态',
    change: '按主体动作机械推导起止状态',
  });
  const temporalArc = hasArc
    ? arc
    : {
        ...arc,
        start: `${subjectAction}尚未开始，主体保持起始状态`,
        end: `${subjectAction}已完成，主体停在结束状态`,
      };

  const hasArcEn = arc.startEn.trim().length > 0 && arc.endEn.trim().length > 0;
  collector.checkpoint(hasArcEn, {
    scope, shotId: shot.id, field: '英文时间演进',
    reason: '英文版起止状态缺失',
    change: '标记为需要人工补写英文时间演进',
  });

  // 固定机位 + 无环境动态 = 一张会漂移的照片，这是短视频观感崩塌的最大单点。
  const staticDead = isStillCamera(camera) && motion.ambientMotion.length === 0;
  collector.checkpoint(!staticDead, {
    scope, shotId: shot.id, field: '环境动态',
    reason: '固定机位且没有任何环境动态，存在静帧风险',
    change: '补充一层通用环境动态',
  });
  const ambientMotion = staticDead
    ? ['空气与光线在画面中有细微流动']
    : motion.ambientMotion;
  const ambientMotionEn = staticDead && motion.ambientMotionEn.length === 0
    ? ['faint movement of air and light across the frame']
    : motion.ambientMotionEn;

  return { ...motion, camera, cameraSpeed, subjectAction, temporalArc, ambientMotion, ambientMotionEn };
}

const LEGACY_MOVING_CAMERA = /推进|推近|拉远|后退|跟随|环绕|弧线|横移|摇摄|上升|下降/;

/**
 * 只消除自由文本运镜里的机械冲突，不改写模型的措辞。
 * 「轻微弧线环绕」比词表里的「环绕主体」更具体，用通用说法覆盖它是净损失。
 */
function compileCameraText(shot: Shot, collector: PatchCollector) {
  const value = shot.camera;
  const conflicted = /固定/.test(value) && LEGACY_MOVING_CAMERA.test(value);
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

function compileNegativePrompt(shot: Shot, collector: PatchCollector) {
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

/** 英文画面描述缺失时英文 Prompt 只能嵌中文，必须记一笔而不是悄悄回落。 */
function checkVisualEn(shot: Shot, collector: PatchCollector) {
  collector.checkpoint(shot.visualEn.trim().length > 0, {
    scope: shot.title, shotId: shot.id, field: '英文画面',
    reason: '英文版画面描述缺失，英文 Prompt 将嵌入中文原文',
    change: '标记为需要人工补写英文画面描述',
  });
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

  // 视觉基调的英文版：缺一项，英文 Prompt 的对应句子就只能嵌中文。
  const bibleEnFields: Array<['paletteEn' | 'lightingEn' | 'textureEn', string]> = [
    ['paletteEn', '色板'],
    ['lightingEn', '光线'],
    ['textureEn', '质感'],
  ];
  for (const [key, label] of bibleEnFields) {
    collector.checkpoint(plan.styleBible[key].trim().length > 0, {
      scope: '全局设定', shotId: null, field: `英文${label}`,
      reason: `英文版${label}描述缺失`,
      change: `英文 Prompt 的${label}句将回落中文原文`,
    });
  }

  const hasLensSet = plan.styleBible.lensSet.length > 0;
  collector.checkpoint(hasLensSet, {
    scope: '全局设定', shotId: null, field: '镜头设定',
    reason: '没有指定焦段、光圈与帧率',
    change: '补充默认镜头设定「50mm, f/2.0, 24fps」',
  });

  const styleBible = {
    ...plan.styleBible,
    lensSet: hasLensSet ? plan.styleBible.lensSet : ['50mm', 'f/2.0', '24fps'],
    consistencyLocks,
  };

  const consistency = deriveConsistencyBible({
    styleBible,
    references,
    existing: plan.consistency,
  });
  const hasAnchors = bibleHasContent(consistency);
  collector.checkpoint(hasAnchors, {
    scope: '全局设定', shotId: null, field: '一致性锚点',
    reason: '没有可逐字注入的实体锚点，跨镜头容易漂成不同的人和物',
    change: '从视觉圣经与参考素材推导出光线规则、色板与镜头设定锚点',
  });

  // 顺序处理而不是 map：首尾帧衔接需要上一镜**编译后**的结束状态，
  // 那是补齐过时间演进之后的值，不是模型原样输出的值。
  const shots: Shot[] = [];
  let previousEnd: { zh: string; en: string } | undefined;

  for (const shot of plan.shots) {
    checkVisualEn(shot, collector);
    const motion = compileMotion(shot, collector);
    const negativePrompt = compileNegativePrompt(shot, collector);
    const camera = compileCameraText(shot, collector);
    const withMotion: Shot = { ...shot, motion, negativePrompt, camera };

    // Prompt 文本一律由编译器从结构化数据产出，不再逐字段打补丁：
    // 「补一句 9:16 上去」修的是症状，结构化字段才是病因。
    const prompts = compileShotPrompts({
      shot: withMotion,
      bible: styleBible,
      input,
      referenceConstraint: referenceConstraint || undefined,
      consistency: hasAnchors ? consistency : undefined,
      previousEnd,
    });
    if (referenceConstraint) {
      collector.reference({
        scope: shot.title, shotId: shot.id, field: 'Prompt',
        change: '注入参考素材一致性规则',
      });
    }

    shots.push({
      ...withMotion,
      prompts,
      imagePrompt: prompts.image.zh,
      videoPrompt: prompts.video.zh,
      negativePrompt: prompts.negative.zh || negativePrompt,
    });
    previousEnd = {
      zh: motion.temporalArc.end,
      en: motion.temporalArc.endEn || motion.temporalArc.end,
    };
  }

  const compiledPlan: StoryboardDraft = {
    ...plan,
    ...metadata,
    styleBible,
    consistency,
    shots,
  };

  return {
    plan: compiledPlan,
    patches: collector.patches,
    checkpointTotal: collector.total,
    checkpointPassed: collector.passed,
  };
}

/**
 * 只渲染 Prompt，不做任何补齐。
 *
 * 编译前的原始分要用它来算：如果拿模型完全没渲染过的空 Prompt 去评分，
 * 量到的是「模型没写 Prompt」这件已知的事，不是模型的方案质量。
 * 两边都过同一个渲染器，差值才干净地等于补齐带来的收益。
 */
export function renderPlanPrompts(
  input: DirectorInput,
  plan: StoryboardDraft,
  options: { preset?: ModelPreset } = {},
): StoryboardDraft {
  const consistency = bibleHasContent(plan.consistency) ? plan.consistency : undefined;
  const shots: Shot[] = [];
  let previousEnd: { zh: string; en: string } | undefined;

  for (const shot of plan.shots) {
    const prompts = compileShotPrompts({
      shot,
      bible: plan.styleBible,
      input,
      preset: options.preset,
      consistency,
      previousEnd,
    });
    shots.push({
      ...shot,
      prompts,
      imagePrompt: prompts.image.zh,
      videoPrompt: prompts.video.zh,
      negativePrompt: prompts.negative.zh || shot.negativePrompt,
    });
    previousEnd = {
      zh: shot.motion.temporalArc.end,
      en: shot.motion.temporalArc.endEn || shot.motion.temporalArc.end,
    };
  }

  return { ...plan, shots };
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
    rawScore: applyDynamicEvaluation(input, renderPlanPrompts(input, rawPlan)).evaluation.totalScore,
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
