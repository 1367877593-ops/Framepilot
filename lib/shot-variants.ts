import type { ConsistencyBible } from './consistency-bible';
import { compileShotPrompts } from './prompt-compiler';
import type { ModelPreset } from './model-presets';
import type { DirectorInput, Shot, ShotPrompt, StyleBible } from './storyboard';
import { cameraTerms, type CameraAmplitude, type CameraMove } from './taxonomy';

/**
 * 每镜两个变体，固定两个不多不少。
 *
 * 三个以上会造成选择过载：用户要在 5 个镜头 × 3 个变体里做 15 次判断，
 * 比直接给一个唯一解还累。两个变体的意义是把「稳」和「险」这一组
 * 真实存在的取舍摆到台面上，而不是提供无限可能。
 */
export type VariantId = 'A' | 'B';

/** 重新编译 Prompt 需要的上下文，锁定与解锁共用。 */
export type VariantContext = {
  bible: StyleBible;
  input: DirectorInput;
  preset?: ModelPreset;
  consistency?: ConsistencyBible;
};

export type ShotVariant = {
  id: VariantId;
  label: string;
  /** 应用这个变体后的镜头，可直接替换原镜头 */
  shot: Shot;
  prompts: ShotPrompt;
  riskLevel: Shot['riskLevel'];
  /** 一句话说明它和另一个变体差在哪，必须具体到差异本身 */
  whyDifferent: string;
};

/**
 * 保守变体保留原运镜，只把幅度和速度收回安全区间。
 * 它的价值是「大概率能生成出来」，所以不引入任何新的视觉主张。
 */
const SAFE_AMPLITUDE: CameraAmplitude = 'subtle';

/**
 * 冒险变体的运镜升级路线。
 * 每一条都是「同一个意图的更强表达」，不是随机换一个运镜——
 * 把推镜换成横移不叫更大胆，叫改了镜头意图。
 */
const BOLD_UPGRADE: Partial<Record<CameraMove, { camera: CameraMove; why: string }>> = {
  static: { camera: 'push_in', why: '把固定机位换成缓推，画面有了自己的推进意图' },
  push_in: { camera: 'dolly_zoom', why: '用滑动变焦替代普通推镜，背景透视会随推进改变，张力明显更强' },
  pull_out: { camera: 'crane_up', why: '拉远同时升高，收尾从「退开」变成「揭示全貌」' },
  follow: { camera: 'handheld', why: '跟拍改手持，画面有了呼吸感和临场感' },
  pan_left: { camera: 'orbit', why: '摇摄改环绕，空间关系从平面变成立体' },
  pan_right: { camera: 'orbit', why: '摇摄改环绕，空间关系从平面变成立体' },
  truck_left: { camera: 'orbit', why: '横移改环绕，主体与背景的相对运动更明显' },
  truck_right: { camera: 'orbit', why: '横移改环绕，主体与背景的相对运动更明显' },
  tilt_up: { camera: 'crane_up', why: '仰摇改升降，视点真的抬起来而不只是转了个角度' },
  tilt_down: { camera: 'crane_down', why: '俯摇改升降，视点真的落下来' },
  rack_focus: { camera: 'dolly_zoom', why: '焦点转移改滑变焦，注意力转移的同时空间也在变化' },
};

/** 冒险运镜的崩帧概率增量，用来给用户一个可比较的量级而不是「更容易失败」。 */
const BOLD_RISK_NOTE: Partial<Record<CameraMove, string>> = {
  dolly_zoom: '滑动变焦对模型的空间理解要求最高，崩帧概率约高 40%',
  orbit: '环绕要求模型在多帧间保持同一个三维主体，主体漂移概率约高 30%',
  handheld: '手持的随机抖动容易被模型放大成画面撕裂，概率约高 25%',
  crane_up: '升降会带出大量新画面内容，穿帮概率约高 20%',
  crane_down: '升降会带出大量新画面内容，穿帮概率约高 20%',
  push_in: '推镜幅度加大后边缘容易拉伸，概率约高 15%',
};

const bumpAmplitude = (amplitude: CameraAmplitude, duration: number): CameraAmplitude => {
  // 短镜头不给 dramatic：3 秒内做强烈幅度运镜，撕裂概率本来就高，
  // 冒险变体的意义是提高上限，不是提供一个注定失败的选项。
  if (duration < 3) return 'moderate';
  return amplitude === 'subtle' ? 'moderate' : 'dramatic';
};

function buildVariant(
  id: VariantId,
  shot: Shot,
  context: VariantContext,
  overrides: { camera: CameraMove; amplitude: CameraAmplitude },
  riskLevel: Shot['riskLevel'],
  whyDifferent: string,
  label: string,
): ShotVariant {
  const next: Shot = {
    ...shot,
    motion: {
      ...shot.motion,
      camera: overrides.camera,
      cameraAmplitude: overrides.amplitude,
      // 幅度加大时速度要降下来，否则运动模糊会盖掉主体
      cameraSpeed:
        overrides.amplitude === 'dramatic' && shot.motion.cameraSpeed === 'fast'
          ? 'medium'
          : shot.motion.cameraSpeed,
    },
  };
  const prompts = compileShotPrompts({
    shot: next,
    bible: context.bible,
    input: context.input,
    preset: context.preset,
    consistency: context.consistency,
  });
  return {
    id,
    label,
    shot: {
      ...next,
      prompts,
      imagePrompt: prompts.image.zh,
      videoPrompt: prompts.video.zh,
      negativePrompt: prompts.negative.zh || next.negativePrompt,
      camera: cameraTerms[overrides.camera].zh,
    },
    prompts,
    riskLevel,
    whyDifferent,
  };
}

/**
 * 为一个镜头派生两个变体。
 *
 * 变体是镜头的纯函数，不进存档：一条 20 秒片子 5 个镜头，存两套完整 Prompt
 * 会让方案体积翻倍，而它们随时可以重新算出来。存档里只需要记「锁了哪个」。
 */
export function buildShotVariants(shot: Shot, context: VariantContext): [ShotVariant, ShotVariant] {
  // 永远从快照派生。没有快照说明还没锁过，当前镜头本身就是基准。
  const base = shot.variantBase?.motion ?? shot.motion;
  const shotFromBase: Shot = { ...shot, motion: base };
  const current = base.camera;
  const upgrade = BOLD_UPGRADE[current] ?? {
    camera: current,
    why: '保持同一运镜但放大幅度，视觉冲击更强',
  };
  const boldAmplitude = bumpAmplitude(base.cameraAmplitude, shot.duration);
  const riskNote = BOLD_RISK_NOTE[upgrade.camera];

  const safe = buildVariant(
    'A', shotFromBase, context,
    { camera: current, amplitude: SAFE_AMPLITUDE },
    shot.riskLevel === '高' ? '中' : shot.riskLevel,
    `构图常规、${cameraTerms[current].label}运镜幅度收到最小，生成成功率优先`,
    '稳',
  );

  const bold = buildVariant(
    'B', shotFromBase, context,
    { camera: upgrade.camera, amplitude: boldAmplitude },
    boldAmplitude === 'dramatic' ? '高' : '中',
    `${upgrade.why}${riskNote ? `；代价是${riskNote}` : ''}`,
    '险',
  );

  return [safe, bold];
}

/**
 * 锁定一个变体：写回镜头内容，同时把锁定前的动态语义存成快照。
 * 再次点击同一个变体等于解锁，恢复到快照。
 */
export function lockVariant(
  shot: Shot,
  variant: ShotVariant,
  context: VariantContext,
): Shot {
  if (shot.lockedVariant === variant.id) return unlockVariant(shot, context);
  return {
    ...variant.shot,
    id: shot.id,
    lockedVariant: variant.id,
    variantBase: shot.variantBase ?? { motion: shot.motion, camera: shot.camera },
  };
}

/**
 * 解锁并回到原始动态语义。
 *
 * 必须连 Prompt 一起重新编译：只还原 motion 会留下一个「显示未锁定、
 * 用的却还是变体 B 的 Prompt」的镜头，而 Prompt 才是真正交出去的东西。
 */
export function unlockVariant(shot: Shot, context: VariantContext): Shot {
  if (!shot.variantBase) return { ...shot, lockedVariant: null };
  const restored: Shot = {
    ...shot,
    motion: shot.variantBase.motion,
    camera: shot.variantBase.camera,
    lockedVariant: null,
    variantBase: null,
  };
  const prompts = compileShotPrompts({
    shot: restored,
    bible: context.bible,
    input: context.input,
    preset: context.preset,
    consistency: context.consistency,
  });
  return {
    ...restored,
    prompts,
    imagePrompt: prompts.image.zh,
    videoPrompt: prompts.video.zh,
    negativePrompt: prompts.negative.zh || restored.negativePrompt,
  };
}
