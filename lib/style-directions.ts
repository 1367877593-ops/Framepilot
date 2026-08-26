import { z } from 'zod';
import type { ConsistencyBible } from './consistency-bible';
import type { DirectorInput, StyleBible } from './storyboard';
import type { CameraMove } from './taxonomy';

/**
 * 风格预选：在拆分镜之前，先让用户回答「你要的是哪一种」。
 *
 * 冷调极简的安静、暖调胶片的安静、水墨留白的安静，是三个完全不同的方向。
 * 过去产品把这个岔路口交给「用户烧额度试错」来解决，与它自己主张的
 * 「先验证再花钱」自相矛盾。
 *
 * 为什么用词条目录而不是让模型现编三个方向：把「给我三个不同的方向」交给
 * 语言模型，最常见的结果是三个近义词——都叫「温暖治愈」，只是形容词换了换。
 * 差异性必须由构造来保证，所以候选从互斥的风格家族里各取一个。
 * 副作用是这一步零延迟、零成本、离线可用，与「不消耗额度」的主张一致。
 */

/** 风格家族。同一批候选里每个家族最多出一个，保证三张卡片肉眼可分。 */
type Family = 'cool' | 'warm' | 'oriental' | 'night' | 'documentary' | 'studio';

export type StyleDirection = {
  id: string;
  name: string;
  family: Family;
  positioning: string;
  /** 5—8 个可执行的视觉关键词：色温、色板、焦段、光比、质感、运镜倾向 */
  keywords: string[];
  /** 色卡，用来生成缩略图，不调用任何图像模型 */
  swatch: string[];
  /** 运镜倾向。只作为建议传给模型，不强行覆盖已经设计好的镜头 */
  cameraBias: CameraMove[];
  bible: Omit<StyleBible, 'consistencyLocks'>;
  /** 命中这些条件时加分 */
  affinity: {
    platforms?: DirectorInput['platform'][];
    goals?: DirectorInput['goal'][];
    briefWords?: RegExp;
  };
};

export const STYLE_DIRECTIONS: StyleDirection[] = [
  {
    id: 'cool-minimal',
    name: '冷调极简 · 建筑感',
    family: 'cool',
    positioning: '用大面积留白和硬边阴影把主体推成画面里唯一的重点。',
    keywords: ['5600K 冷白光', '灰白与水泥色双色板', '35mm 直线构图', '光比 1:4 硬边阴影', '哑光混凝土与磨砂玻璃', '运镜以横移与缓推为主'],
    swatch: ['#e8e9e6', '#b9bdb8', '#6f7671', '#2c3230'],
    cameraBias: ['truck_right', 'push_in', 'crane_down'],
    bible: {
      palette: '灰白、水泥灰与冷调阴影，全片只保留一个低饱和强调色',
      paletteEn: 'off-white, concrete grey and cool shadows with one low-saturation accent',
      lighting: '5600K 冷白主光从单侧进入，光比约 1:4，阴影边缘锐利',
      lightingEn: 'a 5600K cool key from one side, roughly 1:4 ratio, hard-edged shadows',
      texture: '哑光混凝土、磨砂玻璃与拉丝金属，表面干净无划痕',
      textureEn: 'matte concrete, frosted glass and brushed metal, clean unscratched surfaces',
      lensSet: ['35mm', 'f/5.6', '24fps'],
    },
    affinity: { goals: ['品牌展示'], briefWords: /极简|建筑|冷|性冷淡|科技|白/ },
  },
  {
    id: 'warm-film',
    name: '暖调胶片 · 手作感',
    family: 'warm',
    positioning: '用窗光、颗粒和手部动作把「有人在场」这件事拍出来。',
    keywords: ['3200K 暖光', '米白与陶土橙色板', '50mm 浅景深', '光比 1:2 柔和衰减', '粗陶棉麻与原木纹理', '细腻胶片颗粒', '运镜以缓推与跟拍为主'],
    swatch: ['#f3ece1', '#d9bd9a', '#b4784b', '#5e4433'],
    cameraBias: ['push_in', 'follow', 'rack_focus'],
    bible: {
      palette: '低饱和米白、深木色与一处陶土橙点缀',
      paletteEn: 'desaturated off-white and dark wood with a single terracotta accent',
      lighting: '3200K 窗光从画面单侧进入，光比约 1:2，阴影柔和过渡',
      lightingEn: 'a 3200K window key from one side, roughly 1:2 ratio, soft shadow falloff',
      texture: '粗陶、棉麻与原木纹理，细腻胶片颗粒，克制景深',
      textureEn: 'raw ceramic, linen and open wood grain with fine film grain and restrained depth of field',
      lensSet: ['50mm', 'f/2.0', '24fps'],
    },
    affinity: { platforms: ['小红书'], goals: ['品牌展示', '故事表达'], briefWords: /咖啡|茶|手作|温暖|木|烘焙|治愈/ },
  },
  {
    id: 'ink-negative-space',
    name: '水墨留白 · 东方写意',
    family: 'oriental',
    positioning: '把画面七成留空，让一个动作在空白里完成。',
    keywords: ['宣纸白高调影调', '墨黑与青灰双色', '85mm 长焦压缩', '光比 1:1.5 近无影', '生宣与陶土哑面', '大面积负空间构图', '运镜以极缓推与焦点转移为主'],
    swatch: ['#f7f6f2', '#d5d8d2', '#7f8a83', '#232a27'],
    cameraBias: ['push_in', 'rack_focus', 'static'],
    bible: {
      palette: '宣纸白为底，墨黑与青灰各占一处，不出现第三个颜色',
      paletteEn: 'rice-paper white ground with ink black and celadon grey, no third hue',
      lighting: '高调柔光，光比约 1:1.5，几乎不留明确阴影',
      lightingEn: 'high-key soft light at roughly 1:1.5, almost no defined shadow',
      texture: '生宣纸面、素陶与未上漆的木，表面吸光不反光',
      textureEn: 'raw xuan paper, unglazed clay and unlacquered wood, light-absorbing surfaces',
      lensSet: ['85mm', 'f/2.8', '24fps'],
    },
    affinity: { goals: ['品牌展示', '故事表达'], briefWords: /新中式|东方|茶|禅|留白|水墨|国风/ },
  },
  {
    id: 'neon-night',
    name: '高反差霓虹 · 都市夜',
    family: 'night',
    positioning: '用色光边缘和湿地面反射制造一眼记得住的夜色。',
    keywords: ['青品双色光', '夜色蓝与霓虹粉', '28mm 广角近摄', '光比 1:8 强反差', '湿滑地面与玻璃反射', '体积光雾', '运镜以跟拍与环绕为主'],
    swatch: ['#0d1626', '#1f4f6d', '#d94f8a', '#48e0d0'],
    cameraBias: ['follow', 'orbit', 'handheld'],
    bible: {
      palette: '夜色深蓝为底，青与品红作为两侧边缘光，中间调压暗',
      paletteEn: 'deep night blue ground with cyan and magenta rim lights, crushed midtones',
      lighting: '双侧彩色边缘光，光比约 1:8，主体正面几乎不打光',
      lightingEn: 'coloured rim lights from both sides at roughly 1:8, almost no frontal fill',
      texture: '湿滑地面、玻璃反射与可见的体积光雾',
      textureEn: 'wet reflective ground, glass reflections and visible volumetric haze',
      lensSet: ['28mm', 'f/1.8', '24fps'],
    },
    affinity: { platforms: ['抖音', 'TikTok'], goals: ['故事表达', '品牌展示'], briefWords: /夜|城市|潮|酒|电音|赛博/ },
  },
  {
    id: 'daily-doc',
    name: '自然纪实 · 生活流',
    family: 'documentary',
    positioning: '不摆拍，用现场光和轻微手持让画面像真的被撞见。',
    keywords: ['现场混合光不补光', '低饱和自然色', '35mm 随手构图', '光比 1:3 自然衰减', '真实材质与轻微磨损', '轻微手持晃动', '运镜以手持跟随为主'],
    swatch: ['#eae7e0', '#c2bcae', '#8a8579', '#4a4740'],
    cameraBias: ['handheld', 'follow', 'pan_right'],
    bible: {
      palette: '现场原有色彩，整体降饱和，不做统一调色倾向',
      paletteEn: 'the location\'s own colours, globally desaturated, with no imposed colour cast',
      lighting: '完全使用现场光，不补光，光比约 1:3',
      lightingEn: 'available light only with no fill, roughly 1:3 ratio',
      texture: '真实材质与自然磨损，允许灰尘与指纹',
      textureEn: 'honest materials with natural wear, dust and fingerprints allowed',
      lensSet: ['35mm', 'f/2.8', '24fps'],
    },
    affinity: { platforms: ['抖音'], goals: ['知识分享', '故事表达'], briefWords: /探店|日常|真实|vlog|记录|通勤/ },
  },
  {
    id: 'high-key-dream',
    name: '柔焦梦境 · 高调过曝',
    family: 'warm',
    positioning: '让高光溢出边缘，把画面推向记忆而不是记录。',
    keywords: ['过曝高调影调', '奶白与浅粉色板', '85mm 大光圈柔焦', '光比 1:1.2 近无影', '高光溢出光晕', '运镜以极缓推为主'],
    swatch: ['#fdfaf6', '#f6e2df', '#e0bfc4', '#a68e93'],
    cameraBias: ['push_in', 'rack_focus'],
    bible: {
      palette: '奶白基调加浅粉与浅金，整体明度偏高',
      paletteEn: 'creamy white base with pale pink and soft gold, globally high in brightness',
      lighting: '大面积柔光轻微过曝，光比约 1:1.2，高光允许溢出',
      lightingEn: 'broad soft light slightly overexposed at roughly 1:1.2, blooming highlights allowed',
      texture: '薄纱、丝绸与雾面玻璃，边缘带柔光晕',
      textureEn: 'gauze, silk and frosted glass with a soft halation on edges',
      lensSet: ['85mm', 'f/1.4', '24fps'],
    },
    affinity: { goals: ['种草转化', '故事表达'], briefWords: /护肤|香水|婚|梦|柔|少女/ },
  },
  {
    id: 'hard-studio',
    name: '硬光棚拍 · 产品广告',
    family: 'studio',
    positioning: '无缝背景加硬光高光，让产品结构本身成为主角。',
    keywords: ['单一硬光源', '无缝纯色背景', '100mm 微距', '光比 1:6 明确投影', '高光锐利的哑面与镜面对比', '运镜以环绕与微推为主'],
    swatch: ['#f2f1ee', '#cfcac0', '#8c7f6d', '#26221d'],
    cameraBias: ['orbit', 'push_in', 'crane_down'],
    bible: {
      palette: '单色无缝背景，产品本体保留原色，全片不引入第三色',
      paletteEn: 'a single seamless backdrop colour with the product keeping its own hue and no third colour',
      lighting: '单一硬光源加一块反光板，光比约 1:6，投影边缘清晰',
      lightingEn: 'one hard key plus a bounce card at roughly 1:6, with crisp shadow edges',
      texture: '哑面与镜面的材质对比，高光锐利，表面无瑕',
      textureEn: 'matte against specular material contrast, sharp highlights, flawless surfaces',
      lensSet: ['100mm macro', 'f/8', '24fps'],
    },
    affinity: { goals: ['种草转化'], briefWords: /开箱|产品|口红|数码|手表|工艺/ },
  },
  {
    id: 'retro-tape',
    name: '复古颗粒 · 90s 录像带',
    family: 'night',
    positioning: '用低保真质感把当下拍成一段被翻出来的旧素材。',
    keywords: ['偏绿的白平衡', '褪色青与暗红', '28mm 变形畸变', '光比 1:5 死黑阴影', '粗颗粒与光晕拖影', '运镜以手持与快速摇为主'],
    swatch: ['#d9d6c4', '#8a9c7e', '#6b4b46', '#211f1c'],
    cameraBias: ['handheld', 'pan_right'],
    bible: {
      palette: '白平衡偏绿，色彩整体褪色，暗部带暗红',
      paletteEn: 'green-shifted white balance, faded colours and dark red in the shadows',
      lighting: '单一硬光加死黑阴影，光比约 1:5，高光带拖影',
      lightingEn: 'a single hard source with crushed blacks at roughly 1:5 and smearing highlights',
      texture: '粗颗粒、轻微扫描线与镜头光晕',
      textureEn: 'coarse grain, faint scan lines and lens halation',
      lensSet: ['28mm', 'f/2.8', '24fps'],
    },
    affinity: { platforms: ['抖音', 'TikTok'], goals: ['故事表达'], briefWords: /复古|怀旧|90|胶片|老/ },
  },
];

export const StyleDirectionChoiceSchema = z.object({
  id: z.string().min(1).max(40),
  /** 用户混合后的关键词集合；为空表示用方向自带的那一组 */
  keywords: z.array(z.string().min(1).max(60)).max(16).default([]),
});

export type StyleDirectionChoice = z.infer<typeof StyleDirectionChoiceSchema>;

function scoreDirection(direction: StyleDirection, input: DirectorInput) {
  const { affinity } = direction;
  let score = 0;
  if (affinity.platforms?.includes(input.platform)) score += 2;
  if (affinity.goals?.includes(input.goal)) score += 2;
  if (affinity.briefWords?.test(`${input.idea} ${input.style}`)) score += 4;
  return score;
}

/**
 * 挑三个方向。
 *
 * 先按 Brief 匹配度排序，再按家族去重——同一批里不会出现两个暖调方向。
 * `exclude` 用于「都不是，换一批」：上一轮出现过的方向不再出现，
 * 等于把用户的否定当成负样本，而不是随机重抽。
 */
export function suggestStyleDirections(
  input: DirectorInput,
  exclude: string[] = [],
): StyleDirection[] {
  const pool = STYLE_DIRECTIONS.filter((direction) => !exclude.includes(direction.id));
  const candidates = (pool.length >= 3 ? pool : STYLE_DIRECTIONS)
    .map((direction) => ({ direction, score: scoreDirection(direction, input) }))
    .sort((left, right) => right.score - left.score);

  const picked: StyleDirection[] = [];
  const usedFamilies = new Set<Family>();
  for (const { direction } of candidates) {
    if (picked.length === 3) break;
    if (usedFamilies.has(direction.family)) continue;
    picked.push(direction);
    usedFamilies.add(direction.family);
  }
  // 家族去重后可能不足三个，用剩下分数最高的补齐。
  for (const { direction } of candidates) {
    if (picked.length === 3) break;
    if (!picked.includes(direction)) picked.push(direction);
  }
  return picked;
}

export function findStyleDirection(id: string) {
  return STYLE_DIRECTIONS.find((direction) => direction.id === id) ?? null;
}

/** 平台适配说明，写在卡片上让用户知道这个方向和他选的平台合不合。 */
export function platformFit(direction: StyleDirection, input: DirectorInput) {
  const hits: string[] = [];
  if (direction.affinity.platforms?.includes(input.platform)) hits.push(`适合${input.platform}的浏览节奏`);
  if (direction.affinity.goals?.includes(input.goal)) hits.push(`常用于${input.goal}`);
  if (hits.length > 0) return hits.join('，');
  return `与${input.platform}的${input.goal}不是最常见的组合，但会更有辨识度`;
}

/**
 * 把选定方向写进方案的视觉圣经。
 *
 * 只覆盖色板、光线、质感与镜头设定这些「怎么拍」的字段，
 * 不动一致性锁——那是跨镜头的主体约定，属于另一层。
 * 运镜倾向不强行覆盖已设计好的镜头，只作为建议随 Brief 传给模型。
 */
export function applyStyleDirection<T extends { styleBible: StyleBible; consistency: ConsistencyBible }>(
  plan: T,
  direction: StyleDirection,
  keywords: string[] = [],
): T {
  const extra = keywords.filter((keyword) => !direction.keywords.includes(keyword));
  const suffix = extra.length > 0 ? `；另外混入：${extra.join('、')}` : '';
  return {
    ...plan,
    styleBible: {
      ...plan.styleBible,
      ...direction.bible,
      texture: `${direction.bible.texture}${suffix}`,
      consistencyLocks: plan.styleBible.consistencyLocks,
    },
    consistency: {
      ...plan.consistency,
      // 色板锚点直接用方向的色卡 hex：那是一组已经定好的具体颜色，
      // 比让模型再描述一遍「低饱和米白」精确得多。
      palette: plan.consistency.palette.primary
        ? plan.consistency.palette
        : {
            primary: direction.swatch[0] ?? '',
            secondary: direction.swatch[1] ?? '',
            accent: direction.swatch[direction.swatch.length - 1] ?? '',
          },
      lightingRule: plan.consistency.lightingRule || direction.bible.lighting,
      lightingRuleEn: plan.consistency.lightingRuleEn || direction.bible.lightingEn,
      lensSet: plan.consistency.lensSet.length > 0 ? plan.consistency.lensSet : direction.bible.lensSet,
    },
  };
}

/** 方向说明，拼进给模型的 Brief 里。 */
export function describeDirection(direction: StyleDirection, keywords: string[] = []) {
  const list = keywords.length > 0 ? keywords : direction.keywords;
  return `用户已选定视觉方向「${direction.name}」：${direction.positioning}
必须遵循的视觉关键词：${list.join('；')}
运镜倾向：${direction.cameraBias.join(' / ')}（作为建议，镜头本身的叙事需要优先）`;
}
