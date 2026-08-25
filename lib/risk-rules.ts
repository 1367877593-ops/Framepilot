import type { Issue } from './issues';
import { maxSecondsPerRun } from './generation-plan';
import { DEFAULT_PRESET, type ModelPreset } from './model-presets';
import type { Shot } from './storyboard';
import { framingToEnglish } from './taxonomy';

/**
 * 风险规则库。
 *
 * 「风险可解释」如果停在提示层面，对用户就是无效信息——他知道有风险，
 * 但不知道改哪个词。所以每条规则必须凑齐三要素：
 * what（哪个镜头的哪个元素）+ why（为什么会崩）+ fix（点一下就改好）。
 *
 * fix 直接改写 Shot 字段，由调用方重新编译 Prompt；只给文字建议的规则
 * 不该出现在这个文件里。
 */

export type RiskFixAction =
  | 'text-to-overlay'
  | 'reframe-hands'
  | 'split-shot'
  | 'slow-camera'
  | 'reframe-walking';

const TEXT_IN_FRAME = /清晰的?文字|文案|标题|招牌|品牌名|logo|LOGO|字幕出现在画面|手写字/;
const HAND_DETAIL = /手指|手部|双手|手掌|一只手|捏|倒水|注水|拿起|握住/;
const CLOSE_FRAMING = /特写|近景|微距/;
/**
 * 已经改成过肩或半遮挡之后就不该再报手部风险。
 * 修复动作留下的「过肩中近景」仍然包含「近景」，不排除掉的话
 * 这条规则永远无法被自己的修复清掉——用户可以一直点下去。
 */
const OCCLUDED_FRAMING = /过肩|遮挡|背面|背对/;
const DENSE_TEXTURE = /人群|树叶|草丛|纹理|格纹|栅栏|书架|砖墙|水面波纹|雨/;
const WALKING_FRONTAL = /走|行走|迈步|走来|走向/;
const WIDE_FRAMING = /全景|远景|大远景/;

/** 数一数镜头里有几个会动的主体。三个以上，模型很容易把它们糊成一团。 */
export function countMovingSubjects(shot: Shot) {
  const text = `${shot.visual}${shot.action}${shot.motion.subjectAction}`;
  const subjects = ['人物', '顾客', '店员', '手', '车', '猫', '狗', '飞鸟', '行人', '孩子'];
  const hits = subjects.filter((word) => text.includes(word)).length;
  const ambient = shot.motion.ambientMotion.length;
  return hits + (ambient > 2 ? 1 : 0);
}

export function detectRisks(shot: Shot, preset: ModelPreset = DEFAULT_PRESET): Issue[] {
  const issues: Issue[] = [];
  const scene = `${shot.visual} ${shot.action}`;

  if (TEXT_IN_FRAME.test(scene)) {
    issues.push({
      level: 'warning',
      code: 'risk:text-render',
      shotId: shot.id,
      field: 'visual',
      message: '画面里需要出现清晰文字，而视频模型的文字渲染几乎必然乱码',
      autoFix: {
        label: '改为后期字幕叠加',
        action: 'text-to-overlay',
        payload: { shotId: shot.id },
      },
    });
  }

  if (HAND_DETAIL.test(scene) && CLOSE_FRAMING.test(shot.framing) && !OCCLUDED_FRAMING.test(shot.framing)) {
    issues.push({
      level: 'warning',
      code: 'risk:hand-detail',
      shotId: shot.id,
      field: 'framing',
      message: '特写下的手部精细动作是最容易畸变的一类画面：多指、断指、穿模',
      autoFix: {
        label: '改为过肩半遮挡构图',
        action: 'reframe-hands',
        payload: { shotId: shot.id },
      },
    });
  }

  if (countMovingSubjects(shot) >= 3) {
    issues.push({
      level: 'warning',
      code: 'risk:crowded-subjects',
      shotId: shot.id,
      field: 'action',
      message: '单镜出现 3 个以上运动主体，模型容易把它们互相融合或换脸',
      autoFix: {
        label: '拆成两个镜头',
        action: 'split-shot',
        payload: { shotId: shot.id },
      },
    });
  }

  if (shot.motion.cameraSpeed === 'fast' && DENSE_TEXTURE.test(scene)) {
    issues.push({
      level: 'warning',
      code: 'risk:fast-dense',
      shotId: shot.id,
      field: 'motion.cameraSpeed',
      message: '快速运镜叠加密集纹理，生成结果容易糊成一片或逐帧闪烁',
      autoFix: {
        label: '把运镜降到中速',
        action: 'slow-camera',
        payload: { shotId: shot.id, value: 'medium' },
      },
    });
  }

  const limit = maxSecondsPerRun(preset);
  if (shot.duration > limit) {
    issues.push({
      level: 'error',
      code: 'risk:over-model-limit',
      shotId: shot.id,
      field: 'duration',
      message: `${shot.duration} 秒超过该模型单次生成上限 ${limit} 秒，必须拆成多段`,
      autoFix: {
        label: '拆成两个镜头',
        action: 'split-shot',
        payload: { shotId: shot.id },
      },
    });
  }

  if (
    WIDE_FRAMING.test(shot.framing)
    && WALKING_FRONTAL.test(scene)
    && /人物|顾客|店员|模特/.test(scene)
    && !OCCLUDED_FRAMING.test(`${shot.framing}${shot.visual}`)
  ) {
    issues.push({
      level: 'warning',
      code: 'risk:frontal-walk',
      shotId: shot.id,
      field: 'framing',
      message: '人物正面全身走动是穿模与多脚的高发场景',
      autoFix: {
        label: '改为中景以上或背面跟拍',
        action: 'reframe-walking',
        payload: { shotId: shot.id },
      },
    });
  }

  return issues;
}

export function detectPlanRisks(shots: Shot[], preset: ModelPreset = DEFAULT_PRESET) {
  return shots.flatMap((shot) => detectRisks(shot, preset));
}

/**
 * 执行一键修复。
 *
 * 只改结构化字段，不改 Prompt 文本——Prompt 由编译器重新渲染。
 * `split-shot` 返回 null，因为拆镜头会改变镜头数量，属于结构变更，
 * 由调用方走已有的拆分流程处理。
 */
export function applyRiskFix(shot: Shot, action: RiskFixAction, payload?: Record<string, unknown>): Shot | null {
  switch (action) {
    case 'text-to-overlay':
      return {
        ...shot,
        visual: shot.visual.replace(TEXT_IN_FRAME, '一块留白区域（文字后期叠加）'),
        visualEn: shot.visualEn
          ? `${shot.visualEn} (leave clean negative space here; text is added in post)`
          : shot.visualEn,
        // 判重要认准这条自己加的约束。默认负面项里本来就有「文字乱码」，
        // 只查「文字」会误判成已经加过——那两件事不是一回事：
        // 一个是别把字写歪，一个是画面里根本不要出现字。
        negativePrompt: shot.negativePrompt.includes('任何文字')
          ? shot.negativePrompt
          : `${shot.negativePrompt}，任何文字、字母与数字`,
      };

    case 'reframe-hands': {
      const framing = '过肩中近景';
      return {
        ...shot,
        framing,
        visual: `${shot.visual}（改为过肩视角，手部部分被遮挡）`,
        visualEn: shot.visualEn
          ? `${shot.visualEn}, shot over the shoulder with the hands partly occluded`
          : `an over-the-shoulder ${framingToEnglish(framing)} with the hands partly occluded`,
      };
    }

    case 'slow-camera':
      return {
        ...shot,
        motion: {
          ...shot.motion,
          cameraSpeed: (payload?.value as Shot['motion']['cameraSpeed']) ?? 'medium',
        },
      };

    case 'reframe-walking': {
      const framing = '中景';
      return {
        ...shot,
        framing,
        visual: `${shot.visual}（改为背面跟拍，不拍正面全身）`,
        visualEn: shot.visualEn
          ? `${shot.visualEn}, following the subject from behind rather than a frontal full-body view`
          : shot.visualEn,
        motion: { ...shot.motion, camera: 'follow' },
      };
    }

    case 'split-shot':
      // 结构变更交给调用方，这里不动镜头数组。
      return null;
  }
}
