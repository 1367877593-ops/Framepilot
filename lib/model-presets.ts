import type { CameraMove } from './taxonomy';

/**
 * 模型方言预设。
 *
 * 不同视频模型对 Prompt 的偏好差异很大：海外模型吃英文长句和导演语言，
 * 国内模型吃中文的「主体 + 运动 + 场景 + 镜头」结构。同一个「推镜」在
 * Runway 里写 `push in`、在可灵里写「镜头缓慢推进」效果最好。
 * 这一层只负责调整措辞与组织方式，不改变镜头的语义内容。
 */
export const MODEL_PRESETS = [
  'veo',
  'runway',
  'sora',
  'kling',
  'jimeng',
  'hailuo',
  'generic',
] as const;

export type ModelPreset = (typeof MODEL_PRESETS)[number];

export type PresetConfig = {
  label: string;
  /** 该模型更认哪种语言，UI 会把这一版提为主版 */
  preferredLanguage: 'en' | 'zh';
  /** 建议的 Prompt 上限（字符数），超出会在 UI 提示 */
  maxLength: number;
  supportsNegativePrompt: boolean;
  /** prose = 自然语言段落；tagged = 分段标签式 */
  syntaxStyle: 'prose' | 'tagged';
  /** 同一个运镜在这个模型里的最佳写法，未覆盖的运镜回落到 taxonomy 通用说法 */
  cameraKeywordDialect: Partial<Record<CameraMove, string>>;
  note: string;
};

export const modelPresets: Record<ModelPreset, PresetConfig> = {
  veo: {
    label: 'Veo',
    preferredLanguage: 'en',
    maxLength: 1600,
    supportsNegativePrompt: true,
    syntaxStyle: 'prose',
    cameraKeywordDialect: {
      push_in: 'the camera slowly dollies in',
      pull_out: 'the camera slowly dollies out',
      orbit: 'the camera arcs around the subject',
      follow: 'the camera tracks alongside the subject',
    },
    note: '吃自然语言长句与导演语言，可以写完整的时间演进。',
  },
  runway: {
    label: 'Runway',
    preferredLanguage: 'en',
    maxLength: 900,
    supportsNegativePrompt: false,
    syntaxStyle: 'prose',
    cameraKeywordDialect: {
      push_in: 'push in',
      pull_out: 'pull out',
      pan_left: 'pan left',
      pan_right: 'pan right',
      truck_left: 'truck left',
      truck_right: 'truck right',
      crane_up: 'crane up',
      crane_down: 'crane down',
      orbit: 'orbit',
      handheld: 'handheld',
      rack_focus: 'rack focus',
    },
    note: '运镜关键词权重高，句子越短越准；图生视频不接受负面 Prompt。',
  },
  sora: {
    label: 'Sora',
    preferredLanguage: 'en',
    maxLength: 1400,
    supportsNegativePrompt: false,
    syntaxStyle: 'prose',
    cameraKeywordDialect: {},
    note: '偏好完整的场景叙述与物理描述，不使用负面 Prompt。',
  },
  kling: {
    label: '可灵 Kling',
    preferredLanguage: 'zh',
    maxLength: 900,
    supportsNegativePrompt: true,
    syntaxStyle: 'tagged',
    cameraKeywordDialect: {
      push_in: '镜头推进',
      pull_out: '镜头拉远',
      orbit: '镜头环绕',
      follow: '镜头跟随',
      handheld: '手持跟拍',
    },
    note: '中文原生理解更好；按「主体 + 运动 + 场景 + 镜头 + 光影」组织。',
  },
  jimeng: {
    label: '即梦 / Seedance',
    preferredLanguage: 'zh',
    maxLength: 1000,
    supportsNegativePrompt: true,
    syntaxStyle: 'tagged',
    cameraKeywordDialect: {
      push_in: '缓慢推近',
      pull_out: '缓慢拉远',
      orbit: '环绕运镜',
    },
    note: '对风格词敏感，分层标签写法命中率更高。',
  },
  hailuo: {
    label: '海螺 Hailuo',
    preferredLanguage: 'zh',
    maxLength: 600,
    supportsNegativePrompt: false,
    syntaxStyle: 'prose',
    cameraKeywordDialect: {
      push_in: '镜头推进',
      pull_out: '镜头拉远',
    },
    note: '简洁优先，长 Prompt 反而降低遵循度。',
  },
  generic: {
    label: '通用',
    preferredLanguage: 'en',
    maxLength: 1200,
    supportsNegativePrompt: true,
    syntaxStyle: 'prose',
    cameraKeywordDialect: {},
    note: '不确定目标模型时使用，保留完整结构。',
  },
};

export const DEFAULT_PRESET: ModelPreset = 'generic';

export function isModelPreset(value: string): value is ModelPreset {
  return (MODEL_PRESETS as readonly string[]).includes(value);
}
