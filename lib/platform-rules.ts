import type { Issue } from './issues';
import type { DirectorInput, Shot } from './storyboard';

/**
 * 平台差异落到画面层。
 *
 * 小红书 / 抖音 / TikTok 的区别不只是配文风格：开场钩子的时间窗、
 * 封面帧从哪一镜取、字幕安全区避开多少像素，这些都直接决定分镜怎么排。
 * 只在文案层区分平台，等于没有区分。
 */

export type PlatformRule = {
  /** 开场必须出现核心画面的时间窗（秒） */
  hookWindowSeconds: number;
  aspect: string;
  /** 竖屏安全区：文字与关键主体要避开的上下边距（px，按 1080×1920 计） */
  safeArea: { top: number; bottom: number };
  /** 该平台在同等时长下建议的镜头数增量 */
  shotCountBias: number;
  coverFrameAdvice: string;
  notes: string[];
};

export const platformRules: Record<DirectorInput['platform'], PlatformRule> = {
  小红书: {
    shotCountBias: 0,
    hookWindowSeconds: 1.5,
    aspect: '9:16（3:4 亦可）',
    safeArea: { top: 180, bottom: 120 },
    coverFrameAdvice: '封面帧优先取信息量最完整的一镜，通常不是第一镜——首屏靠封面拉停留，正片靠开场拉完播。',
    notes: [
      '开场 1.5 秒内必须出现核心画面，否则用户在看清之前就划走了。',
      '文字安全区避开底部 120px：那块被作者信息与互动栏盖住。',
    ],
  },
  抖音: {
    shotCountBias: 1,
    hookWindowSeconds: 3,
    aspect: '9:16',
    safeArea: { top: 200, bottom: 260 },
    coverFrameAdvice: '封面帧取反差最强的一镜；抖音的封面主要影响个人主页，完播率仍由前 3 秒决定。',
    notes: [
      '开场 3 秒必须是高信息量或高反差画面。',
      '节奏更快：同等时长建议比其他平台多切一个镜头。',
      '底部安全区更宽（约 260px）：文案、话题与音乐条都在那里。',
    ],
  },
  TikTok: {
    shotCountBias: 1,
    hookWindowSeconds: 2,
    aspect: '9:16',
    safeArea: { top: 180, bottom: 240 },
    coverFrameAdvice: '封面帧取画面语义最不依赖文字解释的一镜。',
    notes: [
      '节奏最快，开场 2 秒内建立视觉悬念。',
      '英文语境优先：旁白与画面内文字都按英文观众理解成本考虑。',
      '避免国内特有的文化符号在没有解释的情况下出现。',
    ],
  },
};

/** 国内特有、海外观众看不懂的符号。命中不代表错，但需要用户确认。 */
const LOCAL_CULTURE_MARKERS = /新中式|国潮|老字号|春节|中秋|端午|微信|支付宝|小红书|双十一|618|锦鲤|内卷|种草/;

export type PlatformAnnotation = {
  /** 落在开场钩子窗口内的镜头 */
  hookShotIds: string[];
  /** 被标记为封面帧的镜头；为空表示还没选 */
  coverFrameId: string | null;
  /** 系统推荐的封面帧候选（信息量最完整的一镜） */
  coverCandidateId: string | null;
  rule: PlatformRule;
  issues: Issue[];
};

/**
 * 推荐封面帧。
 * 取「可执行性最高且不是纯环境空镜」的一镜——封面要能一眼看懂拍的是什么，
 * 所以有主体动作的镜头优先于只有光影变化的镜头。
 */
function pickCoverCandidate(shots: Shot[]) {
  const scored = shots
    .map((shot) => ({
      shot,
      score:
        shot.score
        + (shot.motion.subjectAction.trim() ? 8 : 0)
        + (shot.riskLevel === '低' ? 6 : 0)
        - (/特写|大特写/.test(shot.framing) ? 4 : 0),
    }))
    .sort((left, right) => right.score - left.score);
  return scored[0]?.shot.id ?? null;
}

export function annotatePlatform(shots: Shot[], input: DirectorInput): PlatformAnnotation {
  const rule = platformRules[input.platform];
  const issues: Issue[] = [];

  // 钩子窗口：从第一镜开始累加，落在窗口内的镜头都算钩子镜头。
  const hookShotIds: string[] = [];
  let elapsed = 0;
  for (const shot of shots) {
    if (elapsed >= rule.hookWindowSeconds) break;
    hookShotIds.push(shot.id);
    elapsed += shot.duration;
  }

  const first = shots[0];
  if (first && first.duration > rule.hookWindowSeconds) {
    issues.push({
      level: 'warning',
      code: 'platform:slow-hook',
      shotId: first.id,
      field: 'duration',
      message: `${input.platform}要求开场 ${rule.hookWindowSeconds} 秒内出现核心画面，而第一镜有 ${first.duration} 秒`,
      autoFix: {
        label: '把第一镜拆成两个',
        action: 'split-shot',
        payload: { shotId: first.id },
      },
    });
  }

  if (first && !first.motion.subjectAction.trim() && input.platform === '抖音') {
    issues.push({
      level: 'warning',
      code: 'platform:weak-opening',
      shotId: first.id,
      field: 'motion.subjectAction',
      message: '抖音开场 3 秒需要高信息量或高反差，而第一镜没有主体动作',
      autoFix: { label: '补一层环境动态', action: 'add-ambient-motion', payload: { shotId: first.id } },
    });
  }

  const coverFrameId = shots.find((shot) => shot.isCoverFrame)?.id ?? null;
  const coverCandidateId = pickCoverCandidate(shots);
  if (!coverFrameId && coverCandidateId) {
    issues.push({
      level: 'info',
      code: 'platform:no-cover-frame',
      shotId: coverCandidateId,
      field: 'isCoverFrame',
      message: `还没有指定封面帧。${rule.coverFrameAdvice}`,
      autoFix: {
        label: '用这一镜作封面',
        action: 'set-cover-frame',
        payload: { shotId: coverCandidateId },
      },
    });
  }

  if (input.platform === 'TikTok') {
    for (const shot of shots) {
      const hit = `${shot.visual}${shot.voiceover}`.match(LOCAL_CULTURE_MARKERS);
      if (!hit) continue;
      issues.push({
        level: 'info',
        code: 'platform:local-culture',
        shotId: shot.id,
        field: 'voiceover',
        message: `「${hit[0]}」是国内语境里的符号，TikTok 观众可能需要额外解释`,
      });
    }
  }

  return { hookShotIds, coverFrameId, coverCandidateId, rule, issues };
}

/** 安全区提示文案，画在时间轴与镜头卡片上。 */
export function safeAreaHint(rule: PlatformRule) {
  return `竖屏 ${rule.aspect}；文字与关键主体避开顶部 ${rule.safeArea.top}px、底部 ${rule.safeArea.bottom}px（按 1080×1920 计）`;
}
