import type { DirectorInput, StoryboardPlan } from './storyboard';
import {
  buildReferenceConstraint,
  referenceRoleLabels,
  type ReferenceContext,
} from './reference-library';

type StoryboardDraft = Omit<StoryboardPlan, 'evaluation'> | StoryboardPlan;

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
  return value.replace(/[。；;\s]*【参考素材一致性】[\s\S]*$/, '').trim();
}

function compileImagePrompt(
  input: DirectorInput,
  plan: StoryboardDraft,
  shot: StoryboardDraft['shots'][number],
  referenceConstraint: string,
) {
  const source = stripReferenceConstraint(shot.imagePrompt);
  const additions: string[] = [];
  if (!containsFraming(source)) additions.push(`${shot.framing}构图`);
  if (!source.includes(input.style)) additions.push(input.style);
  if (!containsVisualDetail(source)) {
    additions.push(`${plan.styleBible.lighting}，${plan.styleBible.texture}`);
  }
  if (!containsAspect(source)) additions.push('9:16竖屏');
  if (referenceConstraint) {
    additions.push(`【参考素材一致性】${referenceConstraint}`);
  }

  return additions.length > 0
    ? appendSentence(source, `${additions.join('，')}。`)
    : source;
}

function compileCamera(value: string) {
  if (!/固定/.test(value) || !containsMovingCamera(value)) return value.trim();
  return value
    .replace(/固定(?:机位|镜头)?[，,、\s]*/g, '')
    .replace(/^[，,、\s]+|[，,、\s]+$/g, '')
    .trim();
}

function compileVideoPrompt(
  shot: StoryboardDraft['shots'][number],
  camera: string,
  referenceConstraint: string,
) {
  const withoutReference = stripReferenceConstraint(shot.videoPrompt);
  const source =
    /固定/.test(withoutReference) && containsMovingCamera(withoutReference)
      ? withoutReference.replace(/固定(?:机位|镜头)?[，,、\s]*/g, '')
      : withoutReference;
  const additions: string[] = [];
  if (!containsDuration(source)) additions.push(`时长${shot.duration}秒`);
  if (!containsCamera(source)) additions.push(`摄像机${camera}`);
  if (!containsContinuityLock(source)) {
    additions.push('保持主体外观、场景布局、光线方向与色彩不变，不新增人物或物体，运动稳定连续');
  }
  if (referenceConstraint) {
    additions.push(`【参考素材一致性】全程继承${referenceConstraint}`);
  }

  return additions.length > 0
    ? appendSentence(source, `${additions.join('。')}。`)
    : source.trim();
}

function compileNegativePrompt(value: string) {
  if (value.trim().length >= 12) return value.trim();
  return [value.trim(), '主体变形，背景漂移，画面闪烁，多余人物或物体，文字乱码']
    .filter(Boolean)
    .join('，');
}

function ensureMetadata(input: DirectorInput, plan: StoryboardDraft) {
  const logline = plan.logline.includes(`${input.duration}`)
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
  const missing = [
    !metadata.includes(input.platform) ? `发布平台：${input.platform}` : '',
    !metadata.includes(input.goal) ? `创作目标：${input.goal}` : '',
    !metadata.includes(input.audience) ? `目标受众：${input.audience}` : '',
  ].filter(Boolean);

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
): StoryboardDraft {
  const metadata = ensureMetadata(input, plan);
  const referenceConstraint = buildReferenceConstraint(references);
  const requiredLocks = ['主体外观与关键颜色', '场景布局与空间关系', '光线方向与色彩', '9:16竖屏画幅'];
  const referencePrefixes = Object.values(referenceRoleLabels).map((label) => `${label}：`);
  const consistencyLocks = plan.styleBible.consistencyLocks.filter(
    (lock) => !referencePrefixes.some((prefix) => lock.startsWith(prefix)),
  );
  for (const reference of references) {
    const lock = `${referenceRoleLabels[reference.role]}：${reference.label}`;
    if (!consistencyLocks.includes(lock)) consistencyLocks.push(lock);
  }
  for (const lock of requiredLocks) {
    if (consistencyLocks.length >= 3) break;
    if (!consistencyLocks.includes(lock)) consistencyLocks.push(lock);
  }

  return {
    ...plan,
    ...metadata,
    styleBible: {
      ...plan.styleBible,
      consistencyLocks,
    },
    shots: plan.shots.map((shot) => {
      const camera = compileCamera(shot.camera);
      return {
        ...shot,
        camera,
        imagePrompt: compileImagePrompt(input, plan, shot, referenceConstraint),
        videoPrompt: compileVideoPrompt(shot, camera, referenceConstraint),
        negativePrompt: compileNegativePrompt(shot.negativePrompt),
      };
    }),
  };
}
