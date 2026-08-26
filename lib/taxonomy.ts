/**
 * 全片共用的镜头语言词表。
 *
 * 双语编译、校验器、模型方言适配和 UI 下拉框都从这里取值：
 * 任何一个运镜、速度或转场的中英说法只能在这个文件里定义一次，
 * 否则「英文版说 push-in、中文版说推近、校验器只认推进」这类
 * 三处不一致的 bug 会稳定复现。
 */

export const CAMERA_MOVES = [
  'static',
  'push_in',
  'pull_out',
  'pan_left',
  'pan_right',
  'tilt_up',
  'tilt_down',
  'truck_left',
  'truck_right',
  'crane_up',
  'crane_down',
  'dolly_zoom',
  'orbit',
  'handheld',
  'follow',
  'rack_focus',
] as const;

export type CameraMove = (typeof CAMERA_MOVES)[number];

export const CAMERA_SPEEDS = ['very_slow', 'slow', 'medium', 'fast'] as const;
export type CameraSpeed = (typeof CAMERA_SPEEDS)[number];

export const CAMERA_AMPLITUDES = ['subtle', 'moderate', 'dramatic'] as const;
export type CameraAmplitude = (typeof CAMERA_AMPLITUDES)[number];

export const TRANSITIONS_OUT = ['cut', 'match_cut', 'dissolve', 'whip_pan', 'speed_ramp'] as const;
export type TransitionOut = (typeof TRANSITIONS_OUT)[number];

/**
 * 运镜写法只描述「怎么动」，不带速度形容词。
 * 速度与幅度分别由 speedTerms / amplitudeTerms 提供，混在一起会拼出
 * 「slow dolly push-in slowly」这种自己跟自己重复的句子。
 */
type Term = {
  /** 英文 Prompt 里直接可用的写法 */
  en: string;
  /** 中文 Prompt 里直接可用的写法 */
  zh: string;
  /** UI 上显示的短标签 */
  label: string;
};

/** 运镜是否真的产生画面位移。static 与 rack_focus 都不位移，但后者有焦点变化。 */
const STILL_CAMERAS = new Set<CameraMove>(['static']);

export const cameraTerms: Record<CameraMove, Term> = {
  static: { en: 'locked-off static shot', zh: '固定机位', label: '固定' },
  push_in: { en: 'dolly push-in', zh: '向前推进', label: '推' },
  pull_out: { en: 'dolly pull-out', zh: '向后拉远', label: '拉' },
  pan_left: { en: 'pan left', zh: '向左摇摄', label: '左摇' },
  pan_right: { en: 'pan right', zh: '向右摇摄', label: '右摇' },
  tilt_up: { en: 'tilt up', zh: '向上仰摇', label: '上仰' },
  tilt_down: { en: 'tilt down', zh: '向下俯摇', label: '下俯' },
  truck_left: { en: 'truck left', zh: '向左横移', label: '左移' },
  truck_right: { en: 'truck right', zh: '向右横移', label: '右移' },
  crane_up: { en: 'crane up', zh: '升降机上升', label: '升' },
  crane_down: { en: 'crane down', zh: '升降机下降', label: '降' },
  dolly_zoom: { en: 'dolly zoom', zh: '滑动变焦', label: '滑变焦' },
  orbit: { en: 'orbit around the subject', zh: '环绕主体', label: '环绕' },
  handheld: { en: 'handheld follow', zh: '手持跟随', label: '手持' },
  follow: { en: 'tracking shot following the subject', zh: '跟拍主体', label: '跟拍' },
  rack_focus: { en: 'rack focus', zh: '焦点转移', label: '变焦点' },
};

export const speedTerms: Record<CameraSpeed, Term> = {
  very_slow: { en: 'very slowly', zh: '极缓慢地', label: '极慢' },
  slow: { en: 'slowly', zh: '缓慢地', label: '慢' },
  medium: { en: 'at a steady pace', zh: '匀速', label: '中速' },
  fast: { en: 'quickly', zh: '快速', label: '快' },
};

export const amplitudeTerms: Record<CameraAmplitude, Term> = {
  subtle: { en: 'subtle amplitude', zh: '幅度轻微', label: '轻微' },
  moderate: { en: 'moderate amplitude', zh: '幅度适中', label: '适中' },
  dramatic: { en: 'dramatic amplitude', zh: '幅度强烈', label: '强烈' },
};

export const transitionTerms: Record<TransitionOut, Term> = {
  cut: { en: 'hard cut', zh: '硬切', label: '硬切' },
  match_cut: { en: 'match cut on the action', zh: '动作匹配切', label: '匹配切' },
  dissolve: { en: 'cross dissolve', zh: '叠化', label: '叠化' },
  whip_pan: { en: 'whip pan transition', zh: '甩镜转场', label: '甩镜' },
  speed_ramp: { en: 'speed ramp', zh: '速度斜坡', label: '变速' },
};

export function isStillCamera(move: CameraMove) {
  return STILL_CAMERAS.has(move);
}

/**
 * 景别词表。Shot.framing 历史上是自由文本，这里不强制成枚举，
 * 只提供中英对照供编译与检测使用。
 */
export const framingLexicon: Array<{ zh: string[]; en: string }> = [
  { zh: ['大远景', '超广'], en: 'extreme wide shot' },
  { zh: ['远景'], en: 'wide shot' },
  { zh: ['全景'], en: 'full shot' },
  { zh: ['中近景'], en: 'medium close-up' },
  { zh: ['中景'], en: 'medium shot' },
  { zh: ['近景'], en: 'close shot' },
  { zh: ['大特写', '微距'], en: 'extreme close-up' },
  { zh: ['特写'], en: 'close-up' },
  { zh: ['过肩'], en: 'over-the-shoulder shot' },
  { zh: ['俯拍'], en: 'high angle shot' },
  { zh: ['仰拍'], en: 'low angle shot' },
];

/** 把中文景别翻成英文；无法匹配时退回通用中景，避免英文版出现中文字符。 */
export function framingToEnglish(framing: string) {
  const hit = framingLexicon.find((entry) => entry.zh.some((word) => framing.includes(word)));
  return hit ? hit.en : 'medium shot';
}

/** 英文景别检测词（评测器判断 Prompt 是否写明景别时使用）。 */
export const FRAMING_EN_PATTERN =
  /extreme wide|wide shot|full shot|medium close|medium shot|close shot|close-up|closeup|over-the-shoulder|high angle|low angle|establishing shot|macro/i;

/**
 * 运动动词词表：Prompt 里一个都不出现，说明这条 Prompt 描述的是一张静态照片。
 * 中英分开维护，双语版本各自校验，不做互相翻译。
 */
export const MOTION_VERBS_EN = [
  'rising', 'drifting', 'turning', 'walking', 'pouring', 'tilting', 'pushing', 'pulling',
  'moving', 'swirling', 'curling', 'flowing', 'falling', 'lifting', 'reaching', 'entering',
  'sliding', 'rotating', 'spinning', 'shifting', 'expanding', 'closing', 'opening', 'stepping',
  'leaning', 'settling', 'spreading', 'gliding', 'swaying', 'bending', 'tracking', 'orbiting',
  'panning', 'tilting up', 'zooming', 'approaching', 'receding', 'unfolding', 'emerging',
];

export const MOTION_VERBS_ZH = [
  '上升', '飘', '转动', '走', '注入', '倾斜', '推进', '拉远', '移动', '旋转', '流动', '落下',
  '抬起', '伸向', '进入', '滑动', '扩散', '合上', '打开', '迈', '倾身', '停稳', '铺开',
  '掠过', '摇动', '弯下', '跟随', '环绕', '摇摄', '靠近', '远离', '展开', '浮现', '拂过',
];

const MOTION_EN_PATTERN = new RegExp(`\\b(${MOTION_VERBS_EN.join('|').replace(/ /g, '\\s')})\\b`, 'i');
const MOTION_ZH_PATTERN = new RegExp(MOTION_VERBS_ZH.join('|'));

export function containsMotionVerb(text: string, lang: 'en' | 'zh') {
  return lang === 'en' ? MOTION_EN_PATTERN.test(text) : MOTION_ZH_PATTERN.test(text);
}

/** 互斥运镜对：同一镜头内同时出现即为冲突。 */
export const CONFLICTING_CAMERA_PAIRS: Array<[CameraMove, CameraMove]> = [
  ['push_in', 'pull_out'],
  ['pan_left', 'pan_right'],
  ['tilt_up', 'tilt_down'],
  ['truck_left', 'truck_right'],
  ['crane_up', 'crane_down'],
];

/**
 * 从自由文本里识别运镜。
 *
 * 模型漏写结构化 `motion.camera` 时，运镜信息通常仍然写在 `camera` 文字描述里。
 * 与其默认成 static（等于凭空制造一个静帧风险），不如先把文字里的运镜捞出来，
 * 捞不到再报缺失。顺序敏感：先匹配长词，避免「推进」被「进」类子串抢走。
 */
const CAMERA_DETECTION: Array<[RegExp, CameraMove]> = [
  [/滑动变焦|dolly\s*zoom/i, 'dolly_zoom'],
  [/环绕|orbit|arc around/i, 'orbit'],
  [/手持|handheld/i, 'handheld'],
  [/跟拍|跟随|tracking|follow/i, 'follow'],
  [/焦点转移|变焦点|rack\s*focus/i, 'rack_focus'],
  [/推进|推近|推镜|push\s*in|dolly in/i, 'push_in'],
  [/拉远|后退|拉镜|pull\s*out|dolly out/i, 'pull_out'],
  [/左摇|向左摇|pan\s*left/i, 'pan_left'],
  [/右摇|向右摇|pan\s*right/i, 'pan_right'],
  [/上摇|仰摇|tilt\s*up/i, 'tilt_up'],
  [/下摇|俯摇|tilt\s*down/i, 'tilt_down'],
  [/左移|向左横移|truck\s*left/i, 'truck_left'],
  [/右移|向右横移|truck\s*right/i, 'truck_right'],
  [/上升|升起|crane\s*up/i, 'crane_up'],
  [/下降|降下|crane\s*down/i, 'crane_down'],
  [/固定|静止|locked|static/i, 'static'],
];

export function detectCameraMove(text: string): CameraMove | null {
  for (const [pattern, move] of CAMERA_DETECTION) {
    if (pattern.test(text)) return move;
  }
  return null;
}

const SPEED_DETECTION: Array<[RegExp, CameraSpeed]> = [
  [/极缓|极慢|very slow/i, 'very_slow'],
  [/缓慢|慢速|轻微|slow/i, 'slow'],
  [/快速|迅速|fast|quick/i, 'fast'],
];

export function detectCameraSpeed(text: string): CameraSpeed | null {
  for (const [pattern, speed] of SPEED_DETECTION) {
    if (pattern.test(text)) return speed;
  }
  return null;
}
