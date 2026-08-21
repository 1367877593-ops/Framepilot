import type { Shot, StoryboardPlan } from './storyboard';

export type PromptTarget = 'jimeng' | 'kling' | 'runway';

export type AdaptedShotPrompt = {
  shotId: string;
  title: string;
  imagePrompt: string;
  videoPrompt: string;
  negativePrompt: string;
  settings: string[];
  note: string;
};

export type PromptAdapterResult = {
  target: PromptTarget;
  label: string;
  principle: string;
  caveat: string;
  shots: AdaptedShotPrompt[];
};

const targetMetadata: Record<PromptTarget, Omit<PromptAdapterResult, 'target' | 'shots'>> = {
  jimeng: {
    label: '即梦 / Seedance',
    principle: '把画面、动作时间线、运镜和一致性约束分层表达，适合直接粘贴到中文创作流程。',
    caveat: '工作流预设，不代表即梦官方 API 参数；具体时长与比例仍以你当前使用的模型界面为准。',
  },
  kling: {
    label: '可灵 Kling',
    principle: '按“主体 + 运动 + 场景 + 镜头 + 光影氛围”组织，突出单一、可完成的核心动作。',
    caveat: '工作流预设，不代表可灵官方 API 参数；如果使用首帧，优先删去与首帧冲突的外观描述。',
  },
  runway: {
    label: 'Runway',
    principle: '图生视频时让图片定义外观，Prompt 只描述运动、相机与时间变化，并使用正向指令。',
    caveat: '工作流预设，不代表 Runway API 参数；Runway 图生视频版本不输出负面 Prompt。',
  },
};

function adaptJimeng(shot: Shot): AdaptedShotPrompt {
  return {
    shotId: shot.id,
    title: shot.title,
    imagePrompt: `【主体与场景】${shot.visual}\n【构图与镜头】${shot.framing}，${shot.camera}\n【光影与质感】延续全片统一视觉风格，画面干净，主体清晰`,
    videoPrompt: `【首帧画面】${shot.visual}\n【动作时间线】主体只完成一个核心动作：${shot.action}\n【镜头运动】${shot.camera}\n【节奏】在 ${shot.duration} 秒内自然完成，结尾稳定停留 0.5 秒\n【连续性】不切景，主体、背景、光线与色彩保持一致`,
    negativePrompt: shot.negativePrompt,
    settings: [`建议时长：${shot.duration} 秒`, `生成方式：${shot.generationMethod}`, `转场衔接：${shot.transition}`],
    note: '适合中文分层 Prompt；复杂镜头仍建议拆成单动作后分别生成。',
  };
}

function adaptKling(shot: Shot): AdaptedShotPrompt {
  return {
    shotId: shot.id,
    title: shot.title,
    imagePrompt: `${shot.visual}，${shot.framing}，统一电影光影与材质，主体结构清晰，构图稳定`,
    videoPrompt: `主体：${shot.visual}。运动：${shot.action}。场景保持不变。镜头：${shot.camera}。光影与氛围延续首帧，${shot.duration} 秒内只完成这一动作，结尾稳定停留。`,
    negativePrompt: shot.negativePrompt,
    settings: [`建议时长：${shot.duration} 秒`, '运动强度：低到中', `转场衔接：${shot.transition}`],
    note: '核心动作放在前半段，避免同一段内同时要求多次运镜和多个动作。',
  };
}

function adaptRunway(shot: Shot): AdaptedShotPrompt {
  return {
    shotId: shot.id,
    title: shot.title,
    imagePrompt: `${shot.visual}. ${shot.framing}. Cohesive cinematic lighting, clean composition, consistent subject design.`,
    videoPrompt: `The camera ${shot.camera}. The subject ${shot.action}. The motion unfolds naturally over ${shot.duration} seconds and settles into a stable final frame. The scene, lighting, and subject identity remain consistent throughout.`,
    negativePrompt: '',
    settings: [`建议时长：${shot.duration} 秒`, '模式：Image to Video', `转场参考：${shot.transition}`],
    note: '图生视频只描述“如何动”；不要重复首帧已有的颜色、服装和构图，也不添加负向命令。',
  };
}

export function adaptPlanPrompts(
  plan: StoryboardPlan,
  target: PromptTarget,
): PromptAdapterResult {
  const adapter = target === 'jimeng' ? adaptJimeng : target === 'kling' ? adaptKling : adaptRunway;
  return {
    target,
    ...targetMetadata[target],
    shots: plan.shots.map(adapter),
  };
}

export function buildAdaptedPromptText(result: PromptAdapterResult) {
  return [
    `# ${result.label} Prompt 制作包`,
    '',
    result.principle,
    result.caveat,
    '',
    ...result.shots.flatMap((shot, index) => [
      `## 镜头 ${index + 1}｜${shot.title}`,
      '',
      '图片 Prompt：',
      shot.imagePrompt,
      '',
      '视频 Prompt：',
      shot.videoPrompt,
      ...(shot.negativePrompt ? ['', '负面 Prompt：', shot.negativePrompt] : []),
      '',
      `设置：${shot.settings.join('；')}`,
      `提示：${shot.note}`,
      '',
    ]),
  ].join('\n');
}
