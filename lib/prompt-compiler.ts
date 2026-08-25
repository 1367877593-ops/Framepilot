import { DEFAULT_PRESET, modelPresets, type ModelPreset } from './model-presets';
import { buildAnchorBlock, type ConsistencyBible } from './consistency-bible';
import {
  CONSISTENCY_BLOCK,
  CONSISTENCY_BLOCK_EN,
  CONTINUITY_BLOCK,
  CONTINUITY_BLOCK_EN,
  REFERENCE_BLOCK,
} from './prompt-blocks';
import { expandVagueTerms } from './prompt-lint';
import {
  pickText,
  type DirectorInput,
  type Shot,
  type ShotLook,
  type ShotMotion,
  type ShotPrompt,
  type StyleBible,
} from './storyboard';
import {
  amplitudeTerms,
  cameraTerms,
  framingToEnglish,
  isStillCamera,
  speedTerms,
} from './taxonomy';

export type PromptLang = 'en' | 'zh';

export type CompileContext = {
  shot: Shot;
  bible: StyleBible;
  input: DirectorInput;
  preset?: ModelPreset;
  /** 参考素材一致性规则（用户自己写的中文描述，两种语言共用同一份原文） */
  referenceConstraint?: string;
  /** 全片共享的实体锚点。逐字注入，每个镜头拿到的是同一段文本。 */
  consistency?: ConsistencyBible;
  /** 上一镜的结束状态，用于首尾帧衔接；第一个镜头没有 */
  previousEnd?: { zh: string; en: string };
};

/**
 * 锚点段落。
 *
 * 用带标记的段落而不是普通句子：锚点会随 Bible 编辑反复重写，
 * 只有带标记才能在下一轮编译时精确摘掉旧的那一段。
 */
function anchorSuffix(context: CompileContext, lang: PromptLang) {
  if (!context.consistency) return '';
  const block = buildAnchorBlock(context.consistency, lang);
  const marker = lang === 'en' ? CONSISTENCY_BLOCK_EN : CONSISTENCY_BLOCK;
  return block ? `\n\n${marker}${block}` : '';
}

/** 片段要拼进更长的句子里，自带的句末标点会拼出「。，」这种连标点。 */
const trimTail = (value: string) => value.trim().replace(/[。．.，,；;、]+$/, '');

const DEFAULT_LENS = ['50mm', 'f/2.0', '24fps'];
const ASPECT_EN = '9:16 vertical frame';
const ASPECT_ZH = '9:16 竖屏画幅';

const CONTINUITY_EN =
  'Keep the subject appearance, scene layout, light direction and colour unchanged; do not add new people or objects; motion stays smooth and continuous.';
const CONTINUITY_ZH =
  '保持主体外观、场景布局、光线方向与色彩不变，不新增人物或物体，运动稳定连续';

const NEGATIVE_EN =
  'deformed subject, malformed hands, extra limbs, background drift, flicker, morphing objects, duplicated people, garbled text, sudden zoom, jittery camera';
const NEGATIVE_ZH =
  '主体变形，手部错误，多余肢体，背景漂移，画面闪烁，物体融化，多余人物，文字乱码，突然变焦，镜头抖动';

/** 取该模型方言下的运镜写法，未覆盖时回落到词表通用说法。 */
export function cameraPhrase(motion: ShotMotion, preset: ModelPreset, lang: PromptLang) {
  const dialect = modelPresets[preset].cameraKeywordDialect[motion.camera];
  if (dialect) return dialect;
  return lang === 'en' ? cameraTerms[motion.camera].en : cameraTerms[motion.camera].zh;
}

/** 「slow push-in, subtle amplitude」/「缓慢地向前推进，幅度轻微」 */
function cameraClause(motion: ShotMotion, preset: ModelPreset, lang: PromptLang) {
  const move = cameraPhrase(motion, preset, lang);
  if (isStillCamera(motion.camera)) {
    return lang === 'en'
      ? `${move}, the frame does not move`
      : `${move}，画面不产生位移`;
  }
  const speed = lang === 'en' ? speedTerms[motion.cameraSpeed].en : speedTerms[motion.cameraSpeed].zh;
  const amplitude =
    lang === 'en' ? amplitudeTerms[motion.cameraAmplitude].en : amplitudeTerms[motion.cameraAmplitude].zh;
  return lang === 'en' ? `${move} ${speed}, ${amplitude}` : `${speed}${move}，${amplitude}`;
}

function ambientList(motion: ShotMotion, lang: PromptLang) {
  const list = lang === 'en'
    ? (motion.ambientMotionEn.length > 0 ? motion.ambientMotionEn : motion.ambientMotion)
    : (motion.ambientMotion.length > 0 ? motion.ambientMotion : motion.ambientMotionEn);
  return list.filter((item) => item.trim().length > 0);
}

function lensClause(bible: StyleBible, look?: ShotLook | null) {
  if (look && look.lensSet.length > 0) return look.lensSet.join(', ');
  const lens = bible.lensSet.length > 0 ? bible.lensSet : DEFAULT_LENS;
  return lens.join(', ');
}

/**
 * 视觉基调三件套（色板 / 光线 / 质感），泛化词在这里就地展开。
 * 镜头带 look 覆盖时，逐字段取覆盖值——只填了光线就只覆盖光线，
 * 其余仍然继承全片，避免「一开覆盖就要把四项全填一遍」。
 */
function styleClauses(bible: StyleBible, input: DirectorInput, lang: PromptLang, look?: ShotLook | null) {
  const pick = (
    zhKey: 'palette' | 'lighting' | 'texture',
    enKey: 'paletteEn' | 'lightingEn' | 'textureEn',
  ) => {
    const zh = look?.[zhKey]?.trim() ? look[zhKey] : bible[zhKey];
    const en = look?.[enKey]?.trim() ? look[enKey] : bible[enKey];
    return trimTail(expandVagueTerms(pickText(zh, en, lang), lang).text);
  };
  return {
    palette: pick('palette', 'paletteEn'),
    lighting: pick('lighting', 'lightingEn'),
    texture: pick('texture', 'textureEn'),
    style: trimTail(expandVagueTerms(input.style, lang).text),
  };
}

/**
 * 图片 Prompt = 静态首帧。
 * 只描述这一帧长什么样，不写时长、不写摄像机运动——
 * 首帧描述里混入运动指令会污染图生视频的第一步。
 */
export function compileImagePrompt(context: CompileContext, lang: PromptLang) {
  const { shot, bible, input } = context;
  const preset = context.preset ?? DEFAULT_PRESET;
  const tagged = modelPresets[preset].syntaxStyle === 'tagged';
  const subject = trimTail(expandVagueTerms(pickText(shot.visual, shot.visualEn, lang), lang).text);
  const { palette, lighting, texture, style } = styleClauses(bible, input, lang, shot.look);

  if (lang === 'en') {
    // 英文版不写 Brief 里的风格原文：那是一句中文输入，粘进英文 Prompt 只会
    // 让模型多解析一段它读不懂的字符。风格由 styleBible 的英文字段承载。
    const framing = framingToEnglish(shot.framing);
    const body = [
      `${framing} of ${subject}`,
      `Lighting: ${lighting}`,
      `Color: ${palette}`,
      `Texture: ${texture}`,
      `Lens: ${lensClause(bible, shot.look)}`,
      ASPECT_EN,
      'Static first frame, no camera movement, no motion blur',
    ];
    const head = tagged ? body.join('\n') : `${body.join('. ')}.`;
    const withReference = context.referenceConstraint
      ? `${head}\n\n${REFERENCE_BLOCK}${context.referenceConstraint}`
      : head;
    return `${withReference}${anchorSuffix(context, 'en')}`;
  }

  const body = [
    `${shot.framing}构图：${subject}`,
    `光线：${lighting}`,
    `色彩：${palette}`,
    `质感：${texture}`,
    `风格：${style}`,
    `镜头：${lensClause(bible, shot.look)}`,
    `画幅：${ASPECT_ZH}`,
    '静态首帧，不含摄像机运动与运动模糊',
  ];
  const head = tagged ? body.join('\n') : `${body.join('。')}。`;
  const withReference = context.referenceConstraint
    ? `${head}\n\n${REFERENCE_BLOCK}${context.referenceConstraint}`
    : head;
  return `${withReference}${anchorSuffix(context, 'zh')}`;
}

/**
 * 视频 Prompt = 动态语义。
 * 动作、运镜、时间演进三层必须独立成句并前置，不能埋进形容词堆里——
 * 视频模型在缺失运动指令时会输出近似静止的画面加轻微漂移。
 */
export function compileVideoPrompt(context: CompileContext, lang: PromptLang) {
  const { shot, bible, input } = context;
  const preset = context.preset ?? DEFAULT_PRESET;
  const motion = shot.motion;
  const tagged = modelPresets[preset].syntaxStyle === 'tagged';
  const subject = trimTail(expandVagueTerms(pickText(shot.visual, shot.visualEn, lang), lang).text);
  const action = trimTail(expandVagueTerms(
    pickText(motion.subjectAction, motion.subjectActionEn, lang) || pickText(shot.action, '', lang),
    lang,
  ).text);
  const start = trimTail(pickText(motion.temporalArc.start, motion.temporalArc.startEn, lang));
  const end = trimTail(pickText(motion.temporalArc.end, motion.temporalArc.endEn, lang));
  const ambient = ambientList(motion, lang);
  const { palette, lighting } = styleClauses(bible, input, lang, shot.look);

  if (lang === 'en') {
    const framing = framingToEnglish(shot.framing);
    const lines = [
      `${framing} of ${subject}, ${action}.`,
      `Camera: ${cameraClause(motion, preset, 'en')}.`,
    ];
    if (start && end) {
      lines.push(`Over the ${shot.duration} seconds, ${start} gradually becomes ${end}.`);
    } else {
      lines.push(`The action completes naturally within ${shot.duration} seconds.`);
    }
    if (ambient.length > 0) lines.push(`Ambient motion: ${ambient.join(', ')}.`);
    lines.push(`Lighting: ${lighting}. Color: ${palette}. Lens: ${lensClause(bible, shot.look)}.`);
    lines.push(CONTINUITY_EN);
    if (context.previousEnd?.en) {
      lines.push(`${CONTINUITY_BLOCK_EN}the first frame continues directly from the previous shot's end state: ${context.previousEnd.en}`);
    }
    if (context.referenceConstraint) lines.push(`${REFERENCE_BLOCK}${context.referenceConstraint}`);
    const body = tagged ? lines.join('\n') : lines.join(' ');
    return `${body}${anchorSuffix(context, 'en')}`;
  }

  const lines = [
    tagged ? `【主体与动作】${subject}，${action}。` : `${subject}，${action}。`,
    tagged ? `【运镜】${cameraClause(motion, preset, 'zh')}。` : `运镜：${cameraClause(motion, preset, 'zh')}。`,
  ];
  if (start && end) {
    lines.push(
      tagged
        ? `【时间演进】这 ${shot.duration} 秒内，从「${start}」逐渐变为「${end}」。`
        : `这 ${shot.duration} 秒内，从「${start}」逐渐变为「${end}」。`,
    );
  } else {
    lines.push(`动作在 ${shot.duration} 秒内自然完成。`);
  }
  if (ambient.length > 0) {
    lines.push(tagged ? `【环境动态】${ambient.join('，')}。` : `环境动态：${ambient.join('，')}。`);
  }
  lines.push(
    tagged
      ? `【光影】光线：${lighting}；色彩：${palette}；镜头：${lensClause(bible, shot.look)}。`
      : `光线：${lighting}；色彩：${palette}；镜头：${lensClause(bible, shot.look)}。`,
  );
  lines.push(tagged ? `【一致性】${CONTINUITY_ZH}。` : `${CONTINUITY_ZH}。`);
  if (context.previousEnd?.zh) {
    lines.push(`${CONTINUITY_BLOCK}首帧直接承接上一镜的结束状态：${context.previousEnd.zh}`);
  }
  if (context.referenceConstraint) {
    // 用统一的段落标记而不是普通句子：参考规则会被反复重写，
    // 只有带标记才能在下一轮编译时精确摘掉旧的那一段。
    lines.push(`${REFERENCE_BLOCK}${context.referenceConstraint}`);
  }
  const body = tagged ? lines.join('\n') : lines.join('');
  return `${body}${anchorSuffix(context, 'zh')}`;
}

export function compileNegativePrompt(context: CompileContext, lang: PromptLang) {
  const preset = context.preset ?? DEFAULT_PRESET;
  if (!modelPresets[preset].supportsNegativePrompt) return '';
  const existing = context.shot.negativePrompt.trim();
  const base = lang === 'en' ? NEGATIVE_EN : NEGATIVE_ZH;
  if (lang === 'zh' && existing.length >= 12) {
    // 中文侧沿用模型或用户已经写好的负面项，只在过短时兜底。
    return existing;
  }
  return base;
}

/** 一次编译出完整的双语 Prompt 包。 */
export function compileShotPrompts(context: CompileContext): ShotPrompt {
  return {
    image: {
      en: compileImagePrompt(context, 'en'),
      zh: compileImagePrompt(context, 'zh'),
    },
    video: {
      en: compileVideoPrompt(context, 'en'),
      zh: compileVideoPrompt(context, 'zh'),
    },
    negative: {
      en: compileNegativePrompt(context, 'en'),
      zh: compileNegativePrompt(context, 'zh'),
    },
  };
}

/**
 * 粗略 token 估算：英文按 4 字符 1 token，中文按 1.5 字符 1 token。
 * 只用于提示 Prompt 是否超出模型建议长度，不用于计费。
 */
export function estimateTokens(text: string) {
  const cjk = (text.match(/[一-鿿]/g) ?? []).length;
  const rest = text.length - cjk;
  return Math.ceil(cjk / 1.5 + rest / 4);
}

/** 该模型推荐先看哪个语言版本。 */
export function preferredLanguage(preset: ModelPreset): PromptLang {
  return modelPresets[preset].preferredLanguage;
}
