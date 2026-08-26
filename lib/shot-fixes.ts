import { expandTerm } from './prompt-lint';
import type { Shot } from './storyboard';
import { CAMERA_MOVES, cameraTerms, detectCameraMove, type CameraMove } from './taxonomy';

/**
 * 一键修复的统一执行器。
 *
 * 修复动作来自三个地方：动态语义校验器、泛化词 lint、风险规则库，
 * 还有失败回流的定向建议。它们必须共用同一个执行器和同一个动作联合类型——
 * 各自实现一份的结果是：某个来源发出的按钮点下去什么都不会发生，
 * 而 UI 上看不出区别。
 */
export type ShotFixAction =
  // 风险规则库
  | 'text-to-overlay'
  | 'reframe-hands'
  | 'slow-camera'
  | 'reframe-walking'
  // 动态语义校验器
  | 'add-ambient-motion'
  | 'derive-temporal-arc'
  | 'set-amplitude'
  | 'derive-camera'
  | 'vary-camera'
  | 'recompile-shot'
  // 失败回流
  | 'strengthen-negative'
  | 'simplify-action'
  // 需要改动镜头之外的东西
  | 'split-shot'
  | 'set-cover-frame'
  | 'strengthen-anchor'
  | 'expand-vague-term';

/**
 * 修复结果。
 * 有些修复只改一个镜头，有些会改变镜头数量或方案级设定——
 * 把这个区别显式返回，调用方才知道该走哪条路径，而不是猜。
 */
export type FixOutcome =
  | { kind: 'shot'; shot: Shot }
  | { kind: 'split'; shotId: string }
  | { kind: 'cover-frame'; shotId: string }
  | { kind: 'open-bible' }
  | { kind: 'recompile'; shotId: string }
  | { kind: 'unhandled'; action: string };

const TEXT_IN_FRAME = /清晰的?文字|文案|标题|招牌|品牌名|logo|LOGO|字幕出现在画面|手写字/;

/** 动作链按连接词切到第一段：动作过载时留一个核心动作就够了。 */
function firstClause(value: string) {
  const [head] = value.split(/[，,；;。]|然后|接着|随后|同时|并且|之后再/);
  return head?.trim() || value.trim();
}

/** 换一个不与前后重复的运镜。顺序固定，保证同一输入永远得到同一结果。 */
function nextCamera(current: CameraMove): CameraMove {
  const rotation: CameraMove[] = ['push_in', 'truck_right', 'orbit', 'rack_focus', 'pull_out', 'follow'];
  const index = rotation.indexOf(current);
  return rotation[(index + 1) % rotation.length] ?? 'push_in';
}

export function applyShotFix(
  shot: Shot,
  action: ShotFixAction,
  payload: Record<string, unknown> = {},
): FixOutcome {
  switch (action) {
    case 'split-shot':
      return { kind: 'split', shotId: shot.id };

    case 'set-cover-frame':
      return { kind: 'cover-frame', shotId: shot.id };

    case 'strengthen-anchor':
      return { kind: 'open-bible' };

    case 'recompile-shot':
      return { kind: 'recompile', shotId: shot.id };

    case 'expand-vague-term': {
      const field = String(payload.field ?? '');
      const code = String(payload.code ?? '');
      const lang: 'en' | 'zh' = field.endsWith('.en') ? 'en' : 'zh';
      const slot = field.includes('image') ? 'image' : field.includes('negative') ? 'negative' : 'video';
      const current = shot.prompts[slot][lang];
      const next = expandTerm(current, code, lang);
      return {
        kind: 'shot',
        shot: { ...shot, prompts: { ...shot.prompts, [slot]: { ...shot.prompts[slot], [lang]: next } } },
      };
    }

    case 'text-to-overlay':
      return {
        kind: 'shot',
        shot: {
          ...shot,
          visual: shot.visual.replace(TEXT_IN_FRAME, '一块留白区域（文字后期叠加）'),
          visualEn: shot.visualEn
            ? `${shot.visualEn} (leave clean negative space here; text is added in post)`
            : shot.visualEn,
          negativePrompt: shot.negativePrompt.includes('任何文字')
            ? shot.negativePrompt
            : `${shot.negativePrompt}，任何文字、字母与数字`,
        },
      };

    case 'reframe-hands':
      return {
        kind: 'shot',
        shot: {
          ...shot,
          framing: '过肩中近景',
          visual: `${shot.visual}（改为过肩视角，手部部分被遮挡）`,
          visualEn: shot.visualEn
            ? `${shot.visualEn}, shot over the shoulder with the hands partly occluded`
            : 'an over-the-shoulder medium close-up with the hands partly occluded',
        },
      };

    case 'reframe-walking':
      return {
        kind: 'shot',
        shot: {
          ...shot,
          framing: '中景',
          visual: `${shot.visual}（改为背面跟拍，不拍正面全身）`,
          visualEn: shot.visualEn
            ? `${shot.visualEn}, following the subject from behind rather than a frontal full-body view`
            : shot.visualEn,
          motion: { ...shot.motion, camera: 'follow' },
        },
      };

    case 'slow-camera':
      return {
        kind: 'shot',
        shot: {
          ...shot,
          motion: {
            ...shot.motion,
            cameraSpeed: (payload.value as Shot['motion']['cameraSpeed']) ?? 'medium',
          },
        },
      };

    case 'set-amplitude':
      return {
        kind: 'shot',
        shot: {
          ...shot,
          motion: {
            ...shot.motion,
            cameraAmplitude: (payload.value as Shot['motion']['cameraAmplitude']) ?? 'moderate',
          },
        },
      };

    case 'add-ambient-motion': {
      if (shot.motion.ambientMotion.length > 0) return { kind: 'shot', shot };
      return {
        kind: 'shot',
        shot: {
          ...shot,
          motion: {
            ...shot.motion,
            ambientMotion: ['空气与光线在画面中有细微流动'],
            ambientMotionEn: ['faint movement of air and light across the frame'],
          },
        },
      };
    }

    case 'derive-temporal-arc': {
      const action = shot.motion.subjectAction.trim() || shot.action.trim();
      const actionEn = shot.motion.subjectActionEn.trim();
      return {
        kind: 'shot',
        shot: {
          ...shot,
          motion: {
            ...shot.motion,
            temporalArc: {
              start: `${action}尚未开始，主体保持起始状态`,
              end: `${action}已完成，主体停在结束状态`,
              startEn: actionEn ? `the subject before ${actionEn}` : '',
              endEn: actionEn ? `the subject after ${actionEn}` : '',
            },
          },
        },
      };
    }

    case 'derive-camera': {
      const detected = detectCameraMove(shot.camera);
      if (!detected) return { kind: 'shot', shot };
      return { kind: 'shot', shot: { ...shot, motion: { ...shot.motion, camera: detected } } };
    }

    case 'vary-camera': {
      const next = nextCamera(shot.motion.camera);
      return {
        kind: 'shot',
        shot: {
          ...shot,
          camera: cameraTerms[next].zh,
          motion: { ...shot.motion, camera: next },
        },
      };
    }

    case 'strengthen-negative': {
      const extra = String(payload.terms ?? '').trim();
      if (!extra || shot.negativePrompt.includes(extra)) return { kind: 'shot', shot };
      return { kind: 'shot', shot: { ...shot, negativePrompt: `${shot.negativePrompt}，${extra}` } };
    }

    case 'simplify-action': {
      const trimmed = firstClause(shot.motion.subjectAction || shot.action);
      return {
        kind: 'shot',
        shot: {
          ...shot,
          action: trimmed,
          motion: { ...shot.motion, subjectAction: trimmed },
        },
      };
    }
  }
}

/** 运镜枚举的完整列表，供 UI 与测试引用，避免各处硬编码。 */
export const ALL_CAMERA_MOVES = CAMERA_MOVES;
