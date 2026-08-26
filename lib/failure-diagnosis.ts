import type { Issue } from './issues';
import type { ShotFixAction } from './shot-fixes';
import type { Shot } from './storyboard';

/**
 * 失败回流闭环。
 *
 * 用户拿到一段崩掉的生成结果，现在只能凭感觉重写整套 Prompt。
 * 这里做的是相反的事：把「哪里不对」的自然语言描述，映射成
 * 「改哪个字段、改成什么、为什么」——定向修改，不重新生成一整套。
 *
 * 症状词表刻意写得口语化：用户会打「手指怪怪的」「像张照片」，
 * 不会打「主体形变」「时序退化」。
 */
export type FailureSymptom = {
  code: string;
  patterns: RegExp;
  /** 指向要改的字段，UI 据此定位 */
  field: string;
  why: string;
  fix: { label: string; action: ShotFixAction; payload?: Record<string, unknown> } | null;
};

export const FAILURE_SYMPTOMS: FailureSymptom[] = [
  {
    code: 'hands',
    patterns: /手指|多指|六指|断指|手.{0,2}(怪|畸形|变形|错)|手部|hand/i,
    field: 'framing',
    why: '手部是模型形变率最高的部位，特写下尤其明显',
    fix: { label: '改为过肩半遮挡构图', action: 'reframe-hands' },
  },
  {
    code: 'identity-drift',
    patterns: /换脸|不是同一个|人物?变(了|样)|主体变(了|样)|杯子变|长得不一样|前后不一致|identity/i,
    field: 'consistency',
    why: '跨镜头主体漂移几乎都是因为锚点描述不够具体或每镜写法不同',
    fix: { label: '去补一致性锚点', action: 'strengthen-anchor' },
  },
  {
    code: 'frozen',
    patterns: /不动|没动|静止|像(张)?照片|几乎静止|动得太少|no motion|static/i,
    field: 'motion.ambientMotion',
    why: '缺少可执行的运动来源时，模型会输出近似静止的画面加轻微漂移',
    fix: { label: '补一层环境动态', action: 'add-ambient-motion' },
  },
  {
    code: 'flicker',
    patterns: /闪烁|抖动|跳帧|忽明忽暗|flicker|jitter/i,
    field: 'motion.cameraSpeed',
    why: '运镜过快或幅度过大时，帧间一致性最先崩',
    fix: { label: '把运镜降到中速', action: 'slow-camera', payload: { value: 'medium' } },
  },
  {
    code: 'morph',
    patterns: /融化|变形|扭曲|糊(成|了)|morph|melt|warp/i,
    field: 'motion.cameraAmplitude',
    why: '大幅度运镜会让模型在帧间重建大量新像素，形变概率显著上升',
    fix: { label: '把幅度降为适中', action: 'set-amplitude', payload: { value: 'moderate' } },
  },
  {
    code: 'garbled-text',
    patterns: /文字|乱码|字.{0,3}(看不清|错|乱)|招牌.{0,3}(乱|错)|garbled|text/i,
    field: 'visual',
    why: '视频模型的文字渲染几乎必然出错，这一点靠改 Prompt 解决不了',
    fix: { label: '改为后期字幕叠加', action: 'text-to-overlay' },
  },
  {
    code: 'extra-objects',
    patterns: /多(出|了).{0,4}(人|手|物|东西)|凭空(出现|多)|多余|extra (person|object|limb)/i,
    field: 'negativePrompt',
    why: '负面约束没有点名这一类失败，模型就没有被明确禁止',
    fix: {
      label: '把这一类写进负面约束',
      action: 'strengthen-negative',
      payload: { terms: '画面中凭空出现的人物、肢体或物体' },
    },
  },
  {
    code: 'unfinished-action',
    patterns: /没(做|走|完)完|只做了一半|动作.{0,3}(断|截|没结束)|来不及|unfinished/i,
    field: 'motion.subjectAction',
    why: '一个镜头里塞了不止一个动作，或者时长撑不住这个动作',
    fix: { label: '只保留一个核心动作', action: 'simplify-action' },
  },
  {
    code: 'background-drift',
    patterns: /背景.{0,3}(变|漂|飘|动)|场景变|房间变|drift/i,
    field: 'consistency.space',
    why: '空间锚点缺失时，模型会在每一帧重新想象背景',
    fix: { label: '去补空间锚点', action: 'strengthen-anchor' },
  },
  {
    code: 'monotonous',
    patterns: /太平|没张力|太普通|无聊|平淡|boring|flat/i,
    field: 'motion.camera',
    why: '这不是生成失败，是镜头设计本身保守了',
    fix: { label: '换一个运镜', action: 'vary-camera' },
  },
];

/**
 * 诊断一段失败描述。
 *
 * 一段描述可能同时命中多个症状（「手指怪怪的，而且背景一直在变」），
 * 全部返回；一个都不命中时也要说清楚，不能假装看懂了。
 */
export function diagnoseFailure(description: string, shot: Shot): Issue[] {
  const text = description.trim();
  if (!text) return [];

  const hits = FAILURE_SYMPTOMS.filter((symptom) => symptom.patterns.test(text));

  if (hits.length === 0) {
    return [{
      level: 'info',
      code: 'failure:unrecognized',
      shotId: shot.id,
      field: 'description',
      message: '这段描述没有匹配到已知的失败模式。可以换个说法，比如「手指变形」「主体前后不是同一个」「几乎不动」「画面闪烁」「背景一直在变」。',
    }];
  }

  return hits.map((symptom) => ({
    level: 'warning' as const,
    code: `failure:${symptom.code}`,
    shotId: shot.id,
    field: symptom.field,
    message: `${symptom.why}`,
    autoFix: symptom.fix
      ? { label: symptom.fix.label, action: symptom.fix.action, payload: symptom.fix.payload }
      : undefined,
  }));
}

/** 已知的失败模式清单，UI 上作为输入提示展示。 */
export const KNOWN_SYMPTOM_HINTS = [
  '手指变形',
  '主体前后不是同一个',
  '几乎不动，像张照片',
  '画面闪烁',
  '背景一直在变',
  '文字乱码',
  '多出一只手',
  '动作没做完',
];
