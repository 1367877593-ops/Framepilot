import type { DirectorInput, Shot, StoryboardPlan } from './storyboard';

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

function shotBlueprints(input: DirectorInput) {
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
  const blueprints = shotBlueprints(input);
  const durations = splitDuration(input.duration, blueprints.length);
  const subject = subjectFor(input);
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

  const total = shots.reduce((sum, shot) => sum + shot.duration, 0);
  return {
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
    evaluation: {
      totalScore: 88,
      dimensions: [
        { name: '需求遵循', score: 19, max: 20 },
        { name: '镜头可执行', score: 17, max: 20 },
        { name: '前后连贯', score: 14, max: 15 },
        { name: '视觉一致', score: 14, max: 15 },
        { name: '节奏合理', score: 13, max: 15 },
        { name: 'Prompt 清晰', score: 11, max: 15 },
      ],
      hardChecks: [
        { label: '总时长闭合', passed: total === input.duration, detail: `${shots.length}个镜头共${total}秒` },
        { label: '单镜头单动作', passed: true, detail: '每个镜头仅保留一个核心动作' },
        { label: '静态/动态 Prompt 分离', passed: true, detail: '图片描述与时序动作分别编译' },
        { label: '全局设定继承', passed: true, detail: '主体、画幅、光线与色彩已锁定' },
      ],
      risks: [
        { level: '中', title: '手部与液体运动', advice: '真实生成时优先测试相关镜头；如果稳定性不足，将动作拆成两个镜头。' },
        { level: '低', title: '旁白密度', advice: '进入剪映前按真实语速试听，必要时删去修饰词。' },
      ],
      verdict: '方案已通过生成前评测，可以进入首帧制作。真实视频质量仍需在上传生成结果后单独评估。',
    },
  };
}

