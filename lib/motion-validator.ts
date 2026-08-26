import type { Issue } from './issues';
import { lintPrompt } from './prompt-lint';
import type { Shot } from './storyboard';
import { cameraTerms, containsMotionVerb, isStillCamera } from './taxonomy';

/** 结构化运镜与自由文本运镜互相矛盾时，以哪一个为准由用户决定，先报出来。 */
const LEGACY_MOVING_CAMERA = /推进|推近|拉远|后退|跟随|环绕|弧线|横移|摇摄|上升|下降/;

/**
 * 单镜头动态语义校验。
 * error 级别会拦住 Prompt 产出并要求重新编译，warning 只提示。
 */
export function validateMotion(shot: Shot): Issue[] {
  const issues: Issue[] = [];
  const motion = shot.motion;
  const action = motion.subjectAction.trim() || motion.subjectActionEn.trim();
  const ambient = [...motion.ambientMotion, ...motion.ambientMotionEn].filter(
    (item) => item.trim().length > 0,
  );

  if (isStillCamera(motion.camera) && !action && ambient.length === 0) {
    issues.push({
      level: 'error',
      code: 'motion:no-source',
      shotId: shot.id,
      field: 'motion',
      message: '静帧风险：该镜头固定机位、无主体动作、也没有环境动态，生成结果会是一张会轻微漂移的照片',
      autoFix: {
        label: '补一层环境动态',
        action: 'add-ambient-motion',
        payload: { shotId: shot.id },
      },
    });
  }

  const { start, end, startEn, endEn } = motion.temporalArc;
  const hasZhArc = start.trim().length > 0 && end.trim().length > 0;
  const hasEnArc = startEn.trim().length > 0 && endEn.trim().length > 0;
  if (!hasZhArc && !hasEnArc) {
    issues.push({
      level: 'error',
      code: 'motion:no-arc',
      shotId: shot.id,
      field: 'motion.temporalArc',
      message: '缺少时间演进：没有写清这几秒的起点状态与终点状态',
      autoFix: { label: '按动作推导起止状态', action: 'derive-temporal-arc', payload: { shotId: shot.id } },
    });
  } else if (start.trim() === end.trim() && startEn.trim() === endEn.trim()) {
    issues.push({
      level: 'error',
      code: 'motion:flat-arc',
      shotId: shot.id,
      field: 'motion.temporalArc',
      message: '起点与终点状态相同，等于告诉模型这几秒什么都不用发生',
      autoFix: { label: '按动作推导起止状态', action: 'derive-temporal-arc', payload: { shotId: shot.id } },
    });
  }

  for (const [lang, text] of [
    ['zh', shot.prompts.video.zh],
    ['en', shot.prompts.video.en],
  ] as const) {
    if (!text.trim()) continue;
    if (!containsMotionVerb(text, lang)) {
      issues.push({
        level: 'error',
        code: `motion:no-verb-${lang}`,
        shotId: shot.id,
        field: `prompts.video.${lang}`,
        message: `${lang === 'en' ? '英文' : '中文'}视频 Prompt 全文没有任何运动动词，模型会当成静态画面处理`,
        autoFix: { label: '重新编译该镜头 Prompt', action: 'recompile-shot', payload: { shotId: shot.id } },
      });
    }
  }

  if (motion.cameraAmplitude === 'dramatic' && shot.duration < 3) {
    issues.push({
      level: 'warning',
      code: 'motion:amplitude-too-big',
      shotId: shot.id,
      field: 'motion.cameraAmplitude',
      message: `${shot.duration} 秒内做强烈幅度运镜，画面撕裂与崩帧概率显著上升`,
      autoFix: {
        label: '降为适中幅度',
        action: 'set-amplitude',
        payload: { shotId: shot.id, value: 'moderate' },
      },
    });
  }

  if (isStillCamera(motion.camera) && LEGACY_MOVING_CAMERA.test(shot.camera)) {
    issues.push({
      level: 'warning',
      code: 'motion:camera-mismatch',
      shotId: shot.id,
      field: 'motion.camera',
      message: `结构化运镜写的是「${cameraTerms[motion.camera].label}」，但运镜文字描述是「${shot.camera}」，两者矛盾`,
      autoFix: { label: '以文字描述为准重新识别', action: 'derive-camera', payload: { shotId: shot.id } },
    });
  }

  return issues;
}

/** 跨镜头校验：只有放在整条片子里才能发现的问题。 */
export function validatePlanMotion(shots: Shot[]): Issue[] {
  const issues: Issue[] = shots.flatMap(validateMotion);

  for (let index = 2; index < shots.length; index += 1) {
    const window = [shots[index - 2], shots[index - 1], shots[index]];
    if (new Set(window.map((shot) => shot.motion.camera)).size === 1) {
      issues.push({
        level: 'warning',
        code: 'motion:monotonous-camera',
        shotId: shots[index].id,
        field: 'motion.camera',
        message: `连续 3 个镜头都用「${cameraTerms[shots[index].motion.camera].label}」，节奏会显得单调`,
        autoFix: { label: '换一个运镜', action: 'vary-camera', payload: { shotId: shots[index].id } },
      });
    }
  }

  return issues;
}

/** 动态语义 + 泛化词，一次跑完，供 UI 一处展示。 */
export function validateShotPrompts(shots: Shot[]): Issue[] {
  const motionIssues = validatePlanMotion(shots);
  const lintIssues = shots.flatMap((shot) => [
    ...lintPrompt(shot.prompts.video.zh, { shotId: shot.id, field: 'prompts.video.zh', lang: 'zh' }),
    ...lintPrompt(shot.prompts.video.en, { shotId: shot.id, field: 'prompts.video.en', lang: 'en' }),
    ...lintPrompt(shot.prompts.image.zh, { shotId: shot.id, field: 'prompts.image.zh', lang: 'zh' }),
    ...lintPrompt(shot.prompts.image.en, { shotId: shot.id, field: 'prompts.image.en', lang: 'en' }),
  ]);
  return [...motionIssues, ...lintIssues];
}
