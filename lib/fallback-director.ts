import type { DirectorInput, Shot, StoryboardPlan } from './storyboard';
import { applyDynamicEvaluation } from './evaluate-storyboard';
import { MAX_SHOT_COUNT, MIN_SHOT_COUNT, SHOT_MAX_DURATION, SHOT_MIN_DURATION } from './shot-timing';

/** 一条镜头蓝图：标题、画面、景别、运镜、动作、转场、旁白。 */
type Blueprint = [string, string, string, string, string, string, string];

/**
 * 蓝图默认写 5 个镜头，但长片必须拆得更细，否则单镜头会超过 8 秒——
 * 引擎会生成一份违反自己硬规则的方案。这里按时长反推合法的镜头数量。
 */
function fitShotCount(duration: number, blueprintCount: number) {
  const lowerBound = Math.max(MIN_SHOT_COUNT, Math.ceil(duration / SHOT_MAX_DURATION));
  const upperBound = Math.min(MAX_SHOT_COUNT, Math.floor(duration / SHOT_MIN_DURATION));
  return Math.min(Math.max(blueprintCount, lowerBound), upperBound);
}

/**
 * 把蓝图伸缩到目标镜头数：开场与收尾固定保留，只增删中段。
 * 补出来的镜头写成明确的过程递进，而不是复制已有镜头——
 * 重复画面会拉低「前后连贯」维度，也不是一份能用的分镜。
 * 新镜头插在中段的最后一拍之前：过程要推进在价值兑现之前，否则叙事会倒挂。
 */
function fitBlueprints(blueprints: Blueprint[], count: number, subject: string): Blueprint[] {
  if (count === blueprints.length) return blueprints;
  const opening = blueprints[0];
  const closing = blueprints[blueprints.length - 1];
  const middle = blueprints.slice(1, -1);

  if (count < blueprints.length) {
    return [opening, ...middle.slice(0, Math.max(0, count - 2)), closing];
  }

  const extra: Blueprint[] = Array.from({ length: count - blueprints.length }, (_, index) => {
    const step = index + 1;
    return [
      `过程递进 ${step}`,
      `${subject}的过程继续推进，呈现第 ${step + 1} 个可观察的变化。`,
      step % 2 === 0 ? '中景' : '近景',
      step % 2 === 0 ? '缓慢推进' : '轻微跟随',
      '主体完成一个新的可辨识动作，完成后停留半秒',
      '动作匹配切',
      `再看一步，${subject}还有值得停留的细节。`,
    ];
  });

  const beats = middle.slice(0, -1);
  const payoff = middle.slice(-1);
  return [opening, ...beats, ...extra, ...payoff, closing];
}

const splitDuration = (duration: number, count: number) => {
  const base = Math.floor(duration / count);
  const remainder = duration - base * count;
  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0));
};

function subjectFor(input: DirectorInput) {
  if (/咖啡|饮品|茶/.test(input.idea)) return '新中式咖啡店与一杯刚完成的咖啡';
  if (/口红|香水|护肤|商品|产品/.test(input.idea)) return '画面中的核心商品';
  if (/知识|科普|教程/.test(input.idea) || input.goal === '知识分享') return '正在被解释的核心知识点';
  return input.idea.replace(/[。！？].*$/, '').slice(0, 38);
}

function shotBlueprints(input: DirectorInput): Blueprint[] {
  const subject = subjectFor(input);
  if (/咖啡|饮品|茶/.test(input.idea)) {
    return [
      ['停下来的一秒', '清晨街道仍在快速流动，镜头停在一扇透出暖光的咖啡店窗前。', '远景', '稳定缓慢推进', '窗内灯光亮起，街景保持轻微流动', '环境声渐弱', '城市很快，也要留一秒给自己。'],
      ['第一束光', '晨光越过木格窗，落在咖啡器具和浅色木桌上。', '中景', '固定机位', '光影缓慢移动，不安排人物动作', '光线匹配切', '让早晨，从一束光开始。'],
      ['一杯的诞生', '热咖啡被缓慢注入带有东方纹样的陶瓷杯，蒸汽清晰可见。', '特写', '轻微向前推进', '咖啡液持续落入杯中，仅保留一个动作', '蒸汽叠化', '香气，是今天最温柔的开场。'],
      ['递到手边', '一只手将咖啡杯轻放在靠窗木桌上，杯底落桌后手离开。', '近景', '稳定微推', '手从右侧进入并放下杯子，动作结束后保持静止', '动作匹配切', '不必赶路，先好好喝一杯。'],
      ['把时间留给自己', '顾客坐在窗边，双手捧杯望向晨光，店内安静而温暖。', '中近景', '缓慢拉远', '人物保持坐姿，只让蒸汽和窗帘轻微运动', '自然淡出', '在这里，把时间还给自己。'],
    ];
  }

  return [
    ['三秒钩子', `用一个反常规细节快速建立“${subject}”的视觉悬念。`, '近景', '快速但稳定推进', '主体完成一个清晰、可辨识的动作', '硬切', '你可能从没这样看过它。'],
    ['建立场景', `交代${subject}所处的空间、时间与关键关系。`, '全景', '固定机位', '环境保持稳定，主体进入画面', '视线匹配切', '先从它出现的地方说起。'],
    ['核心过程', `聚焦${subject}最能体现价值的过程或变化。`, '特写', '轻微跟随', '只保留一个核心动作，完成后停留半秒', '动作匹配切', '真正重要的，藏在这个细节里。'],
    ['价值呈现', `用结果画面回应开头悬念，突出${input.goal}。`, '中近景', '缓慢推进', '主体展示最终状态，不增加第二动作', '柔和叠化', '这就是它值得被记住的原因。'],
    ['收束记忆', `以统一风格的标志性画面收束${subject}。`, '中景', '缓慢拉远', '主体保持稳定，仅保留环境微动', '自然淡出', input.platform === 'TikTok' ? 'Make the moment yours.' : '把这一刻，留给自己。'],
  ];
}

export function createFallbackPlan(input: DirectorInput): StoryboardPlan {
  const subject = subjectFor(input);
  const drafted = shotBlueprints(input);
  const blueprints = fitBlueprints(drafted, fitShotCount(input.duration, drafted.length), subject);
  const durations = splitDuration(input.duration, blueprints.length);
  const palette = /治愈|温暖|新中式|东方/.test(input.style + input.idea)
    ? '低饱和米白、深木色与一处陶土橙点缀'
    : '低饱和主色，单一强调色贯穿全部镜头';

  const shots: Shot[] = blueprints.map((item, index) => {
    const [title, visual, framing, camera, action, transition, voiceover] = item;
    const risk = /手|倒|液体|人物/.test(visual + action) ? '中' : '低';
    return {
      id: `shot-${index + 1}`,
      title,
      duration: durations[index],
      visual,
      framing,
      camera,
      action,
      transition,
      voiceover,
      imagePrompt: `${subject}，${visual}，${framing}构图，${input.style}，${palette}，自然电影光，主体清晰，9:16竖屏，画面干净，写实摄影质感`,
      videoPrompt: `以输入画面为首帧。${action}。摄像机${camera}，运动连续且稳定，时长${durations[index]}秒。保持主体外观、场景布局、光线方向与色彩不变，不新增人物或物体。`,
      negativePrompt: '主体变形，手部错误，背景漂移，闪烁，突然变焦，多余人物，文字乱码，物体凭空出现，镜头抖动',
      generationMethod: index === 0 ? '文生图 → 图生视频' : '参考图生图 → 图生视频',
      score: risk === '中' ? 82 : 91,
      riskLevel: risk,
      issues: risk === '中' ? ['涉及手部或液体运动，建议保留单一动作并准备备用首帧'] : [],
    };
  });

  const plan: Omit<StoryboardPlan, 'evaluation'> = {
    title: /咖啡|饮品|茶/.test(input.idea) ? '把时间还给一杯咖啡' : `${subject} · ${input.duration}秒创意短片`,
    logline: `为${input.audience}设计的${input.duration}秒${input.platform}短片，用清晰的视觉递进完成${input.goal}。`,
    creativeAngle: '从一个可感知的细节切入，以“钩子—建立—过程—价值—记忆点”的结构降低理解成本。',
    hook: blueprints[0][1],
    structure: '3秒建立钩子，中段用单动作镜头推进，结尾回收情绪与品牌记忆。',
    audienceInsight: `${input.audience}更容易被具体细节和真实氛围吸引，避免直接堆叠卖点。`,
    styleBible: {
      palette,
      lighting: '统一使用同一侧自然光，色温保持温暖但不过度泛黄',
      texture: `${input.style}；轻微胶片颗粒，真实材质，克制景深`,
      consistencyLocks: ['主体外观与关键颜色', '光线方向与时间段', '9:16竖屏构图', '不新增无关人物或道具'],
    },
    shots,
  };

  return applyDynamicEvaluation(input, plan);
}
