import type { GenerationReview } from './generation-review';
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

export function buildMarkdown(plan: StoryboardPlan, references: ReferenceAsset[] = []) {
  return [
    `# ${plan.title}`,
    '',
    plan.logline,
    '',
    `创意切口：${plan.creativeAngle}`,
    `开场钩子：${plan.hook}`,
    `生成前评分：${plan.evaluation.totalScore}/100`,
    '',
    ...buildReferenceManifest(references),
    ...plan.shots.flatMap((shot, index) => [
      `## 镜头 ${index + 1}｜${shot.title}｜${shot.duration}秒`,
      '',
      `画面：${shot.visual}`,
      `景别：${shot.framing}`,
      `动作：${shot.action}`,
      `运镜：${shot.camera}`,
      `转场：${shot.transition}`,
      `旁白：${shot.voiceover}`,
      '',
      `图片 Prompt：${shot.imagePrompt}`,
      '',
      `视频 Prompt：${shot.videoPrompt}`,
      '',
      `负面 Prompt：${shot.negativePrompt}`,
      '',
    ]),
  ].join('\n');
}

export function buildStoryboardCsv(plan: StoryboardPlan) {
  const headers = ['镜头', '标题', '时长(秒)', '画面', '景别', '动作', '运镜', '转场', '旁白', '图片Prompt', '视频Prompt', '负面Prompt', '生成方式', '风险'];
  const rows = plan.shots.map((shot, index) => [
    index + 1,
    shot.title,
    shot.duration,
    shot.visual,
    shot.framing,
    shot.action,
    shot.camera,
    shot.transition,
    shot.voiceover,
    shot.imagePrompt,
    shot.videoPrompt,
    shot.negativePrompt,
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

export function buildPromptText(plan: StoryboardPlan) {
  return plan.shots.flatMap((shot, index) => [
    `===== 镜头 ${index + 1}｜${shot.title} =====`,
    `图片 Prompt\n${shot.imagePrompt}`,
    `视频 Prompt\n${shot.videoPrompt}`,
    `负面 Prompt\n${shot.negativePrompt}`,
    '',
  ]).join('\n');
}

export function buildExportArtifacts({
  input,
  plan,
  reviews,
  references = [],
}: {
  input: DirectorInput;
  plan: StoryboardPlan;
  reviews: GenerationReview[];
  references?: ReferenceAsset[];
}): ExportArtifact[] {
  return [
    { id: 'markdown', label: 'Markdown 制作单', extension: 'md', mimeType: 'text/markdown;charset=utf-8', content: buildMarkdown(plan, references) },
    { id: 'csv', label: 'CSV 分镜表', extension: 'csv', mimeType: 'text/csv;charset=utf-8', content: buildStoryboardCsv(plan) },
    { id: 'json', label: 'JSON 项目数据', extension: 'json', mimeType: 'application/json;charset=utf-8', content: JSON.stringify({ exportedAt: new Date().toISOString(), input, plan, referenceAssets: references, generationReviews: reviews }, null, 2) },
    { id: 'srt', label: 'SRT 旁白字幕', extension: 'srt', mimeType: 'application/x-subrip;charset=utf-8', content: buildVoiceoverSrt(plan) },
    { id: 'prompts', label: 'TXT Prompt 包', extension: 'txt', mimeType: 'text/plain;charset=utf-8', content: buildPromptText(plan) },
  ];
}
