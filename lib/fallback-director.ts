import { emptyConsistencyBible } from './consistency-bible';
import { applyDynamicEvaluation } from './evaluate-storyboard';
import { compileShotPrompts } from './prompt-compiler';
import { MAX_SHOT_COUNT, MIN_SHOT_COUNT, SHOT_MAX_DURATION, SHOT_MIN_DURATION } from './shot-timing';
import type { DirectorInput, Shot, StoryboardPlan, StyleBible } from './storyboard';
import type { CameraAmplitude, CameraMove, CameraSpeed, TransitionOut } from './taxonomy';

/**
 * 一条镜头蓝图。
 *
 * 从元组改成对象：加入动态语义层之后字段有十几个，元组位置一旦写错
 * 类型检查也发现不了——把「运镜」写进「转场」位仍然是 string。
 */
type Blueprint = {
  title: string;
  visual: string;
  visualEn: string;
  framing: string;
  /** 运镜的自由文本描述，保留给不看结构化字段的下游 */
  camera: string;
  action: string;
  transition: string;
  voiceover: string;
  motion: {
    camera: CameraMove;
    speed: CameraSpeed;
    amplitude: CameraAmplitude;
    subjectAction: string;
    subjectActionEn: string;
    ambient: string[];
    ambientEn: string[];
    arcStart: string;
    arcEnd: string;
    arcStartEn: string;
    arcEndEn: string;
    transitionOut: TransitionOut;
  };
};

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
function fitBlueprints(blueprints: Blueprint[], count: number, subject: string, subjectEn: string): Blueprint[] {
  if (count === blueprints.length) return blueprints;
  const opening = blueprints[0];
  const closing = blueprints[blueprints.length - 1];
  const middle = blueprints.slice(1, -1);

  if (count < blueprints.length) {
    return [opening, ...middle.slice(0, Math.max(0, count - 2)), closing];
  }

  /** 补出来的镜头轮换运镜，避免连续同运镜触发「运镜单调」告警。 */
  const rotation: Array<[CameraMove, string]> = [
    ['push_in', '缓慢推进'],
    ['truck_right', '向右横移'],
    ['rack_focus', '焦点从前景转到主体'],
  ];

  const extra: Blueprint[] = Array.from({ length: count - blueprints.length }, (_, index) => {
    const step = index + 1;
    const [cameraMove, cameraText] = rotation[index % rotation.length];
    return {
      title: `过程递进 ${step}`,
      visual: `${subject}的过程继续推进，呈现第 ${step + 1} 个可观察的变化。`,
      visualEn: `${subjectEn}, showing the ${step + 1}th observable change in the process`,
      framing: step % 2 === 0 ? '中景' : '近景',
      camera: cameraText,
      action: '主体完成一个新的可辨识动作，完成后停留半秒',
      transition: '动作匹配切',
      voiceover: `再看一步，${subject}还有值得停留的细节。`,
      motion: {
        camera: cameraMove,
        speed: 'slow',
        amplitude: 'subtle',
        subjectAction: '主体完成一个新的可辨识动作，动作结束后停留半秒',
        subjectActionEn: 'the subject completes one new recognisable gesture and holds still for half a second',
        ambient: ['空气中的浮尘缓慢移动'],
        ambientEn: ['fine dust drifting slowly through the light'],
        arcStart: '动作尚未开始，主体保持静止',
        arcEnd: '动作完成，主体回到稳定状态',
        arcStartEn: 'a still subject before the gesture',
        arcEndEn: 'a settled subject after the gesture',
        transitionOut: 'match_cut',
      },
    };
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

const isCoffeeBrief = (input: DirectorInput) => /咖啡|饮品|茶/.test(input.idea);

function subjectFor(input: DirectorInput) {
  if (isCoffeeBrief(input)) return '新中式咖啡店与一杯刚完成的咖啡';
  if (/口红|香水|护肤|商品|产品/.test(input.idea)) return '画面中的核心商品';
  if (/知识|科普|教程/.test(input.idea) || input.goal === '知识分享') return '正在被解释的核心知识点';
  return input.idea.replace(/[。！？].*$/, '').slice(0, 38);
}

/**
 * 英文版主体描述。
 *
 * 离线引擎是模板引擎，不是翻译器：除了内置的咖啡样例，它拿到的是用户
 * 任意中文输入，无法在纯函数里翻成地道英文。这里保留英文句式骨架，把
 * 中文原文原样嵌进去，比机翻出一句错的英文更诚实，也比留空更可用。
 */
function subjectEnFor(input: DirectorInput) {
  if (isCoffeeBrief(input)) return 'a modern Chinese-style coffee bar and a freshly made cup of coffee';
  if (/口红|香水|护肤|商品|产品/.test(input.idea)) return 'the hero product in frame';
  if (/知识|科普|教程/.test(input.idea) || input.goal === '知识分享') return 'the key idea being explained';
  return `the subject described as "${subjectFor(input)}"`;
}

function coffeeBlueprints(): Blueprint[] {
  return [
    {
      title: '停下来的一秒',
      visual: '清晨街道仍在快速流动，镜头停在一扇透出暖光的咖啡店窗前。',
      visualEn: 'an early morning street still rushing past a coffee shop window glowing with warm light',
      framing: '远景',
      camera: '缓慢推进',
      action: '窗内灯光亮起，街景保持轻微流动',
      transition: '环境声渐弱',
      voiceover: '城市很快，也要留一秒给自己。',
      motion: {
        camera: 'push_in',
        speed: 'very_slow',
        amplitude: 'subtle',
        subjectAction: '窗内暖光逐渐亮起，街上的行人虚影持续从画面前景掠过',
        subjectActionEn: 'the warm light inside the window slowly brightens while blurred pedestrians keep sweeping across the foreground',
        ambient: ['街上行人的虚影流动', '玻璃上的反光缓慢移动'],
        ambientEn: ['blurred pedestrians flowing past', 'reflections sliding slowly across the glass'],
        arcStart: '街道明亮嘈杂，窗内偏暗',
        arcEnd: '窗内暖光成为画面焦点，街道退为背景',
        arcStartEn: 'a bright busy street with a dim interior',
        arcEndEn: 'a glowing warm interior with the street fallen back into blur',
        transitionOut: 'dissolve',
      },
    },
    {
      title: '第一束光',
      visual: '晨光越过木格窗，落在咖啡器具和浅色木桌上。',
      visualEn: 'morning light crossing a wooden lattice window onto brewing tools on a pale wood table',
      framing: '中景',
      camera: '固定机位',
      action: '光影缓慢移动，不安排人物动作',
      transition: '光线匹配切',
      voiceover: '让早晨，从一束光开始。',
      motion: {
        camera: 'static',
        speed: 'very_slow',
        amplitude: 'subtle',
        subjectAction: '桌面上的光斑随时间缓慢向右移动，器具保持原位',
        subjectActionEn: 'the patch of light on the table drifts slowly to the right while the tools stay in place',
        ambient: ['光斑缓慢移动', '空气中的浮尘在光柱里漂浮'],
        ambientEn: ['the light patch drifting slowly', 'dust motes floating in the light beam'],
        arcStart: '光斑落在桌面左侧，器具处于阴影中',
        arcEnd: '光斑移到器具上，金属边缘出现高光',
        arcStartEn: 'a light patch on the left of the table with the tools in shadow',
        arcEndEn: 'the light patch on the tools with bright highlights along their metal edges',
        transitionOut: 'match_cut',
      },
    },
    {
      title: '一杯的诞生',
      visual: '热咖啡被缓慢注入带有东方纹样的陶瓷杯，蒸汽清晰可见。',
      visualEn: 'hot coffee being poured slowly into a ceramic cup with an oriental pattern, steam clearly visible',
      framing: '特写',
      camera: '轻微推进',
      action: '咖啡液持续落入杯中，仅保留一个动作',
      transition: '蒸汽叠化',
      voiceover: '香气，是今天最温柔的开场。',
      motion: {
        camera: 'push_in',
        speed: 'slow',
        amplitude: 'subtle',
        subjectAction: '咖啡液以稳定的细流持续注入杯中，液面缓慢升高',
        subjectActionEn: 'a steady thin stream of coffee keeps pouring into the cup as the liquid level rises',
        ambient: ['蒸汽向上盘旋', '液面细微晃动'],
        ambientEn: ['steam curling upward in slow spirals', 'the surface rippling faintly'],
        arcStart: '杯子接近空，蒸汽稀薄',
        arcEnd: '液面升到八分满，蒸汽变浓',
        arcStartEn: 'a nearly empty cup with thin steam',
        arcEndEn: 'a cup four-fifths full with thick curling steam',
        transitionOut: 'dissolve',
      },
    },
    {
      title: '递到手边',
      visual: '一只手将咖啡杯轻放在靠窗木桌上，杯底落桌后手离开。',
      visualEn: 'a hand setting the coffee cup down on a wooden table by the window, then withdrawing',
      framing: '近景',
      camera: '轻微推进',
      action: '手从右侧进入并放下杯子，动作结束后保持静止',
      transition: '动作匹配切',
      voiceover: '不必赶路，先好好喝一杯。',
      motion: {
        camera: 'push_in',
        speed: 'slow',
        amplitude: 'subtle',
        subjectAction: '一只手从画面右侧进入，把杯子放在桌面后退出画面',
        subjectActionEn: "a hand enters from frame right, sets the cup on the table and withdraws",
        ambient: ['蒸汽持续上升', '窗帘边缘轻微摆动'],
        ambientEn: ['steam rising continuously', 'the curtain edge swaying gently'],
        arcStart: '桌面是空的，手尚未进入画面',
        arcEnd: '杯子稳稳落在桌上，手已退出画面',
        arcStartEn: 'an empty table with no hand in frame',
        arcEndEn: 'the cup resting on the table with the hand out of frame',
        transitionOut: 'match_cut',
      },
    },
    {
      title: '把时间留给自己',
      visual: '顾客坐在窗边，双手捧杯望向晨光，店内安静而温暖。',
      visualEn: 'a customer sitting by the window holding the cup with both hands, looking into the morning light',
      framing: '中近景',
      camera: '缓慢拉远',
      action: '人物保持坐姿，只让蒸汽和窗帘轻微运动',
      transition: '自然淡出',
      voiceover: '在这里，把时间还给自己。',
      motion: {
        camera: 'pull_out',
        speed: 'very_slow',
        amplitude: 'moderate',
        subjectAction: '人物保持捧杯的坐姿不动，只有呼吸带来的极轻微起伏',
        subjectActionEn: 'the person holds the cup and stays seated, moving only with the faint rise of breathing',
        ambient: ['杯口蒸汽上升', '窗帘轻摆', '窗外光线缓慢变亮'],
        ambientEn: ['steam rising from the cup', 'the curtain swaying', 'the light outside slowly brightening'],
        arcStart: '画面停在人物与杯子的近距离关系上',
        arcEnd: '画面退到能看见整个靠窗座位与店内空间',
        arcStartEn: 'a close framing on the person and the cup',
        arcEndEn: 'a wider framing showing the whole window seat and the room',
        transitionOut: 'dissolve',
      },
    },
  ];
}

function genericBlueprints(input: DirectorInput, subject: string, subjectEn: string): Blueprint[] {
  return [
    {
      title: '三秒钩子',
      visual: `用一个反常规细节快速建立“${subject}”的视觉悬念。`,
      visualEn: `an unexpected detail that immediately raises a visual question about ${subjectEn}`,
      framing: '近景',
      camera: '快速推进',
      action: '主体完成一个清晰、可辨识的动作',
      transition: '硬切',
      voiceover: '你可能从没这样看过它。',
      motion: {
        camera: 'push_in',
        speed: 'fast',
        amplitude: 'moderate',
        subjectAction: '主体完成一个清晰可辨识的动作，动作在镜头到位时结束',
        subjectActionEn: 'the subject completes one clear recognisable action that lands as the camera settles',
        ambient: ['背景轻微虚化流动'],
        ambientEn: ['the blurred background drifting slightly'],
        arcStart: '主体尚未进入注意力中心',
        arcEnd: '主体占据画面中心并完成动作',
        arcStartEn: 'the subject off the centre of attention',
        arcEndEn: 'the subject centred in frame with the action finished',
        transitionOut: 'cut',
      },
    },
    {
      title: '建立场景',
      visual: `交代${subject}所处的空间、时间与关键关系。`,
      visualEn: `the space, time of day and key relationships around ${subjectEn}`,
      framing: '全景',
      camera: '固定机位',
      action: '环境保持稳定，主体进入画面',
      transition: '视线匹配切',
      voiceover: '先从它出现的地方说起。',
      motion: {
        camera: 'static',
        speed: 'very_slow',
        amplitude: 'subtle',
        subjectAction: '主体从画面一侧走入并停在预定位置',
        subjectActionEn: 'the subject walks in from one side of the frame and stops at its mark',
        ambient: ['环境光缓慢变化', '背景中有轻微的空气流动'],
        ambientEn: ['ambient light shifting slowly', 'faint air movement in the background'],
        arcStart: '画面里只有空场景',
        arcEnd: '主体到位，空间关系清晰可读',
        arcStartEn: 'an empty space with no subject in it',
        arcEndEn: 'the subject on its mark with the spatial relationship readable',
        transitionOut: 'match_cut',
      },
    },
    {
      title: '核心过程',
      visual: `聚焦${subject}最能体现价值的过程或变化。`,
      visualEn: `a close view of the process that best demonstrates the value of ${subjectEn}`,
      framing: '特写',
      camera: '轻微跟随',
      action: '只保留一个核心动作，完成后停留半秒',
      transition: '动作匹配切',
      voiceover: '真正重要的，藏在这个细节里。',
      motion: {
        camera: 'follow',
        speed: 'slow',
        amplitude: 'subtle',
        subjectAction: '镜头跟住主体完成唯一的核心动作，结束后停留半秒',
        subjectActionEn: 'the camera stays with the subject through its single core action, holding half a second after it ends',
        ambient: ['细小的材质反光随动作变化'],
        ambientEn: ['small specular highlights shifting with the movement'],
        arcStart: '过程刚刚开始，结果尚不可见',
        arcEnd: '过程完成，结果第一次可见',
        arcStartEn: 'the process at its first moment with no visible result',
        arcEndEn: 'the completed process with the result visible for the first time',
        transitionOut: 'match_cut',
      },
    },
    {
      title: '价值呈现',
      visual: `用结果画面回应开头悬念，突出${input.goal}。`,
      visualEn: `the finished result answering the opening question`,
      framing: '中近景',
      camera: '缓慢推进',
      action: '主体展示最终状态，不增加第二动作',
      transition: '柔和叠化',
      voiceover: '这就是它值得被记住的原因。',
      motion: {
        camera: 'push_in',
        speed: 'slow',
        amplitude: 'subtle',
        subjectAction: '主体保持最终状态，只有极轻微的自然运动',
        subjectActionEn: 'the subject holds its final state with only the slightest natural movement',
        ambient: ['光线在表面缓慢移动'],
        ambientEn: ['light travelling slowly across the surface'],
        arcStart: '结果以中景呈现',
        arcEnd: '镜头推近到能看清关键细节',
        arcStartEn: 'the result in a medium frame',
        arcEndEn: 'a tight frame close enough to read the key detail',
        transitionOut: 'dissolve',
      },
    },
    {
      title: '收束记忆',
      visual: `以统一风格的标志性画面收束${subject}。`,
      visualEn: `a signature closing frame that resolves ${subjectEn} in the film's own visual language`,
      framing: '中景',
      camera: '缓慢拉远',
      action: '主体保持稳定，仅保留环境微动',
      transition: '自然淡出',
      voiceover: input.platform === 'TikTok' ? 'Make the moment yours.' : '把这一刻，留给自己。',
      motion: {
        camera: 'pull_out',
        speed: 'very_slow',
        amplitude: 'moderate',
        subjectAction: '主体保持静止，画面向后退开露出更完整的环境',
        subjectActionEn: 'the subject stays still while the frame retreats to reveal more of the environment',
        ambient: ['环境中的轻微空气流动', '光线缓慢衰减'],
        ambientEn: ['faint air movement in the space', 'the light slowly falling off'],
        arcStart: '画面聚焦在主体上',
        arcEnd: '画面退开，主体成为整体空间的一部分',
        arcStartEn: 'a frame focused tightly on the subject',
        arcEndEn: 'an open frame with the subject as part of the whole space',
        transitionOut: 'dissolve',
      },
    },
  ];
}

export function createFallbackPlan(input: DirectorInput): StoryboardPlan {
  const subject = subjectFor(input);
  const subjectEn = subjectEnFor(input);
  const drafted = isCoffeeBrief(input) ? coffeeBlueprints() : genericBlueprints(input, subject, subjectEn);
  const blueprints = fitBlueprints(drafted, fitShotCount(input.duration, drafted.length), subject, subjectEn);
  const durations = splitDuration(input.duration, blueprints.length);
  const warmPalette = /治愈|温暖|新中式|东方/.test(input.style + input.idea);

  const styleBible: StyleBible = {
    palette: warmPalette
      ? '低饱和米白、深木色与一处陶土橙点缀'
      : '低饱和主色，单一强调色贯穿全部镜头',
    paletteEn: warmPalette
      ? 'desaturated off-white and dark wood with a single terracotta accent'
      : 'a desaturated base palette with one accent colour carried across every shot',
    lighting: '统一使用同一侧自然光，色温保持温暖但不过度泛黄',
    lightingEn: 'a single natural key light from the same side throughout, warm but never yellow-cast',
    texture: '轻微胶片颗粒，真实材质，克制景深',
    textureEn: 'fine film grain, honest materials, restrained depth of field',
    lensSet: ['50mm', 'f/2.0', '24fps'],
    consistencyLocks: [
      '主体外观与关键颜色',
      '光线方向与时间段',
      '9:16竖屏构图',
      '不新增无关人物或道具',
    ],
  };

  const shots: Shot[] = blueprints.map((item, index) => {
    const duration = durations[index];
    const risk = /手|倒|液体|人物/.test(item.visual + item.action) ? '中' : '低';
    const base: Shot = {
      id: `shot-${index + 1}`,
      title: item.title,
      duration,
      visual: item.visual,
      visualEn: item.visualEn,
      framing: item.framing,
      camera: item.camera,
      action: item.action,
      transition: item.transition,
      voiceover: item.voiceover,
      imagePrompt: '',
      videoPrompt: '',
      negativePrompt:
        '主体变形，手部错误，背景漂移，闪烁，突然变焦，多余人物，文字乱码，物体凭空出现，镜头抖动',
      generationMethod: index === 0 ? '文生图 → 图生视频' : '参考图生图 → 图生视频',
      score: risk === '中' ? 82 : 91,
      riskLevel: risk,
      issues: risk === '中' ? ['涉及手部或液体运动，建议保留单一动作并准备备用首帧'] : [],
      motion: {
        camera: item.motion.camera,
        cameraSpeed: item.motion.speed,
        cameraAmplitude: item.motion.amplitude,
        subjectAction: item.motion.subjectAction,
        subjectActionEn: item.motion.subjectActionEn,
        ambientMotion: item.motion.ambient,
        ambientMotionEn: item.motion.ambientEn,
        temporalArc: {
          start: item.motion.arcStart,
          end: item.motion.arcEnd,
          startEn: item.motion.arcStartEn,
          endEn: item.motion.arcEndEn,
        },
        transitionOut: item.motion.transitionOut,
      },
      prompts: { image: { en: '', zh: '' }, video: { en: '', zh: '' }, negative: { en: '', zh: '' } },
      lockedVariant: null,
      isCoverFrame: false,
      look: null,
      variantBase: null,
    };

    // 离线引擎不再手写 Prompt 字符串：它只负责结构化数据，
    // 双语文本一律由编译器产出，保证与在线模式走完全同一条路径。
    const prompts = compileShotPrompts({ shot: base, bible: styleBible, input });
    return {
      ...base,
      prompts,
      imagePrompt: prompts.image.zh,
      videoPrompt: prompts.video.zh,
      negativePrompt: prompts.negative.zh || base.negativePrompt,
    };
  });

  const plan: Omit<StoryboardPlan, 'evaluation'> = {
    title: isCoffeeBrief(input) ? '把时间还给一杯咖啡' : `${subject} · ${input.duration}秒创意短片`,
    logline: `为${input.audience}设计的${input.duration}秒${input.platform}短片，用清晰的视觉递进完成${input.goal}。`,
    creativeAngle: '从一个可感知的细节切入，以“钩子—建立—过程—价值—记忆点”的结构降低理解成本。',
    hook: blueprints[0].visual,
    structure: '3秒建立钩子，中段用单动作镜头推进，结尾回收情绪与品牌记忆。',
    audienceInsight: `${input.audience}更容易被具体细节和真实氛围吸引，避免直接堆叠卖点。`,
    styleBible,
    // 离线引擎不编造人物与道具锚点：那些应当来自用户上传的参考素材，
    // 或者模型对具体 Brief 的理解。这里只留一份空壳，由编译层补齐能补的部分。
    consistency: emptyConsistencyBible(),
    shots,
  };

  return applyDynamicEvaluation(input, plan);
}
