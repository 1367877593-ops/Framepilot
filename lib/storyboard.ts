import { z } from 'zod';
import { ConsistencyBibleSchema } from './consistency-bible';
import {
  CAMERA_AMPLITUDES,
  CAMERA_MOVES,
  CAMERA_SPEEDS,
  TRANSITIONS_OUT,
} from './taxonomy';

export const DirectorInputSchema = z.object({
  idea: z.string().min(10).max(1200),
  platform: z.enum(['小红书', '抖音', 'TikTok']),
  duration: z.number().int().min(10).max(60),
  goal: z.enum(['种草转化', '品牌展示', '知识分享', '故事表达']),
  audience: z.string().min(2).max(120),
  style: z.string().min(2).max(120),
});

/**
 * 时间演进：这个镜头的起点状态与终点状态，中英同源产出。
 * 两端相同或为空都视为「没有变化」，会被 validateMotion 拦下。
 */
export const TemporalArcSchema = z.object({
  start: z.string().max(240).default(''),
  end: z.string().max(240).default(''),
  startEn: z.string().max(240).default(''),
  endEn: z.string().max(240).default(''),
});

/**
 * 动态语义层：镜头怎么动、主体怎么动、这几秒里发生了什么变化。
 *
 * 自由文本字段一律成对出现（中文 + `En` 后缀的英文），因为英文版不是中文版的
 * 机翻，而是由同一份结构化数据分别编译出来的。受控词汇（运镜、速度、幅度、
 * 转场）只存枚举值，两种语言的说法统一从 taxonomy.ts 取，避免三处不一致。
 *
 * 每个字段都有默认值：模型漏写时 Zod 仍能解析出完整对象，缺口由编译层补齐
 * 并计入自主达标率，而不是让整份方案解析失败、白白退回离线引擎。
 */
export const ShotMotionSchema = z.object({
  camera: z.enum(CAMERA_MOVES).default('static'),
  cameraSpeed: z.enum(CAMERA_SPEEDS).default('slow'),
  cameraAmplitude: z.enum(CAMERA_AMPLITUDES).default('subtle'),
  /** 主体动作，必须是可观察的动词短语 */
  subjectAction: z.string().max(240).default(''),
  subjectActionEn: z.string().max(240).default(''),
  /** 环境动态：蒸汽上升 / 光斑移动 / 帘布轻摆 / 灰尘漂浮 */
  ambientMotion: z.array(z.string().max(80)).max(6).default([]),
  ambientMotionEn: z.array(z.string().max(80)).max(6).default([]),
  temporalArc: TemporalArcSchema.prefault({}),
  transitionOut: z.enum(TRANSITIONS_OUT).default('cut'),
});

const BilingualSchema = z.object({
  en: z.string().max(4000).default(''),
  zh: z.string().max(4000).default(''),
});

/** 编译产出的双语 Prompt 包。 */
export const ShotPromptSchema = z.object({
  image: BilingualSchema.prefault({}),
  video: BilingualSchema.prefault({}),
  negative: BilingualSchema.prefault({}),
});

export const VariantBaseSchema = z.object({
  motion: ShotMotionSchema,
  camera: z.string().max(200),
});

/**
 * 单镜视觉覆盖。
 *
 * 光线、色彩、镜头、风格默认继承全片视觉圣经——那正是「全局设定继承」
 * 这条硬规则要保的东西。但总有一两个镜头需要例外（回忆镜降饱和、
 * 产品特写换微距），所以给一个显式的覆盖层，而不是让用户去改全局。
 * null 表示这个镜头老老实实继承全片。
 */
export const ShotLookSchema = z.object({
  lighting: z.string().max(400).default(''),
  lightingEn: z.string().max(400).default(''),
  palette: z.string().max(400).default(''),
  paletteEn: z.string().max(400).default(''),
  texture: z.string().max(400).default(''),
  textureEn: z.string().max(400).default(''),
  lensSet: z.array(z.string().max(60)).max(6).default([]),
});

export const ShotSchema = z.object({
  id: z.string(),
  title: z.string(),
  duration: z.number(),
  visual: z.string(),
  /** 画面描述的英文同源版本，供英文 Prompt 编译使用 */
  visualEn: z.string().max(600).default(''),
  framing: z.string(),
  camera: z.string(),
  action: z.string(),
  transition: z.string(),
  voiceover: z.string(),
  /**
   * Prompt 文本一律是编译器的产物，不是模型的产物：模型负责创意与结构化
   * 描述，措辞由 prompt-compiler 统一渲染。留空即可，编译层会填。
   */
  imagePrompt: z.string().default(''),
  videoPrompt: z.string().default(''),
  negativePrompt: z.string().default(''),
  generationMethod: z.string(),
  score: z.number().min(0).max(100),
  riskLevel: z.enum(['低', '中', '高']),
  issues: z.array(z.string()),
  motion: ShotMotionSchema.prefault({}),
  prompts: ShotPromptSchema.prefault({}),
  /** 用户锁定的变体；null 表示还没在 A/B 之间做选择 */
  lockedVariant: z.enum(['A', 'B']).nullable().default(null),
  /** 是否被指定为封面帧候选。一条片子只应有一个。 */
  isCoverFrame: z.boolean().default(false),
  /** 单镜视觉覆盖；null 表示继承全片 */
  look: ShotLookSchema.nullable().default(null),
  /**
   * 锁定变体前的原始快照。
   *
   * 变体永远从这份快照派生，而不是从当前镜头派生——否则每锁一次 B，
   * 下一轮的 B 就会在上一个 B 的基础上再激进一档，一路漂到无法回头。
   * 连运镜文案一起存：那是模型自己写的「轻微推进」，比词表里的
   * 「向前推进」更具体，解锁时不能用通用说法把它冲掉。
   */
  variantBase: VariantBaseSchema.nullable().default(null),
});

export const StyleBibleSchema = z.object({
  palette: z.string(),
  paletteEn: z.string().max(400).default(''),
  lighting: z.string(),
  lightingEn: z.string().max(400).default(''),
  texture: z.string(),
  textureEn: z.string().max(400).default(''),
  /** 镜头语言设定，如 50mm、f/2.0、24fps，中英通用 */
  lensSet: z.array(z.string().max(60)).max(6).default([]),
  consistencyLocks: z.array(z.string()),
});

export const StoryboardPlanSchema = z.object({
  title: z.string(),
  logline: z.string(),
  creativeAngle: z.string(),
  hook: z.string(),
  structure: z.string(),
  audienceInsight: z.string(),
  styleBible: StyleBibleSchema,
  /** 全片共享的实体锚点，逐字注入每一条 Prompt */
  consistency: ConsistencyBibleSchema.prefault({}),
  shots: z.array(ShotSchema).min(3).max(10),
  evaluation: z.object({
    totalScore: z.number().min(0).max(100),
    dimensions: z.array(
      z.object({ name: z.string(), score: z.number(), max: z.number() }),
    ),
    hardChecks: z.array(
      z.object({ label: z.string(), passed: z.boolean(), detail: z.string() }),
    ),
    risks: z.array(
      z.object({ level: z.enum(['低', '中', '高']), title: z.string(), advice: z.string() }),
    ),
    verdict: z.string(),
  }),
});

export type DirectorInput = z.infer<typeof DirectorInputSchema>;
export type TemporalArc = z.infer<typeof TemporalArcSchema>;
export type ShotMotion = z.infer<typeof ShotMotionSchema>;
export type VariantBase = z.infer<typeof VariantBaseSchema>;
export type ShotPrompt = z.infer<typeof ShotPromptSchema>;
export type ShotLook = z.infer<typeof ShotLookSchema>;
export type Shot = z.infer<typeof ShotSchema>;
export type StyleBible = z.infer<typeof StyleBibleSchema>;
export type StoryboardPlan = z.infer<typeof StoryboardPlanSchema>;

export const emptyMotion = (): ShotMotion => ShotMotionSchema.parse({});
export const emptyPrompts = (): ShotPrompt => ShotPromptSchema.parse({});
export const emptyLook = (): ShotLook => ShotLookSchema.parse({});

/**
 * 取某个语言版本的自由文本。
 * 英文缺失时回落到中文原文——一条含中文的英文 Prompt 仍然可用，
 * 一条空 Prompt 不可用。回落会被编译层记成一次补齐，不会被悄悄吞掉。
 */
export function pickText(zh: string, en: string, lang: 'en' | 'zh') {
  if (lang === 'zh') return zh.trim() || en.trim();
  return en.trim() || zh.trim();
}
