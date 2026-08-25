/**
 * Prompt 末尾可以挂载若干带标记的追加段落：参考素材一致性规则、真实结果的下一轮约束。
 * 这些段落会被反复重写，因此追加前必须先摘掉同名旧段落，
 * 且摘除只能作用于自己那一段——否则先写入的段落会被后来的操作连带删掉。
 */
export const REFERENCE_BLOCK = '【参考素材一致性】';
export const NEXT_RUN_BLOCK = '【基于真实结果的下一轮约束】';
export const CONSISTENCY_BLOCK = '【一致性锚点】';
export const CONTINUITY_BLOCK = '【承接上一镜】';
/**
 * 英文版用英文标记。
 * 标记本身也是要喂给模型的字符，在一条纯英文 Prompt 里塞一个中文方括号词，
 * 等于让模型多解析一段它读不懂的东西。
 */
export const CONSISTENCY_BLOCK_EN = '[Consistency anchors] ';
export const CONTINUITY_BLOCK_EN = '[Continues from previous shot] ';

const ALL_BLOCKS = [
  REFERENCE_BLOCK,
  NEXT_RUN_BLOCK,
  CONSISTENCY_BLOCK,
  CONTINUITY_BLOCK,
  CONSISTENCY_BLOCK_EN,
  CONTINUITY_BLOCK_EN,
];

/**
 * 匹配一段：从标记开始，到下一段标记之前或字符串结尾为止。
 *
 * 标记前只吞空白，不吞句号分号——那些标点属于正文而不是分隔符。
 * 连正文标点一起吞掉，会让「写回一次 Prompt 就少一个句号」变成可复现的缓慢腐蚀。
 */
function blockPattern(marker: string) {
  const others = ALL_BLOCKS.filter((block) => block !== marker);
  const stop = others.length > 0 ? `(?=${others.join('|')})|$` : '$';
  return new RegExp(`\\s*${marker}[\\s\\S]*?(?:${stop})`, 'g');
}

export function stripBlock(value: string, marker: string) {
  return value.replace(blockPattern(marker), '').trim();
}

/** 先摘掉同名旧段落再追加，保证重复写入不会堆积。 */
export function appendBlock(value: string, marker: string, body: string, separator = '\n\n') {
  const base = stripBlock(value, marker);
  return `${base}${separator}${marker}${body}`;
}
