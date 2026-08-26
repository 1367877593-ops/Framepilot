import { bibleHasContent, buildAnchorBlock, buildContinuityLinks } from './consistency-bible';
import { buildGenerationPlan, summarizeGenerationPlan } from './generation-plan';
import type { GenerationReview } from './generation-review';
import { DEFAULT_PRESET, modelPresets, type ModelPreset } from './model-presets';
import { annotatePlatform, safeAreaHint } from './platform-rules';
import { referenceRoleLabels, type ReferenceAsset } from './reference-library';
import type { DirectorInput, StoryboardPlan } from './storyboard';

export type ExportArtifact = {
  id: 'markdown' | 'csv' | 'json' | 'srt' | 'prompts';
  label: string;
  extension: string;
  mimeType: string;
  content: string;
};

function escapeCsv(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function formatSrtTime(seconds: number) {
  const milliseconds = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const secs = Math.floor((milliseconds % 60_000) / 1000);
  const ms = milliseconds % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function sanitizeFilename(value: string) {
  return value.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'FramePilot';
}

function buildReferenceManifest(references: ReferenceAsset[]) {
  const enabled = references.filter((reference) => reference.enabled);
  if (enabled.length === 0) return [];
  return [
    '## 参考素材与一致性锁',
    '',
    ...enabled.flatMap((reference) => [
      `- ${referenceRoleLabels[reference.role]}｜${reference.label}：${reference.description}`,
      `  - 锁定：${reference.locks.join('、')}`,
    ]),
    '',
  ];
}

/** 一致性锚点必须进制作包：拿着导出文件去生成的人，需要的正是这段逐字文本。 */
function buildAnchorSection(plan: StoryboardPlan) {
  if (!bibleHasContent(plan.consistency)) return [];
  return [
    '## 一致性锚点 · 逐字注入每一条 Prompt',
    '',
    '中文：',
    buildAnchorBlock(plan.consistency, 'zh'),
    '',
    'English:',
    buildAnchorBlock(plan.consistency, 'en'),
    '',
  ];
}

function buildPlatformSection(plan: StoryboardPlan, input: DirectorInput) {
  const annotation = annotatePlatform(plan.shots, input);
  const cover = plan.shots.find((shot) => shot.isCoverFrame);
  return [
    `## ${input.platform} 适配`,
    '',
    `- 开场钩子窗口：${annotation.rule.hookWindowSeconds} 秒`,
    `- 安全区：${safeAreaHint(annotation.rule)}`,
    `- 封面帧：${cover ? `镜头「${cover.title}」` : '未指定'}`,
    ...annotation.rule.notes.map((note) => `- ${note}`),
    '',
  ];
}

export function buildMarkdown(
  plan: StoryboardPlan,
  references: ReferenceAsset[] = [],
  input?: DirectorInput,
  preset: ModelPreset = DEFAULT_PRESET,
) {
  const annotation = input ? annotatePlatform(plan.shots, input) : null;
  const links = new Map(buildContinuityLinks(plan.shots).map((link) => [link.shotId, link]));
  const generation = buildGenerationPlan(plan.shots, preset);

  return [
    `# ${plan.title}`,
    '',
    plan.logline,
    '',
    `创意切口：${plan.creativeAngle}`,
    `开场钩子：${plan.hook}`,
    `生成前评分：${plan.evaluation.totalScore}/100`,
    `目标模型：${modelPresets[preset].label}｜${summarizeGenerationPlan(generation)}`,
    '',
    ...(input ? buildPlatformSection(plan, input) : []),
    ...buildAnchorSection(plan),
    ...buildReferenceManifest(references),
    ...plan.shots.flatMap((shot, index) => {
      const tags = [
        annotation?.hookShotIds.includes(shot.id) ? '钩子镜头' : '',
        shot.isCoverFrame ? '封面帧' : '',
        shot.lockedVariant ? `已锁定变体 ${shot.lockedVariant}` : '',
      ].filter(Boolean);
      const link = links.get(shot.id);
      return [
        `## 镜头 ${index + 1}｜${shot.title}｜${shot.duration}秒${tags.length > 0 ? `｜${tags.join('·')}` : ''}`,
        '',
        `画面：${shot.visual}`,
        `景别：${shot.framing}`,
        `动作：${shot.action}`,
        `运镜：${shot.camera}`,
        `转场：${shot.transition}`,
        `旁白：${shot.voiceover}`,
        `时间演进：${shot.motion.temporalArc.start} → ${shot.motion.temporalArc.end}`,
        ...(link?.previousEnd ? [`承接上一镜：${link.previousEnd}`] : []),
        '',
        '### 图片 Prompt · 静态首帧',
        '',
        `**EN**：${shot.prompts.image.en}`,
        '',
        `**中文**：${shot.prompts.image.zh}`,
        '',
        '### 视频 Prompt · 动态语义',
        '',
        `**EN**：${shot.prompts.video.en}`,
        '',
        `**中文**：${shot.prompts.video.zh}`,
        '',
        '### 负面 Prompt',
        '',
        `**EN**：${shot.prompts.negative.en || '（该模型不使用负面 Prompt）'}`,
        '',
        `**中文**：${shot.prompts.negative.zh}`,
        '',
      ];
    }),
  ].join('\n');
}

export function buildStoryboardCsv(plan: StoryboardPlan, input?: DirectorInput) {
  const annotation = input ? annotatePlatform(plan.shots, input) : null;
  const headers = [
    '镜头', '标题', '时长(秒)', '钩子镜头', '封面帧', '画面', '景别', '动作', '运镜', '转场', '旁白',
    '起点状态', '终点状态',
    '图片Prompt_EN', '图片Prompt_ZH', '视频Prompt_EN', '视频Prompt_ZH', '负面Prompt_EN', '负面Prompt_ZH',
    '生成方式', '风险',
  ];
  const rows = plan.shots.map((shot, index) => [
    index + 1,
    shot.title,
    shot.duration,
    annotation?.hookShotIds.includes(shot.id) ? '是' : '',
    shot.isCoverFrame ? '是' : '',
    shot.visual,
    shot.framing,
    shot.action,
    shot.camera,
    shot.transition,
    shot.voiceover,
    shot.motion.temporalArc.start,
    shot.motion.temporalArc.end,
    shot.prompts.image.en,
    shot.prompts.image.zh,
    shot.prompts.video.en,
    shot.prompts.video.zh,
    shot.prompts.negative.en,
    shot.prompts.negative.zh,
    shot.generationMethod,
    shot.riskLevel,
  ]);
  return `\uFEFF${[headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n')}`;
}

export function buildVoiceoverSrt(plan: StoryboardPlan) {
  let cursor = 0;
  let sequence = 1;
  const blocks: string[] = [];
  for (const shot of plan.shots) {
    const start = cursor;
    const end = cursor + shot.duration;
    cursor = end;
    if (!shot.voiceover.trim()) continue;
    blocks.push(`${sequence}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${shot.voiceover.trim()}`);
    sequence += 1;
  }
  return blocks.join('\n\n');
}

/**
 * 逐条粘贴用的纯文本包。
 * 按语言分成两段而不是中英交替：真正在用的时候，一个人只会用其中一种，
 * 交替排列意味着每复制一条都要跳过一条。
 */
export function buildPromptText(plan: StoryboardPlan) {
  const section = (lang: 'en' | 'zh') => [
    `########## ${lang === 'en' ? 'ENGLISH PROMPTS' : '中文 PROMPT'} ##########`,
    '',
    ...plan.shots.flatMap((shot, index) => [
      `===== 镜头 ${index + 1}｜${shot.title}｜${shot.duration}s =====`,
      `[image]\n${shot.prompts.image[lang]}`,
      '',
      `[video]\n${shot.prompts.video[lang]}`,
      ...(shot.prompts.negative[lang] ? ['', `[negative]\n${shot.prompts.negative[lang]}`] : []),
      '',
    ]),
  ];
  return [...section('en'), '', ...section('zh')].join('\n');
}

export function buildExportArtifacts({
  input,
  plan,
  reviews,
  references = [],
  preset = DEFAULT_PRESET,
}: {
  input: DirectorInput;
  plan: StoryboardPlan;
  reviews: GenerationReview[];
  references?: ReferenceAsset[];
  preset?: ModelPreset;
}): ExportArtifact[] {
  return [
    { id: 'markdown', label: 'Markdown 制作单', extension: 'md', mimeType: 'text/markdown;charset=utf-8', content: buildMarkdown(plan, references, input, preset) },
    { id: 'csv', label: 'CSV 分镜表', extension: 'csv', mimeType: 'text/csv;charset=utf-8', content: buildStoryboardCsv(plan, input) },
    { id: 'json', label: 'JSON 项目数据', extension: 'json', mimeType: 'application/json;charset=utf-8', content: JSON.stringify({ exportedAt: new Date().toISOString(), targetModel: preset, input, plan, generationPlan: buildGenerationPlan(plan.shots, preset), platform: annotatePlatform(plan.shots, input), referenceAssets: references, generationReviews: reviews }, null, 2) },
    { id: 'srt', label: 'SRT 旁白字幕', extension: 'srt', mimeType: 'application/x-subrip;charset=utf-8', content: buildVoiceoverSrt(plan) },
    { id: 'prompts', label: 'TXT Prompt 包', extension: 'txt', mimeType: 'text/plain;charset=utf-8', content: buildPromptText(plan) },
  ];
}
