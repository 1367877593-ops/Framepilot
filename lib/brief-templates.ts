import { DirectorInputSchema, type DirectorInput } from './storyboard';

/**
 * 首次进入时不用从零写 Brief，也让演示不至于只能演同一杯咖啡。
 * 每个模板都是一份完整的合法 Brief，覆盖不同平台、时长与创作目标。
 */
export type BriefTemplate = {
  id: string;
  label: string;
  hint: string;
  input: DirectorInput;
};

export const briefTemplates: BriefTemplate[] = [
  {
    id: 'coffee-brand',
    label: '品牌氛围',
    hint: '小红书 · 20 秒 · 品牌展示',
    input: {
      idea: '为一家新中式咖啡店制作一条 20 秒的小红书短片，希望安静、治愈、有电影感。',
      platform: '小红书',
      duration: 20,
      goal: '品牌展示',
      audience: '22—32 岁、关注生活方式与情绪价值的城市女性',
      style: '新中式、安静治愈、自然电影光、克制高级',
    },
  },
  {
    id: 'beauty-seeding',
    label: '美妆种草',
    hint: '小红书 · 15 秒 · 种草转化',
    input: {
      idea: '推荐一支哑光唇釉，重点是显白、不拔干、通勤补涂方便，用上妆前后的对比说服观众。',
      platform: '小红书',
      duration: 15,
      goal: '种草转化',
      audience: '20—28 岁、预算有限但重视妆效的学生与职场新人',
      style: '干净通透、暖调柔光、真实肤质不磨皮',
    },
  },
  {
    id: 'knowledge-talk',
    label: '知识口播',
    hint: '抖音 · 30 秒 · 知识分享',
    input: {
      idea: '用 30 秒讲清楚「为什么便宜的耳机听久了更累」，从声压和频响两个角度给出可感知的解释。',
      platform: '抖音',
      duration: 30,
      goal: '知识分享',
      audience: '对数码有兴趣但不懂参数的普通消费者',
      style: '简洁图解、深色背景、高对比、信息层级清晰',
    },
  },
  {
    id: 'store-vlog',
    label: '探店 Vlog',
    hint: '小红书 · 45 秒 · 品牌展示',
    input: {
      idea: '记录一家开在老城区巷子里的手作面包店，从推门到咬下第一口，突出手作过程和空间气味感。',
      platform: '小红书',
      duration: 45,
      goal: '品牌展示',
      audience: '25—35 岁、愿意为体验和氛围多走一段路的城市探店人群',
      style: '胶片颗粒、暖黄自然光、生活纪实感、不摆拍',
    },
  },
  {
    id: 'unboxing',
    label: '产品开箱',
    hint: '抖音 · 15 秒 · 种草转化',
    input: {
      idea: '开箱一台便携投影仪，用「拆开—架起—打在墙上」三步说明它到底有多快能用起来。',
      platform: '抖音',
      duration: 15,
      goal: '种草转化',
      audience: '租房居住、想要低成本改善居家娱乐的年轻人',
      style: '硬朗工业感、冷调布光、质感特写、干净背景',
    },
  },
  {
    id: 'emotional-story',
    label: '情绪短片',
    hint: 'TikTok · 30 秒 · 故事表达',
    input: {
      idea: '一个关于「搬家最后一晚」的短片，用空房间里的几件遗留物讲一段没有台词的告别。',
      platform: 'TikTok',
      duration: 30,
      goal: '故事表达',
      audience: '经历过独自搬迁与城市漂泊的年轻观众',
      style: '低饱和冷调、大量留白、缓慢运镜、克制不煽情',
    },
  },
];

export const defaultBriefTemplate = briefTemplates[0];

/** 模板必须始终是一份合法 Brief，否则用户点一下就会撞上校验错误。 */
export function validateBriefTemplates() {
  return briefTemplates.map((template) => ({
    id: template.id,
    valid: DirectorInputSchema.safeParse(template.input).success,
  }));
}
