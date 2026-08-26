import { z } from 'zod';
import type { ReferenceContext } from './reference-library';
import type { StyleBible } from './storyboard';
import type { StyleDirection } from './style-directions';

/**
 * 一致性 Bible：全片共享的实体锚点。
 *
 * 一条 20 秒片子有 5—6 个镜头，如果没有统一的人物/产品/空间锚点，
 * 每个镜头生成出来会是不同的店、不同的杯子、不同的人。
 *
 * 核心规则只有一条：同一个实体在所有镜头里必须使用**完全相同的字符串**。
 * 所以锚点只存在这一个地方，由编译器逐字注入每一条 Prompt，
 * 而不是让模型在每个镜头里各写一遍——那样必然写出五个版本。
 */

const AnchorSchema = z.object({
  id: z.string().min(1).max(60),
  label: z.string().min(1).max(60),
  anchorDescription: z.string().max(240).default(''),
  anchorDescriptionEn: z.string().max(240).default(''),
  /** 只有角色需要服装锁；道具与空间留空 */
  wardrobe: z.string().max(160).default(''),
  wardrobeEn: z.string().max(160).default(''),
});

export const ConsistencyBibleSchema = z.object({
  characters: z.array(AnchorSchema).max(6).default([]),
  props: z.array(AnchorSchema).max(8).default([]),
  space: z.object({
    anchorDescription: z.string().max(240).default(''),
    anchorDescriptionEn: z.string().max(240).default(''),
    keyLandmarks: z.array(z.string().max(60)).max(6).default([]),
  }).prefault({}),
  palette: z.object({
    primary: z.string().max(20).default(''),
    secondary: z.string().max(20).default(''),
    accent: z.string().max(20).default(''),
  }).prefault({}),
  lightingRule: z.string().max(240).default(''),
  lightingRuleEn: z.string().max(240).default(''),
  lensSet: z.array(z.string().max(60)).max(6).default([]),
  /** 目标模型支持时用同一个 seed，跨镜头一致性会明显提升 */
  seed: z.number().int().min(0).max(4_294_967_295).nullable().default(null),
});

export type ConsistencyAnchor = z.infer<typeof AnchorSchema>;
export type ConsistencyBible = z.infer<typeof ConsistencyBibleSchema>;

export const emptyConsistencyBible = (): ConsistencyBible => ConsistencyBibleSchema.parse({});

/**
 * 从已有信息推导一份初始 Bible。
 *
 * 参考素材是最可靠的来源：那里的描述与锁定项是用户自己确认过的，
 * 不是模型猜的。其次才是视觉圣经与风格方向的色板。
 */
export function deriveConsistencyBible({
  styleBible,
  references = [],
  direction,
  existing,
}: {
  styleBible: StyleBible;
  references?: ReferenceContext[];
  direction?: StyleDirection | null;
  existing?: ConsistencyBible | null;
}): ConsistencyBible {
  const base = existing ?? emptyConsistencyBible();
  const swatch = direction?.swatch ?? [];

  const fromReferences = (role: ReferenceContext['role']) =>
    references
      .filter((reference) => reference.role === role)
      .map((reference) => ({
        id: `${role}-${reference.label}`,
        label: reference.label,
        anchorDescription: `${reference.description}；锁定${reference.locks.join('、')}`,
        anchorDescriptionEn: '',
        wardrobe: '',
        wardrobeEn: '',
      }));

  const sceneReference = references.find((reference) => reference.role === 'scene');

  return ConsistencyBibleSchema.parse({
    characters: base.characters.length > 0 ? base.characters : fromReferences('character'),
    props: base.props.length > 0 ? base.props : fromReferences('product'),
    space: base.space.anchorDescription
      ? base.space
      : {
          anchorDescription: sceneReference
            ? `${sceneReference.description}；锁定${sceneReference.locks.join('、')}`
            : '',
          anchorDescriptionEn: '',
          keyLandmarks: sceneReference?.locks ?? [],
        },
    palette: base.palette.primary
      ? base.palette
      : { primary: swatch[0] ?? '', secondary: swatch[1] ?? '', accent: swatch[swatch.length - 1] ?? '' },
    lightingRule: base.lightingRule || styleBible.lighting,
    lightingRuleEn: base.lightingRuleEn || styleBible.lightingEn,
    lensSet: base.lensSet.length > 0 ? base.lensSet : styleBible.lensSet,
    seed: base.seed,
  });
}

const anchorText = (anchor: ConsistencyAnchor, lang: 'en' | 'zh') => {
  const body = lang === 'en'
    ? anchor.anchorDescriptionEn || anchor.anchorDescription
    : anchor.anchorDescription || anchor.anchorDescriptionEn;
  const wardrobe = lang === 'en'
    ? anchor.wardrobeEn || anchor.wardrobe
    : anchor.wardrobe || anchor.wardrobeEn;
  if (!body.trim()) return '';
  return wardrobe.trim() ? `${anchor.label}: ${body}; ${wardrobe}` : `${anchor.label}: ${body}`;
};

/**
 * 把 Bible 拼成一段逐字注入的锚点文本。
 *
 * 每个镜头拿到的都是这一段的同一个副本——这就是「完全相同的字符串」
 * 这条规则在实现上的全部含义。
 */
export function buildAnchorBlock(bible: ConsistencyBible, lang: 'en' | 'zh') {
  const lines: string[] = [];

  for (const anchor of [...bible.characters, ...bible.props]) {
    const text = anchorText(anchor, lang);
    if (text) lines.push(text);
  }

  const space = lang === 'en'
    ? bible.space.anchorDescriptionEn || bible.space.anchorDescription
    : bible.space.anchorDescription || bible.space.anchorDescriptionEn;
  if (space.trim()) {
    const landmarks = bible.space.keyLandmarks.filter((item) => item.trim());
    lines.push(
      lang === 'en'
        ? `Space: ${space}${landmarks.length > 0 ? `; landmarks: ${landmarks.join(', ')}` : ''}`
        : `空间：${space}${landmarks.length > 0 ? `；固定标志物：${landmarks.join('、')}` : ''}`,
    );
  }

  const hexes = [bible.palette.primary, bible.palette.secondary, bible.palette.accent].filter(Boolean);
  if (hexes.length > 0) {
    lines.push(lang === 'en' ? `Palette: ${hexes.join(' / ')}` : `色板：${hexes.join(' / ')}`);
  }

  const lighting = lang === 'en'
    ? bible.lightingRuleEn || bible.lightingRule
    : bible.lightingRule || bible.lightingRuleEn;
  if (lighting.trim()) {
    lines.push(lang === 'en' ? `Lighting rule: ${lighting}` : `光线规则：${lighting}`);
  }

  if (bible.lensSet.length > 0) {
    lines.push(lang === 'en' ? `Lens set: ${bible.lensSet.join(', ')}` : `镜头设定：${bible.lensSet.join('、')}`);
  }

  if (bible.seed !== null) {
    lines.push(lang === 'en' ? `Seed: ${bible.seed}` : `随机种子：${bible.seed}`);
  }

  return lines.join(lang === 'en' ? '; ' : '；');
}

/** Bible 有没有实际内容。全空时不该往 Prompt 里塞一段空标记。 */
export function bibleHasContent(bible: ConsistencyBible) {
  return buildAnchorBlock(bible, 'zh').length > 0;
}

export type ContinuityLink = {
  shotId: string;
  /** 上一镜的结束状态，作为本镜的起始状态 */
  previousEnd: string;
  previousEndEn: string;
};

/**
 * 首尾帧衔接：镜头 N 的结束状态就是镜头 N+1 的起始状态。
 *
 * 这样用户可以直接拿上一镜的末帧做下一镜的首帧（last-frame → first-frame），
 * 不需要自己在两条 Prompt 之间手动对齐描述。
 */
export function buildContinuityLinks(
  shots: Array<{ id: string; motion: { temporalArc: { end: string; endEn: string } } }>,
): ContinuityLink[] {
  return shots.slice(1).map((shot, index) => ({
    shotId: shot.id,
    previousEnd: shots[index].motion.temporalArc.end,
    previousEndEn: shots[index].motion.temporalArc.endEn,
  }));
}
