import type { DirectorInput, Shot, StoryboardPlan } from './storyboard';
import { FRAMING_EN_PATTERN, isStillCamera } from './taxonomy';

type StoryboardDraft = Omit<StoryboardPlan, 'evaluation'>;
type PlanLike = StoryboardDraft | StoryboardPlan;

type ShotAnalysis = {
  score: number;
  riskLevel: Shot['riskLevel'];
  issues: string[];
  actionOverloaded: boolean;
  cameraConflict: boolean;
  imagePromptComplete: boolean;
  videoPromptComplete: boolean;
  negativePromptComplete: boolean;
  promptsSeparated: boolean;
  physicalRisk: boolean;
  voiceoverOverloaded: boolean;
  motionComplete: boolean;
  staticDead: boolean;
};

const clamp = (value: number, min = 0, max = 100) =>
  Math.min(max, Math.max(min, Math.round(value)));

const normalize = (value: string) => value.replace(/[\s，,。；;：:、.!！?？]/g, '').toLowerCase();

const coverage = <T>(items: T[], predicate: (item: T) => boolean) => {
  if (items.length === 0) return 0;
  return items.filter(predicate).length / items.length;
};

const scaled = (ratio: number, max: number) => clamp(ratio * max, 0, max);

function actionSegmentCount(action: string) {
  return action
    .split(/[，,；;。]|然后|接着|随后|同时|并且|之后再/g)
    .map((part) => part.trim())
    .filter((part) => part.length >= 3).length;
}

function hasCameraConflict(camera: string) {
  const normalized = normalize(camera);
  const conflicts = [
    ['推进', '拉远'],
    ['推进', '后退'],
    ['固定', '环绕'],
    ['固定', '跟随'],
    ['快速', '缓慢'],
    ['上升', '下降'],
  ];
  return conflicts.some(([left, right]) => normalized.includes(left) && normalized.includes(right));
}

/**
 * 以下检测一律中英双通道。
 * 只认中文的正则会让选了 TikTok、用英文写 Prompt 的用户每一项都判不通过——
 * 明明 Prompt 是完整的，页面却提示「缺少景别信息」。
 */
const FRAMING_PATTERN = /远景|全景|中景|近景|特写|构图|景别/;
const VISUAL_DETAIL_PATTERN = /光|色|风格|质感|写实|插画|电影/;
const VISUAL_DETAIL_EN_PATTERN = /light|colou?r|texture|grain|tone|contrast|palette|lens/i;
const ASPECT_PATTERN = /9:16|16:9|1:1|竖屏|横屏|画幅|vertical|portrait|aspect ratio/i;
const DURATION_PATTERN = /\d+(?:\.\d+)?\s*秒|时长|\d+(?:\.\d+)?\s*seconds?/i;
const CAMERA_PATTERN = /推进|拉远|固定|跟随|环绕|镜头|摄像机|运镜/;
const CAMERA_EN_PATTERN =
  /camera|dolly|pan\s|tilt|truck|crane|orbit|handheld|tracking|push[- ]in|pull[- ]out|rack focus|static shot/i;
const STABILITY_PATTERN = /稳定|保持|不变|一致|不新增|避免/;
const STABILITY_EN_PATTERN = /unchanged|remains?|consistent|keep|do not add|stable|smooth|continuous/i;

function imagePromptIsComplete(prompt: string) {
  return (
    prompt.trim().length >= 35 &&
    (FRAMING_PATTERN.test(prompt) || FRAMING_EN_PATTERN.test(prompt)) &&
    (VISUAL_DETAIL_PATTERN.test(prompt) || VISUAL_DETAIL_EN_PATTERN.test(prompt)) &&
    ASPECT_PATTERN.test(prompt)
  );
}

function videoPromptIsComplete(prompt: string) {
  return (
    prompt.trim().length >= 40 &&
    DURATION_PATTERN.test(prompt) &&
    (CAMERA_PATTERN.test(prompt) || CAMERA_EN_PATTERN.test(prompt)) &&
    (STABILITY_PATTERN.test(prompt) || STABILITY_EN_PATTERN.test(prompt))
  );
}

function promptsAreSeparated(shot: Shot) {
  const image = normalize(shot.imagePrompt);
  const video = normalize(shot.videoPrompt);
  if (!image || !video || image === video) return false;
  // 首帧描述里出现时长或摄像机运动，说明动静两层没分开。
  // 「no camera movement」是排除句而不是运动指令，不算污染。
  return !/时长\d+(?:\.\d+)?秒|摄像机(?:推进|拉远|跟随|环绕)/.test(image)
    && !/overthe\d+seconds?|thecamera(?:dollies|pans|tracks|orbits|pushes|pulls)/i.test(image);
}

/** 动态语义三层是否写全：主体动作 + 起点终点两个不同状态。 */
function motionIsComplete(shot: Shot) {
  const motion = shot.motion;
  const action = motion.subjectAction.trim() || motion.subjectActionEn.trim();
  const arc = motion.temporalArc;
  const zhArc = arc.start.trim() && arc.end.trim() && arc.start.trim() !== arc.end.trim();
  const enArc = arc.startEn.trim() && arc.endEn.trim() && arc.startEn.trim() !== arc.endEn.trim();
  return Boolean(action) && Boolean(zhArc || enArc);
}

/** 固定机位 + 无主体动作 + 无环境动态 = 一张会漂移的照片。 */
function isStaticDead(shot: Shot) {
  const motion = shot.motion;
  const action = motion.subjectAction.trim() || motion.subjectActionEn.trim();
  const ambient = [...motion.ambientMotion, ...motion.ambientMotionEn].filter((item) => item.trim());
  return isStillCamera(motion.camera) && !action && ambient.length === 0;
}

/**
 * 真实生成中最容易崩坏的两类要素。
 * 刻意不收录「人物」这类泛词：短视频几乎每个镜头都会提到人，
 * 命中率接近 100% 的规则等于没有规则，还会把「不安排人物动作」这种否定句误判为风险。
 */
const VOLATILE_SUBJECT = /手指|手部|双手|手掌|一只手|手心|液体|水流|咖啡液|茶汤|蒸汽|烟雾|火焰|头发|发丝/g;
const VOLATILE_MOTION = /倒入|注入|倾倒|翻转|旋转|奔跑|跳舞|跳跃|挥动|抓取|口型|说话|张嘴|咀嚼/g;

/** 列出镜头里命中的全部高波动要素，供扣分说明直接点名。 */
function volatileElements(shot: Shot) {
  const subjects = [...`${shot.visual}${shot.action}`.matchAll(VOLATILE_SUBJECT)].map((m) => m[0]);
  // 运动类只看动作字段：静态画面里出现某个词不代表它真的会动。
  const motions = [...shot.action.matchAll(VOLATILE_MOTION)].map((m) => m[0]);
  return [...new Set([...subjects, ...motions])].slice(0, 4);
}

function analyzeShot(shot: Shot): ShotAnalysis {
  const issues: string[] = [];
  const actionOverloaded = actionSegmentCount(shot.action) > 2 || shot.action.length > 78;
  const cameraConflict = hasCameraConflict(shot.camera);
  const imagePromptComplete = imagePromptIsComplete(shot.imagePrompt);
  const videoPromptComplete = videoPromptIsComplete(shot.videoPrompt);
  const negativePromptComplete = shot.negativePrompt.trim().length >= 12;
  const promptsSeparated = promptsAreSeparated(shot);
  const volatile = volatileElements(shot);
  const physicalRisk = volatile.length > 0;
  const voiceoverLength = shot.voiceover.replace(/[\s，,。；;：:、.!！?？]/g, '').length;
  const voiceoverOverloaded = voiceoverLength > Math.max(8, shot.duration * 5);
  const motionComplete = motionIsComplete(shot);
  const staticDead = isStaticDead(shot);

  let score = 100;
  if (shot.duration < 1 || shot.duration > 8) {
    score -= 16;
    issues.push(`单镜头时长为 ${shot.duration} 秒，建议控制在 1—8 秒`);
  }
  if (!shot.visual.trim() || !shot.action.trim() || !shot.camera.trim()) {
    score -= 20;
    issues.push('画面、动作或运镜信息缺失');
  }
  if (actionOverloaded) {
    score -= 18;
    issues.push('单镜头动作链过长，建议拆成一个核心动作');
  }
  if (cameraConflict) {
    score -= 20;
    issues.push('同一镜头包含互相冲突的运镜指令');
  }
  if (!imagePromptComplete) {
    score -= 9;
    issues.push('图片 Prompt 缺少景别、视觉风格或画幅信息');
  }
  if (!videoPromptComplete) {
    score -= 10;
    issues.push('视频 Prompt 缺少时长、运镜或稳定性约束');
  }
  if (!negativePromptComplete) {
    score -= 5;
    issues.push('负面约束不够完整');
  }
  if (!promptsSeparated) {
    score -= 9;
    issues.push('图片 Prompt 与视频 Prompt 的职责没有清晰分离');
  }
  if (!shot.transition.trim()) {
    score -= 5;
    issues.push('缺少与下一镜头的转场设计');
  }
  if (voiceoverOverloaded) {
    score -= 6;
    issues.push('旁白字数超过当前镜头的舒适语速');
  }
  if (physicalRisk) {
    score -= 6;
    issues.push(`含${volatile.join('、')}等高波动要素，真实生成稳定性需优先验证`);
  }
  if (!motionComplete) {
    score -= 12;
    issues.push('缺少动态语义：没有写清主体动作，或起止状态相同等于这几秒什么都不发生');
  }
  if (staticDead) {
    score -= 14;
    issues.push('静帧风险：固定机位、无主体动作、无环境动态，生成结果会是一张轻微漂移的照片');
  }

  score = clamp(score);
  const riskLevel: Shot['riskLevel'] =
    cameraConflict || staticDead || score < 60
      ? '高'
      : actionOverloaded || physicalRisk || !motionComplete || score < 84
        ? '中'
        : '低';

  return {
    score,
    riskLevel,
    issues,
    actionOverloaded,
    cameraConflict,
    imagePromptComplete,
    videoPromptComplete,
    negativePromptComplete,
    promptsSeparated,
    physicalRisk,
    voiceoverOverloaded,
    motionComplete,
    staticDead,
  };
}

function expectedShotRange(duration: number): [number, number] {
  if (duration <= 20) return [3, 6];
  if (duration <= 40) return [4, 8];
  return [5, 10];
}

function styleKeywords(style: string) {
  const keywords = style
    .split(/[\s，,。；;：:、/|+-]/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2);
  return keywords.length > 0 ? keywords : [style.trim()];
}

function evaluatePlan(
  input: DirectorInput,
  plan: PlanLike,
  analyses: ShotAnalysis[],
): StoryboardPlan['evaluation'] {
  const shots = plan.shots;
  const totalDuration = shots.reduce((sum, shot) => sum + shot.duration, 0);
  const durationClosed = Math.abs(totalDuration - input.duration) < 0.01;
  const [minShots, maxShots] = expectedShotRange(input.duration);
  const countSuitable = shots.length >= minShots && shots.length <= maxShots;
  const everyShotTimed = shots.every((shot) => shot.duration >= 1 && shot.duration <= 8);
  const openingIsHook = Boolean(shots[0]) && shots[0].duration <= (input.duration <= 20 ? 4 : 5);
  const noActionOverload = analyses.every((analysis) => !analysis.actionOverloaded);
  const noCameraConflict = analyses.every((analysis) => !analysis.cameraConflict);
  const promptsComplete = analyses.every(
    (analysis) =>
      analysis.imagePromptComplete &&
      analysis.videoPromptComplete &&
      analysis.negativePromptComplete &&
      analysis.promptsSeparated,
  );
  const voiceoverComfortable = analyses.every((analysis) => !analysis.voiceoverOverloaded);
  const motionSemanticsComplete = analyses.every(
    (analysis) => analysis.motionComplete && !analysis.staticDead,
  );

  const metadata = [
    plan.title,
    plan.logline,
    plan.creativeAngle,
    plan.hook,
    plan.structure,
    plan.audienceInsight,
  ].join(' ');
  const allText = `${metadata} ${plan.styleBible.palette} ${plan.styleBible.lighting} ${plan.styleBible.texture} ${shots
    .map((shot) => `${shot.visual} ${shot.imagePrompt} ${shot.videoPrompt}`)
    .join(' ')}`;
  const keywords = styleKeywords(input.style);
  const styleCovered = keywords.some((keyword) => allText.includes(keyword));
  const metadataComplete = [
    plan.title,
    plan.logline,
    plan.creativeAngle,
    plan.hook,
    plan.structure,
    plan.audienceInsight,
  ].every((value) => value.trim().length >= 6);

  const requirementScore =
    (metadata.includes(input.platform) ? 4 : 0) +
    (metadata.includes(`${input.duration}`) ? 4 : 0) +
    (metadata.includes(input.goal) ? 3 : 0) +
    (metadata.includes(input.audience) ? 3 : 0) +
    (styleCovered ? 3 : 0) +
    (metadataComplete ? 3 : 0);

  const averageShotScore =
    analyses.reduce((sum, analysis) => sum + analysis.score, 0) / Math.max(1, analyses.length);
  const executabilityScore = scaled(averageShotScore / 100, 20);

  const transitionsCoverage = coverage(shots, (shot) => shot.transition.trim().length >= 2);
  const voiceoverCoverage = coverage(shots, (shot) => shot.voiceover.trim().length >= 2);
  const uniqueVisualCoverage =
    new Set(shots.map((shot) => normalize(shot.visual))).size / Math.max(1, shots.length);
  const continuityScore =
    scaled(transitionsCoverage, 5) +
    (plan.structure.trim().length >= 8 ? 3 : 0) +
    scaled(uniqueVisualCoverage, 4) +
    scaled(voiceoverCoverage, 3);

  const styleBibleComplete = [
    plan.styleBible.palette,
    plan.styleBible.lighting,
    plan.styleBible.texture,
  ].every((value) => value.trim().length >= 4);
  const locksComplete = plan.styleBible.consistencyLocks.length >= 3;
  const aspectCoverage = coverage(shots, (shot) =>
    /9:16|16:9|1:1|竖屏|横屏|画幅/.test(shot.imagePrompt),
  );
  const stabilityCoverage = coverage(shots, (shot) =>
    /保持|不变|一致|不新增|锁定/.test(shot.videoPrompt),
  );
  const promptStyleCoverage = coverage(shots, (shot) =>
    keywords.some((keyword) => shot.imagePrompt.includes(keyword)),
  );
  const globalSettingsInherited =
    styleBibleComplete && locksComplete && aspectCoverage >= 0.8 && stabilityCoverage >= 0.8;
  const consistencyScore =
    (styleBibleComplete ? 3 : 0) +
    (locksComplete ? 3 : 0) +
    scaled(aspectCoverage, 3) +
    scaled(stabilityCoverage, 3) +
    scaled(promptStyleCoverage, 3);

  const rhythmScore =
    (durationClosed ? 5 : 0) +
    (countSuitable ? 3 : 0) +
    (everyShotTimed ? 2 : 0) +
    (openingIsHook ? 2 : 0) +
    (voiceoverComfortable ? 3 : 0);

  const imageCoverage = coverage(analyses, (analysis) => analysis.imagePromptComplete);
  const videoCoverage = coverage(analyses, (analysis) => analysis.videoPromptComplete);
  const negativeCoverage = coverage(analyses, (analysis) => analysis.negativePromptComplete);
  const separationCoverage = coverage(analyses, (analysis) => analysis.promptsSeparated);
  const promptScore =
    scaled(imageCoverage, 4) +
    scaled(videoCoverage, 4) +
    scaled(negativeCoverage, 2) +
    scaled(separationCoverage, 3) +
    (promptsComplete ? 2 : 0);

  const dimensions = [
    { name: '需求遵循', score: clamp(requirementScore, 0, 20), max: 20 },
    { name: '镜头可执行', score: clamp(executabilityScore, 0, 20), max: 20 },
    { name: '前后连贯', score: clamp(continuityScore, 0, 15), max: 15 },
    { name: '视觉一致', score: clamp(consistencyScore, 0, 15), max: 15 },
    { name: '节奏合理', score: clamp(rhythmScore, 0, 15), max: 15 },
    { name: 'Prompt 清晰', score: clamp(promptScore, 0, 15), max: 15 },
  ];
  const totalScore = dimensions.reduce((sum, dimension) => sum + dimension.score, 0);

  const overloadedShots = shots.filter((_, index) => analyses[index].actionOverloaded);
  const conflictShots = shots.filter((_, index) => analyses[index].cameraConflict);
  const promptGapShots = shots.filter(
    (_, index) =>
      !analyses[index].imagePromptComplete ||
      !analyses[index].videoPromptComplete ||
      !analyses[index].negativePromptComplete ||
      !analyses[index].promptsSeparated,
  );
  const physicalRiskShots = shots.filter((_, index) => analyses[index].physicalRisk);
  const motionGapShots = shots.filter(
    (_, index) => !analyses[index].motionComplete || analyses[index].staticDead,
  );
  const staticDeadShots = shots.filter((_, index) => analyses[index].staticDead);
  const denseVoiceoverShots = shots.filter((_, index) => analyses[index].voiceoverOverloaded);

  const hardChecks: StoryboardPlan['evaluation']['hardChecks'] = [
    {
      label: '总时长闭合',
      passed: durationClosed,
      detail: `${shots.length} 个镜头共 ${totalDuration} 秒，目标 ${input.duration} 秒`,
    },
    {
      label: '单镜头单动作',
      passed: noActionOverload,
      detail: noActionOverload
        ? '每个镜头均保持一个可识别的核心动作'
        : `${overloadedShots.map((shot) => shot.title).join('、')}存在动作链过长`,
    },
    {
      label: '无冲突运镜',
      passed: noCameraConflict,
      detail: noCameraConflict
        ? '未发现同一镜头内互相抵消的运镜指令'
        : `${conflictShots.map((shot) => shot.title).join('、')}包含冲突运镜`,
    },
    {
      label: '动态语义完整',
      passed: motionSemanticsComplete,
      detail: motionSemanticsComplete
        ? '每个镜头都写明了运镜、主体动作与这几秒内的状态变化'
        : `${motionGapShots.map((shot) => shot.title).join('、')}缺少主体动作、时间演进或任何运动来源`,
    },
    {
      label: '静态/动态 Prompt 分离',
      passed: promptsComplete,
      detail: promptsComplete
        ? '首帧画面与时序动作分别描述，且关键字段完整'
        : `${promptGapShots.map((shot) => shot.title).join('、')}需要补全或拆分 Prompt`,
    },
    {
      label: '全局设定继承',
      passed: globalSettingsInherited,
      detail: globalSettingsInherited
        ? '画幅、视觉风格与稳定性约束已覆盖绝大多数镜头'
        : '风格圣经、画幅或稳定性约束未充分覆盖全部镜头',
    },
  ];

  const risks: StoryboardPlan['evaluation']['risks'] = [];
  if (!durationClosed) {
    risks.push({
      level: '高',
      title: '镜头时长未闭合',
      advice: `当前总时长为 ${totalDuration} 秒，请增减 ${Math.abs(input.duration - totalDuration)} 秒后再生成。`,
    });
  }
  if (conflictShots.length > 0) {
    risks.push({
      level: '高',
      title: '运镜指令互相冲突',
      advice: `精简 ${conflictShots.map((shot) => shot.title).join('、')} 的运镜，每个镜头只保留一个主要方向。`,
    });
  }
  if (overloadedShots.length > 0) {
    risks.push({
      level: '中',
      title: '动作链可能降低成功率',
      advice: `将 ${overloadedShots.map((shot) => shot.title).join('、')} 拆成单一动作，或增加独立镜头承接。`,
    });
  }
  if (staticDeadShots.length > 0) {
    risks.push({
      level: '高',
      title: '静帧风险：镜头没有任何运动来源',
      advice: `${staticDeadShots.map((shot) => shot.title).join('、')}是固定机位且没有主体动作与环境动态，视频模型会输出近似静止的画面。给这些镜头补一个主体动作，或至少补一层环境动态（蒸汽、光斑、帘布、浮尘）。`,
    });
  }
  if (motionGapShots.length > staticDeadShots.length) {
    risks.push({
      level: '中',
      title: '时间演进缺失',
      advice: `${motionGapShots.map((shot) => shot.title).join('、')}没有写清这几秒的起点与终点状态，模型只能自行猜测运动幅度，多次生成结果方差会很大。`,
    });
  }
  if (promptGapShots.length > 0) {
    risks.push({
      level: '中',
      title: 'Prompt 信息不完整',
      advice: `优先补全 ${promptGapShots.map((shot) => shot.title).join('、')} 的景别、画幅、时长、运镜和稳定性约束。`,
    });
  }
  if (!globalSettingsInherited) {
    risks.push({
      level: '中',
      title: '跨镜头一致性不足',
      advice: '为每个图片 Prompt 继承风格关键词和画幅，并在视频 Prompt 中锁定主体、场景与光线。',
    });
  }
  if (denseVoiceoverShots.length > 0) {
    risks.push({
      level: '中',
      title: '旁白语速可能过快',
      advice: `压缩 ${denseVoiceoverShots.map((shot) => shot.title).join('、')} 的文案，按每秒不超过 5 个汉字复核。`,
    });
  }
  if (physicalRiskShots.length > 0) {
    risks.push({
      level: '中',
      title: '高波动生成元素',
      advice: `${physicalRiskShots.map((shot) => shot.title).join('、')}包含手部、流体、口型或快速运动等高波动要素，建议优先做低成本首帧与短时长测试。`,
    });
  }
  if (risks.length === 0) {
    risks.push({
      level: '低',
      title: '真实视频仍待验证',
      advice: '当前只通过生成前规则检查；生成后仍需检查主体稳定性、物理合理性与闪烁。',
    });
  }

  const failedHardChecks = hardChecks.filter((check) => !check.passed).length;
  const verdict =
    totalScore >= 90 && failedHardChecks === 0
      ? '方案已通过动态规则评测，可以进入首帧制作。该分数只代表生成前可执行性，不代表最终视频质量。'
      : totalScore >= 75 && failedHardChecks <= 1
        ? '方案基本可执行，但建议先处理未通过的硬规则和中高风险项，再消耗视频生成额度。'
        : '方案存在明显的生成前风险，建议先修改分镜、动作或 Prompt，再进入首帧制作。';

  return {
    totalScore,
    dimensions,
    hardChecks,
    risks: risks.slice(0, 6),
    verdict,
  };
}

export function applyDynamicEvaluation(
  input: DirectorInput,
  plan: PlanLike,
): StoryboardPlan {
  const analyses = plan.shots.map(analyzeShot);
  const shots = plan.shots.map((shot, index) => ({
    ...shot,
    score: analyses[index].score,
    riskLevel: analyses[index].riskLevel,
    issues: analyses[index].issues,
  }));
  const evaluatedPlan = { ...plan, shots };

  return {
    ...evaluatedPlan,
    evaluation: evaluatePlan(input, evaluatedPlan, analyses),
  };
}
