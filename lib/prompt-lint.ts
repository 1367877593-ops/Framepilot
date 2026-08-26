import type { Issue } from './issues';

/**
 * 泛化词黑名单。
 *
 * 「电影感」「高级感」这类是评价词不是可执行词：模型无法把它映射到具体像素，
 * 只能靠先验乱猜，同一条 Prompt 多次生成的结果方差会非常大。
 * 编译器在产出前把命中的词就地展开成可执行描述，lint 再兜一遍剩余的漏网之鱼。
 */
export type VagueTerm = {
  code: string;
  /** 命中词，中英合并维护——一个概念一条规则，避免中英两份表走偏 */
  patterns: string[];
  /** 展开成可执行描述；drop 表示直接删除 */
  mode: 'expand' | 'drop';
  zh: string;
  en: string;
  why: string;
};

export const VAGUE_TERMS: VagueTerm[] = [
  {
    code: 'cinematic',
    patterns: ['电影感', '大片感', '电影级', 'cinematic', 'movie-like', 'film-like'],
    mode: 'expand',
    zh: '35mm 镜头，高反差主光，24fps，细腻胶片颗粒',
    en: '35mm lens, high-contrast key light, 24fps, fine film grain',
    why: '「电影感」没有对应的像素级含义，需展开为焦段、光比、帧率与颗粒',
  },
  {
    code: 'premium',
    patterns: ['高级感', '高级质感', '奢华感', 'premium', 'luxurious', 'high-end'],
    mode: 'expand',
    zh: '双色收敛色板，哑光陶瓷与拉丝黄铜材质，单一柔光主光源',
    en: 'two-tone palette, matte ceramic and brushed brass, single soft key light',
    why: '「高级感」需展开为色板收敛度、材质与光源数量',
  },
  {
    code: 'atmospheric',
    patterns: ['氛围感', '有氛围', 'atmospheric', 'moody vibe'],
    mode: 'expand',
    zh: '空气中有可见的体积光雾与逆光浮尘',
    en: 'volumetric haze with backlit dust in the light beam',
    why: '「氛围感」需展开为具体的大气介质',
  },
  {
    code: 'healing',
    patterns: ['治愈感', '治愈', '疗愈', 'healing', 'comforting vibe'],
    mode: 'expand',
    zh: '3000K 暖光，运镜极缓慢，构图留出大面积负空间',
    en: '3000K warm light, very slow camera movement, generous negative space',
    why: '「治愈」需展开为色温、运动速度与构图',
  },
  {
    code: 'textured',
    patterns: ['有质感', '质感十足', '高质感', 'textured', 'nice texture'],
    mode: 'expand',
    zh: '哑光陶土、粗棉麻与原木纹理，表面有细微磨损',
    en: 'matte terracotta, raw linen and open wood grain with fine surface wear',
    why: '「有质感」需展开为具体材质名与表面状态',
  },
  {
    code: 'resolution-noise',
    patterns: ['高清', '超清', '4K', '8K', 'best quality', 'masterpiece', 'ultra hd', 'highly detailed'],
    mode: 'drop',
    zh: '',
    en: '',
    why: '对多数视频模型无效，只浪费 token 与注意力预算',
  },
];

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 英文词加词边界，中文词不加——中文没有空格分词，加了永远匹配不上。 */
function termPattern(term: VagueTerm) {
  const parts = term.patterns.map((word) =>
    /^[\x20-\x7e]+$/.test(word) ? `\\b${escape(word)}\\b` : escape(word),
  );
  return new RegExp(`(${parts.join('|')})`, 'gi');
}

export type LintHit = { term: VagueTerm; matched: string };

/** 找出文本里命中的全部泛化词，同一条规则只报一次。 */
export function findVagueTerms(text: string): LintHit[] {
  const hits: LintHit[] = [];
  for (const term of VAGUE_TERMS) {
    const match = text.match(termPattern(term));
    if (match && match.length > 0) hits.push({ term, matched: match[0] });
  }
  return hits;
}

/**
 * 就地展开泛化词。
 * expand 规则替换为可执行描述，drop 规则直接删除并清理残留标点。
 */
export function expandVagueTerms(text: string, lang: 'en' | 'zh') {
  const expanded: string[] = [];
  let output = text;
  for (const term of VAGUE_TERMS) {
    const pattern = termPattern(term);
    if (!pattern.test(output)) continue;
    pattern.lastIndex = 0;
    const replacement = term.mode === 'drop' ? '' : lang === 'en' ? term.en : term.zh;
    output = output.replace(pattern, replacement);
    expanded.push(term.code);
  }
  const cleaned = output
    .replace(/[，,、]\s*(?=[，,、。.])/g, '')
    .replace(/^[\s，,、。.]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { text: cleaned, expanded };
}

/** 对已经产出的 Prompt 做检查，命中即返回可高亮、可一键展开的 Issue。 */
export function lintPrompt(
  text: string,
  context: { shotId: string | null; field: string; lang: 'en' | 'zh' },
): Issue[] {
  return findVagueTerms(text).map(({ term, matched }) => ({
    level: 'warning' as const,
    code: `vague:${term.code}`,
    shotId: context.shotId,
    field: context.field,
    message:
      term.mode === 'drop'
        ? `「${matched}」对视频模型无效，建议直接删除：${term.why}`
        : `「${matched}」是评价词不是可执行词：${term.why}`,
    autoFix: {
      label: term.mode === 'drop' ? '删除该词' : '展开为可执行描述',
      action: 'expand-vague-term',
      payload: {
        code: term.code,
        matched,
        replacement: term.mode === 'drop' ? '' : context.lang === 'en' ? term.en : term.zh,
      },
    },
  }));
}

/** 只展开指定的那一条规则，供 UI 的「点这个词就地展开」使用。 */
export function expandTerm(text: string, code: string, lang: 'en' | 'zh') {
  const term = VAGUE_TERMS.find((item) => item.code === code);
  if (!term) return text;
  const replacement = term.mode === 'drop' ? '' : lang === 'en' ? term.en : term.zh;
  return text
    .replace(termPattern(term), replacement)
    .replace(/[，,、]\s*(?=[，,、。.])/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** 统计一份文本里还剩多少泛化词，验收标准要求全片为 0。 */
export function countVagueTerms(text: string) {
  return findVagueTerms(text).length;
}
