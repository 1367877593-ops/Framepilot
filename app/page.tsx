'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiKeySetup, type AiStatus } from './components/api-key-setup';
import { GenerationReviewPanel } from './components/generation-review-panel';
import { PromptAdapterPanel } from './components/prompt-adapter-panel';
import { AgentRunPanel } from './components/agent-run-panel';
import { CompileReportPanel } from './components/compile-report-panel';
import { ShotTimingBar } from './components/shot-timing-bar';
import {
  MAX_SHOT_COUNT,
  MIN_SHOT_COUNT,
  createShotId,
  durationGap,
  rebalanceDurations,
  splitActionInTwo,
  splitDurationInTwo,
} from '../lib/shot-timing';
import type { AgentRun } from '../lib/agent-run';
import { briefTemplates, defaultBriefTemplate } from '../lib/brief-templates';
import { ProjectSwitcher } from './components/project-switcher';
import {
  autoNameProjects,
  createProjectMeta,
  ensureProjectIndex,
  removeProject,
  touchProject,
  workspaceStorageKey,
  writeProjectIndex,
  type ProjectMeta,
} from '../lib/projects';
import {
  buildCompileReport,
  compileDirectorPlan,
  type CompileReport,
} from '../lib/compile-director-plan';
import { applyDynamicEvaluation } from '../lib/evaluate-storyboard';
import { deleteLocalAssets } from '../lib/local-asset-store';
import { buildExportArtifacts, sanitizeFilename, type ExportArtifact } from '../lib/export-package';
import type { GenerationReview } from '../lib/generation-review';
import {
  toReferenceContexts,
  type ReferenceAsset,
} from '../lib/reference-library';
import type { DirectorInput, Shot, StoryboardPlan } from '../lib/storyboard';
import { MAX_WORKSPACE_VERSIONS, WorkspacePayloadSchema, type PlanVersion, type WorkspacePayload } from '../lib/workspace';
import { BilingualPromptPanel } from './components/bilingual-prompt-panel';
import { StyleDirectionPicker, type StyleChoice } from './components/style-direction-picker';
import { buildShotVariants, lockVariant, type ShotVariant } from '../lib/shot-variants';
import { GenerationPlanPanel } from './components/generation-plan-panel';
import { ConsistencyBiblePanel } from './components/consistency-bible-panel';
import { FailureDiagnosisPanel } from './components/failure-diagnosis-panel';
import { renderPlanPrompts } from '../lib/compile-director-plan';
import { DEFAULT_PRESET, type ModelPreset } from '../lib/model-presets';
import { detectPlanRisks } from '../lib/risk-rules';
import { applyShotFix, type ShotFixAction } from '../lib/shot-fixes';
import { annotatePlatform, safeAreaHint } from '../lib/platform-rules';
import type { ConsistencyBible } from '../lib/consistency-bible';
import type { ShotLook } from '../lib/storyboard';
import { validateShotPrompts } from '../lib/motion-validator';
import { compileShotPrompts } from '../lib/prompt-compiler';
import type { Issue } from '../lib/issues';

const ReferenceLibraryPanel = dynamic(() =>
  import('./components/reference-library-panel').then((module) => module.ReferenceLibraryPanel),
);

type ViewTab = 'overview' | 'references' | 'shots' | 'evaluation' | 'history' | 'results' | 'adapters';
type EditableShotField =
  | 'duration'
  | 'visual'
  | 'camera'
  | 'action'
  | 'transition'
  | 'voiceover'
  | 'imagePrompt'
  | 'videoPrompt'
  | 'negativePrompt';
type EvaluationChange = {
  before: number;
  after: number;
  editedShots: number;
};
type DirectorResponse = {
  plan?: StoryboardPlan;
  mode?: 'offline' | 'ai';
  note?: string;
  error?: string;
  agentRun?: AgentRun;
  compileReport?: CompileReport;
};
type WorkspaceResponse = {
  payload?: WorkspacePayload;
  error?: string;
};
const currentOfflineNote = '当前使用可复现的离线导演引擎。本地接入 DeepSeek API Key 后会自动切换为 V4-Pro 生成。';

const initialInput: DirectorInput = defaultBriefTemplate.input;

const tabs: { id: ViewTab; label: string; step: string }[] = [
  { id: 'overview', label: '创意概要', step: '01' },
  { id: 'references', label: '参考素材', step: '02' },
  { id: 'shots', label: '分镜与 Prompt', step: '03' },
  { id: 'evaluation', label: '生成前评测', step: '04' },
  { id: 'history', label: '版本记录', step: '05' },
  { id: 'results', label: '生成复盘', step: '06' },
  { id: 'adapters', label: '平台适配', step: '07' },
];

const editableShotFields: EditableShotField[] = [
  'duration',
  'visual',
  'camera',
  'action',
  'transition',
  'voiceover',
  'imagePrompt',
  'videoPrompt',
  'negativePrompt',
];

/** 时间轴点击色块后要滚到对应镜头卡片，两边共用同一个 DOM id 约定。 */
const shotCardDomId = (shotId: string) => `shot-card-${shotId}`;

function createPlanVersion(
  plan: StoryboardPlan,
  number: number,
  trigger: PlanVersion['trigger'],
  editedShots = 0,
): PlanVersion {
  return {
    id: `version-${Date.now()}-${number}`,
    number,
    createdAt: new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date()),
    trigger,
    editedShots,
    plan: structuredClone(plan),
  };
}

function changedShotCount(before: StoryboardPlan, after: StoryboardPlan) {
  const beforeShots = new Map(before.shots.map((shot) => [shot.id, shot]));
  return after.shots.filter((shot) => {
    const previous = beforeShots.get(shot.id);
    if (!previous) return true;
    return editableShotFields.some((field) => previous[field] !== shot[field]);
  }).length;
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.08em] text-black/45">{children}</span>;
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  options: (string | number)[];
}) {
  return (
    <label>
      <FieldLabel>{label}</FieldLabel>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none transition focus:border-[#1f4f45]/50 focus:ring-4 focus:ring-[#1f4f45]/8"
      >
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
    </label>
  );
}

function ScoreRing({ score }: { score: number }) {
  return (
    <div
      className="relative grid h-28 w-28 shrink-0 place-items-center rounded-full"
      style={{ background: `conic-gradient(#c4663d ${score * 3.6}deg, #e7e4dc 0deg)` }}
      aria-label={`生成前评分 ${score} 分`}
    >
      <div className="grid h-[88px] w-[88px] place-items-center rounded-full bg-[#faf9f6] text-center">
        <div><strong className="text-3xl font-semibold tracking-[-0.05em]">{score}</strong><span className="text-xs text-black/35"> / 100</span><p className="mt-0.5 text-[10px] text-black/45">可执行性</p></div>
      </div>
    </div>
  );
}

function LoadingCanvas() {
  const stages = ['理解创作 Brief', '拆解镜头节奏', '编译双层 Prompt', '执行硬规则检查'];
  return (
    <div className="grid min-h-[620px] place-items-center bg-[#22211f] px-8 text-white">
      <div className="w-full max-w-lg">
        <div className="mb-8 flex items-center gap-4">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#c4663d] text-sm font-bold">AI</span>
          <div><p className="text-xs uppercase tracking-[0.14em] text-[#dda07c]">Director agent</p><h2 className="mt-1 text-2xl font-semibold">正在搭建你的导演方案</h2></div>
        </div>
        <div className="space-y-3">
          {stages.map((stage, index) => (
            <div key={stage} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <span className={`grid h-8 w-8 place-items-center rounded-full text-xs ${index === 0 ? 'bg-[#edf3ef] text-[#1f4f45]' : 'bg-white/8 text-white/45'}`}>{String(index + 1).padStart(2, '0')}</span>
              <span className={index === 0 ? 'text-sm' : 'text-sm text-white/45'}>{stage}</span>
              {index === 0 && <span className="ml-auto h-2 w-2 animate-pulse rounded-full bg-[#dda07c]" />}
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-xs text-white/35">本阶段不消耗任何视频生成额度</p>
      </div>
    </div>
  );
}

function EmptyCanvas() {
  return (
    <div className="grid min-h-[620px] place-items-center bg-[#22211f] px-8 text-center text-white">
      <div className="max-w-md">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-white/12 bg-white/5 text-xl">01</div>
        <h2 className="mt-6 text-2xl font-semibold tracking-[-0.04em]">从一份真实 Brief 开始</h2>
        <p className="mt-3 text-sm leading-6 text-white/45">Agent 将创意策划、分镜拆解、Prompt 编译与生成前质量检查串成一个完整闭环。</p>
        <div className="mt-8 grid grid-cols-3 gap-2 text-[11px] text-white/50">
          {['需求遵循', '镜头可执行', '风险可解释'].map((item) => <span key={item} className="rounded-xl border border-white/10 px-2 py-3">{item}</span>)}
        </div>
      </div>
    </div>
  );
}

function Overview({ plan, run, onNext }: { plan: StoryboardPlan; run: AgentRun | null; onNext: () => void }) {
  return (
    <div className="space-y-6 p-5 md:p-8">
      <section className="grid gap-6 rounded-[22px] bg-[#f2eee5] p-5 md:grid-cols-[1fr_auto] md:p-7">
        <div>
          <div className="flex flex-wrap gap-2 text-[11px] font-medium">
            <span className="rounded-full bg-white/80 px-3 py-1.5 text-[#1f4f45]">创意已收敛</span>
            <span className="rounded-full bg-white/80 px-3 py-1.5 text-black/45">{plan.shots.length} 个镜头</span>
            <span className="rounded-full bg-white/80 px-3 py-1.5 text-black/45">总时长 {plan.shots.reduce((sum, shot) => sum + shot.duration, 0)} 秒</span>
          </div>
          <h2 className="mt-5 text-3xl font-semibold tracking-[-0.055em] md:text-4xl">{plan.title}</h2>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-black/55">{plan.logline}</p>
        </div>
        <ScoreRing score={plan.evaluation.totalScore} />
      </section>

      {run && <AgentRunPanel run={run} />}

      <div className="grid gap-4 md:grid-cols-3">
        {[
          ['创意切口', plan.creativeAngle],
          ['开场钩子', plan.hook],
          ['节奏结构', plan.structure],
        ].map(([title, body], index) => (
          <article key={title} className="rounded-[20px] border border-black/8 bg-white p-5">
            <span className="text-xs font-semibold text-[#c4663d]">0{index + 1}</span>
            <h3 className="mt-4 text-sm font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-black/50">{body}</p>
          </article>
        ))}
      </div>

      <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#1f4f45]">Style bible</p><h3 className="mt-1 text-lg font-semibold">全局视觉一致性锁</h3></div><span className="rounded-full bg-[#edf3ef] px-3 py-1.5 text-[11px] text-[#1f4f45]">自动继承到全部镜头</span></div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {[['色彩', plan.styleBible.palette], ['光线', plan.styleBible.lighting], ['质感', plan.styleBible.texture]].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-[#faf9f6] p-4"><p className="text-[11px] font-semibold text-black/35">{label}</p><p className="mt-2 text-sm leading-6 text-black/60">{value}</p></div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">{plan.styleBible.consistencyLocks.map((lock) => <span key={lock} className="rounded-full border border-black/8 px-3 py-1.5 text-xs text-black/50">锁定 · {lock}</span>)}</div>
      </section>

      <div className="flex justify-end"><button onClick={onNext} className="rounded-xl bg-[#1f4f45] px-5 py-3 text-sm font-semibold text-white">查看完整分镜 →</button></div>
    </div>
  );
}

function ShotCard({
  shot,
  index,
  selected,
  onSelect,
  onChange,
  onCopy,
  onSplit,
  onDuplicate,
  onRemove,
  canSplit,
  canAdd,
  canRemove,
  evaluationStale,
  issues,
  variants,
  onPromptChange,
  onMotionChange,
  onLockVariant,
  onFixIssue,
  onLookChange,
  platformTag,
}: {
  shot: Shot;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onChange: (field: EditableShotField, value: string | number) => void;
  onCopy: (value: string, label: string) => void;
  issues: Issue[];
  variants: [ShotVariant, ShotVariant];
  onPromptChange: (slot: 'image' | 'video' | 'negative', lang: 'en' | 'zh', value: string) => void;
  onMotionChange: (patch: Partial<Shot['motion']>) => void;
  onLockVariant: (variant: ShotVariant) => void;
  onFixIssue: (issue: Issue) => void;
  onLookChange: (look: ShotLook | null) => void;
  platformTag: { hook: boolean; cover: boolean };
  onSplit: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
  canSplit: boolean;
  canAdd: boolean;
  canRemove: boolean;
  evaluationStale: boolean;
}) {
  return (
    <article id={shotCardDomId(shot.id)} className={`overflow-hidden rounded-[22px] border bg-white transition ${selected ? 'border-[#1f4f45]/50 shadow-[0_14px_34px_rgba(31,79,69,.1)]' : 'border-black/8'}`}>
      <button onClick={onSelect} className="grid w-full text-left md:grid-cols-[128px_minmax(0,1fr)_auto]">
        <div className={`grid min-h-28 place-items-center p-4 text-center ${index % 2 === 0 ? 'bg-[#e9e3d8]' : 'bg-[#dfe8e3]'}`}>
          <div><span className="text-3xl font-semibold tracking-[-0.07em] text-[#1f4f45]/75">{String(index + 1).padStart(2, '0')}</span><p className="mt-1 text-[10px] uppercase tracking-[0.12em] text-black/35">{shot.framing}</p></div>
        </div>
        <div className="p-4 md:p-5">
          <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{shot.title}</h3><span className="rounded-full bg-[#f2eee5] px-2.5 py-1 text-[10px] text-black/45">{shot.duration} 秒</span>{platformTag.hook && <span className="rounded-full bg-[#e6efe9] px-2.5 py-1 text-[10px] font-semibold text-[#1f4f45]">钩子镜头</span>}{platformTag.cover && <span className="rounded-full bg-[#1f4f45] px-2.5 py-1 text-[10px] font-semibold text-white">封面帧</span>}{evaluationStale ? <span className="rounded-full bg-[#fff0e7] px-2.5 py-1 text-[10px] text-[#a44d28]">待重新评测</span> : <span className={`rounded-full px-2.5 py-1 text-[10px] ${shot.riskLevel === '高' ? 'bg-[#f8dddd] text-[#8c2929]' : shot.riskLevel === '中' ? 'bg-[#fff0e7] text-[#a44d28]' : 'bg-[#edf3ef] text-[#1f4f45]'}`}>{shot.riskLevel}风险</span>}</div>
          <p className="mt-2 text-sm leading-6 text-black/55">{shot.visual}</p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-black/38"><span>{shot.camera}</span><span>{shot.generationMethod}</span><span>{evaluationStale ? '可执行性待更新' : `可执行性 ${shot.score}`}</span></div>
        </div>
        <div className="grid place-items-center px-5 text-black/30">{selected ? '−' : '+'}</div>
      </button>

      {selected && (
        <div className="border-t border-black/7 bg-[#faf9f6] p-4 md:p-5">
          <div className="grid gap-4 md:grid-cols-2">
            <label><FieldLabel>画面描述 · 可编辑</FieldLabel><textarea value={shot.visual} onChange={(event) => onChange('visual', event.target.value)} className="min-h-24 w-full resize-y rounded-xl border border-black/10 bg-white p-3 text-sm leading-6 outline-none focus:border-[#1f4f45]/50" /></label>
            <label><FieldLabel>主体动作 · 可编辑</FieldLabel><textarea value={shot.action} onChange={(event) => onChange('action', event.target.value)} className="min-h-24 w-full resize-y rounded-xl border border-black/10 bg-white p-3 text-sm leading-6 outline-none focus:border-[#1f4f45]/50" /></label>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)]">
            <label><FieldLabel>时长 · 秒</FieldLabel><input type="number" min="1" max="8" step="0.5" value={shot.duration} onChange={(event) => onChange('duration', Number(event.target.value))} className="w-full rounded-xl border border-black/10 bg-white px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
            <label><FieldLabel>运镜 · 可编辑</FieldLabel><input value={shot.camera} onChange={(event) => onChange('camera', event.target.value)} className="w-full rounded-xl border border-black/10 bg-white px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
            <label><FieldLabel>转场 · 可编辑</FieldLabel><input value={shot.transition} onChange={(event) => onChange('transition', event.target.value)} className="w-full rounded-xl border border-black/10 bg-white px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
          </div>
          <label className="mt-4 block"><FieldLabel>旁白 · 可编辑</FieldLabel><textarea value={shot.voiceover} onChange={(event) => onChange('voiceover', event.target.value)} className="min-h-20 w-full resize-y rounded-xl border border-black/10 bg-white p-3 text-sm leading-6 outline-none focus:border-[#1f4f45]/50" /></label>
          <div className="mt-4">
            <BilingualPromptPanel
              shot={shot}
              issues={issues}
              variants={variants}
              onCopy={onCopy}
              onPromptChange={onPromptChange}
              onMotionChange={onMotionChange}
              onLockVariant={onLockVariant}
              onFixIssue={onFixIssue}
              onLookChange={onLookChange}
            />
          </div>
          {evaluationStale ? <div className="mt-3 rounded-xl bg-[#fff0e7] px-4 py-3 text-xs leading-5 text-[#8f4528]">当前内容已修改。重新评测后，这里的镜头分数与风险建议会按最新内容刷新。</div> : shot.issues.length > 0 && <div className="mt-3 rounded-xl bg-[#fff0e7] px-4 py-3 text-xs leading-5 text-[#8f4528]">生成风险：{shot.issues.join('；')}</div>}

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-black/7 pt-4">
            <span className="mr-1 text-[11px] text-black/35">镜头操作</span>
            <button
              onClick={onSplit}
              disabled={!canSplit || !canAdd}
              title={!canAdd ? `最多 ${MAX_SHOT_COUNT} 个镜头` : !canSplit ? '镜头短于 2 秒，拆开后不足 1 秒' : '把动作链和时长对半拆成两个镜头，总时长不变'}
              className="rounded-xl border border-black/10 bg-white px-3 py-2 text-[11px] font-semibold text-[#1f4f45] transition hover:border-[#1f4f45]/30 disabled:cursor-not-allowed disabled:opacity-35"
            >
              拆分为两个镜头
            </button>
            <button
              onClick={onDuplicate}
              disabled={!canAdd}
              title={!canAdd ? `最多 ${MAX_SHOT_COUNT} 个镜头` : '复制这个镜头，时长交给自动补齐重新分配'}
              className="rounded-xl border border-black/10 bg-white px-3 py-2 text-[11px] font-semibold text-black/55 transition hover:border-black/20 disabled:cursor-not-allowed disabled:opacity-35"
            >
              复制镜头
            </button>
            <button
              onClick={onRemove}
              disabled={!canRemove}
              title={!canRemove ? `至少保留 ${MIN_SHOT_COUNT} 个镜头` : '删除这个镜头，剩余时长可用自动补齐修复'}
              className="rounded-xl border border-[#c4663d]/20 bg-white px-3 py-2 text-[11px] font-semibold text-[#a44d28] transition hover:border-[#c4663d]/45 disabled:cursor-not-allowed disabled:opacity-35"
            >
              删除镜头
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function Evaluation({
  plan,
  evaluationStale,
  onReevaluate,
  onRepair,
  onRebalance,
  targetDuration,
  lastChange,
  compileReport,
  onOpenResults,
}: {
  plan: StoryboardPlan;
  evaluationStale: boolean;
  onReevaluate: () => void;
  onRepair: () => void;
  onRebalance: () => void;
  targetDuration: number;
  lastChange: EvaluationChange | null;
  compileReport: CompileReport | null;
  onOpenResults: () => void;
}) {
  const failedChecks = plan.evaluation.hardChecks.filter((check) => !check.passed).length;
  const reviewTitle =
    plan.evaluation.totalScore >= 90 && failedChecks === 0
      ? '方案已通过生成前评测'
      : plan.evaluation.totalScore >= 75 && failedChecks <= 1
        ? '方案基本可执行，仍有风险待处理'
        : '建议修改方案后再进入生成';

  return (
    <div className="space-y-6 p-5 md:p-8">
      {evaluationStale && <section role="status" className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-[#c4663d]/20 bg-[#fff0e7] px-5 py-4"><div><p className="text-sm font-semibold text-[#8f4528]">方案内容已修改，当前分数是上一次评测结果</p><p className="mt-1 text-xs leading-5 text-[#8f4528]/70">重新运行规则引擎后，分数、硬规则和风险建议才会反映最新内容。</p></div><button onClick={onReevaluate} className="rounded-xl bg-[#c4663d] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#a95131]">重新评测</button></section>}
      {!evaluationStale && lastChange && <section role="status" className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-[#1f4f45]/15 bg-[#edf3ef] px-5 py-4"><div><p className="text-sm font-semibold text-[#1f4f45]">本轮重新评测完成</p><p className="mt-1 text-xs text-[#1f4f45]/65">已检查 {lastChange.editedShots} 个修改过的镜头，所有结果均基于最新内容。</p></div><div className="flex items-baseline gap-2 text-[#1f4f45]"><span className="text-sm text-[#1f4f45]/45">{lastChange.before}</span><span aria-hidden="true">→</span><strong className="text-2xl">{lastChange.after}</strong><span className="rounded-full bg-white/70 px-2 py-1 text-[10px] font-semibold">{lastChange.after === lastChange.before ? '持平' : `${lastChange.after > lastChange.before ? '+' : ''}${lastChange.after - lastChange.before}`}</span></div></section>}
      <section className="grid gap-6 rounded-[22px] bg-[#22211f] p-6 text-white md:grid-cols-[auto_1fr] md:items-center md:p-8">
        <ScoreRing score={plan.evaluation.totalScore} />
        <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#dda07c]">Dynamic rule review</p><h2 className="mt-2 text-2xl font-semibold">{reviewTitle}</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-white/50">{plan.evaluation.verdict}</p><p className="mt-3 text-[11px] text-white/35">分数由当前 {plan.shots.length} 个镜头与 {plan.evaluation.hardChecks.length} 项硬规则确定性计算，不采用模型自评分。</p></div>
      </section>

      <section className="grid gap-6 rounded-[22px] border border-black/8 bg-white p-5 md:grid-cols-2 md:p-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#1f4f45]">评分维度</p><div className="mt-5 space-y-4">{plan.evaluation.dimensions.map((dimension) => <div key={dimension.name}><div className="flex justify-between text-xs"><span className="text-black/55">{dimension.name}</span><span className="font-semibold">{dimension.score} / {dimension.max}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-[#ece9e2]"><div className="h-full rounded-full bg-[#1f4f45]" style={{ width: `${(dimension.score / dimension.max) * 100}%` }} /></div></div>)}</div></div>
        <div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#1f4f45]">硬规则检查</p><div className="mt-5 space-y-3">{plan.evaluation.hardChecks.map((check) => <div key={check.label} className="flex gap-3 rounded-xl bg-[#faf9f6] p-3"><span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] ${check.passed ? 'bg-[#dfece5] text-[#1f4f45]' : 'bg-[#fff0e7] text-[#a44d28]'}`}>{check.passed ? '✓' : '!'}</span><div><p className="text-xs font-semibold">{check.label}</p><p className="mt-1 text-[11px] leading-5 text-black/45">{check.detail}</p></div></div>)}</div></div>
      </section>

      {durationGap(plan.shots, targetDuration) !== 0 && (
        <ShotTimingBar shots={plan.shots} target={targetDuration} stale={evaluationStale} onRebalance={onRebalance} />
      )}

      {failedChecks > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-[#1f4f45]/15 bg-[#edf3ef] px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-[#1f4f45]">{failedChecks} 项硬规则未通过，其中的机械约束可以由编译层直接补齐</p>
            <p className="mt-1 text-xs leading-5 text-[#1f4f45]/70">修复只补景别、画幅、时长、运镜和稳定性锁等机械字段，不会改写你的画面、动作与旁白。补了什么会逐条列出。</p>
          </div>
          <button onClick={onRepair} className="rounded-xl bg-[#1f4f45] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#183f37]">一键修复机械约束</button>
        </section>
      )}

      {compileReport && <CompileReportPanel report={compileReport} />}

      <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6"><div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#c4663d]">Risk notes</p><h3 className="mt-1 text-lg font-semibold">在花视频额度前，先处理这些风险</h3></div><span className="rounded-full bg-[#fff0e7] px-3 py-1.5 text-[11px] text-[#a44d28]">{plan.evaluation.risks.length} 项</span></div><div className="mt-5 grid gap-3 md:grid-cols-2">{plan.evaluation.risks.map((risk) => <article key={risk.title} className="rounded-2xl bg-[#faf9f6] p-4"><span className="text-[10px] font-semibold text-[#c4663d]">{risk.level}风险</span><h4 className="mt-2 text-sm font-semibold">{risk.title}</h4><p className="mt-2 text-xs leading-6 text-black/50">{risk.advice}</p></article>)}</div></section>

      <div className="rounded-2xl border border-dashed border-black/15 bg-[#f5f4ef] p-5 text-center"><p className="text-sm font-semibold">生成前评测已经完成，下一步用真实结果校准</p><p className="mt-1 text-xs leading-5 text-black/45">上传图片或视频后，继续判断主体一致性、Prompt 还原、动作完成度与画面闪烁。</p><button onClick={onOpenResults} className="mt-4 rounded-xl border border-black/10 bg-white px-4 py-2.5 text-xs font-semibold text-[#1f4f45]">进入生成结果复盘 →</button></div>
    </div>
  );
}

function VersionHistory({
  versions,
  activeVersionId,
  onRestore,
}: {
  versions: PlanVersion[];
  activeVersionId: string | null;
  onRestore: (version: PlanVersion) => void;
}) {
  const latest = versions[versions.length - 1];
  const previous = versions[versions.length - 2];
  const scoreDifference = latest && previous
    ? latest.plan.evaluation.totalScore - previous.plan.evaluation.totalScore
    : 0;
  const changedShots = latest && previous ? changedShotCount(previous.plan, latest.plan) : 0;

  return (
    <div className="space-y-6 p-5 md:p-8">
      <section className="rounded-[22px] bg-[#22211f] p-6 text-white md:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#dda07c]">Iteration history</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
          <div><h2 className="text-2xl font-semibold">把每轮修改变成可对比的证据</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-white/50">初始生成和每次重新评测都会保存一个版本，可以回看评分变化并恢复任意已评测方案。</p></div>
          <span className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs text-white/55">当前会话 · {versions.length} 个版本</span>
        </div>
      </section>

      {previous && latest && <section className="grid gap-4 rounded-[22px] border border-[#1f4f45]/12 bg-[#edf3ef] p-5 md:grid-cols-[1fr_auto] md:items-center md:p-6"><div><p className="text-xs font-semibold text-[#1f4f45]">最近一次迭代</p><h3 className="mt-2 text-lg font-semibold">V{previous.number} → V{latest.number}，修改 {changedShots} 个镜头</h3><p className="mt-2 text-xs leading-5 text-black/45">最新版本通过 {latest.plan.evaluation.hardChecks.filter((check) => check.passed).length}/{latest.plan.evaluation.hardChecks.length} 项硬规则，保留 {latest.plan.evaluation.risks.length} 项生成前风险。</p></div><div className="flex items-baseline gap-2 text-[#1f4f45]"><span className="text-sm text-black/35">{previous.plan.evaluation.totalScore}</span><span aria-hidden="true">→</span><strong className="text-3xl">{latest.plan.evaluation.totalScore}</strong><span className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold">{scoreDifference === 0 ? '持平' : `${scoreDifference > 0 ? '+' : ''}${scoreDifference}`}</span></div></section>}

      <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#1f4f45]">Version timeline</p><h3 className="mt-1 text-lg font-semibold">方案版本</h3></div><span className="text-[11px] text-black/38">恢复版本不会删除后续记录</span></div>
        <div className="mt-5 space-y-3">
          {[...versions].reverse().map((version) => {
            const hardPassed = version.plan.evaluation.hardChecks.filter((check) => check.passed).length;
            const active = activeVersionId === version.id;
            return <article key={version.id} className={`grid gap-4 rounded-2xl border p-4 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center ${active ? 'border-[#1f4f45]/35 bg-[#f5faf7]' : 'border-black/7 bg-[#faf9f6]'}`}><div className="grid h-12 w-12 place-items-center rounded-xl bg-[#1f4f45] text-sm font-semibold text-white">V{version.number}</div><div><div className="flex flex-wrap items-center gap-2"><h4 className="text-sm font-semibold">{version.trigger === 'initial' ? '初始导演方案' : `重新评测 · 修改 ${version.editedShots} 个镜头`}</h4>{active && <span className="rounded-full bg-[#dfece5] px-2 py-1 text-[10px] text-[#1f4f45]">当前版本</span>}</div><p className="mt-1.5 text-xs text-black/40">{version.createdAt} · {version.plan.shots.length} 个镜头 · 硬规则 {hardPassed}/{version.plan.evaluation.hardChecks.length} · 风险 {version.plan.evaluation.risks.length} 项</p></div><div className="flex items-center justify-between gap-4 md:justify-end"><strong className="text-xl text-[#1f4f45]">{version.plan.evaluation.totalScore}<span className="ml-1 text-[10px] font-normal text-black/35">分</span></strong><button onClick={() => onRestore(version)} disabled={active} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-xs font-semibold text-black/55 transition hover:border-[#1f4f45]/30 hover:text-[#1f4f45] disabled:cursor-default disabled:opacity-40">{active ? '使用中' : '恢复此版本'}</button></div></article>;
          })}
        </div>
      </section>

      <p className="text-center text-[11px] text-black/35">最多保留最近 {MAX_WORKSPACE_VERSIONS} 个版本，并自动保存到当前设备对应的持久工作区。</p>
    </div>
  );
}

export default function Home() {
  const [form, setForm] = useState<DirectorInput>(initialInput);
  const [plan, setPlan] = useState<StoryboardPlan | null>(null);
  const [evaluationInput, setEvaluationInput] = useState<DirectorInput>(initialInput);
  const [modelPreset, setModelPreset] = useState<ModelPreset>(DEFAULT_PRESET);
  /** null 表示全选；用户可以只勾选部分镜头，未勾选的不计入生成成本 */
  const [generationSelection, setGenerationSelection] = useState<string[] | null>(null);
  const [bibleDirty, setBibleDirty] = useState(false);
  /** 分镜之前选定的视觉方向。null 表示用户跳过，交给 Agent 自己定。 */
  const [styleChoice, setStyleChoice] = useState<StyleChoice | null>(null);
  const [styleSkipped, setStyleSkipped] = useState(false);
  const [dirtyShotIds, setDirtyShotIds] = useState<string[]>([]);
  // 增删镜头改变的是方案结构而不是某个镜头内容，需要单独标记评分已过期。
  const [structureDirty, setStructureDirty] = useState(false);
  const [lastEvaluationChange, setLastEvaluationChange] = useState<EvaluationChange | null>(null);
  const [versions, setVersions] = useState<PlanVersion[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'loading' | 'saving' | 'saved' | 'error'>('loading');
  const [saveBackend, setSaveBackend] = useState<'cloud' | 'browser'>('cloud');
  const [generationReviews, setGenerationReviews] = useState<GenerationReview[]>([]);
  const [referenceAssets, setReferenceAssets] = useState<ReferenceAsset[]>([]);
  const [lastAgentRun, setLastAgentRun] = useState<AgentRun | null>(null);
  const [lastCompileReport, setLastCompileReport] = useState<CompileReport | null>(null);
  const [tab, setTab] = useState<ViewTab>('overview');
  const [selectedShot, setSelectedShot] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'offline' | 'ai' | null>(null);
  const [note, setNote] = useState('');
  const [toast, setToast] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [regenerateConfirm, setRegenerateConfirm] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);

  const totalDuration = useMemo(() => plan?.shots.reduce((sum, shot) => sum + shot.duration, 0) ?? 0, [plan]);
  const evaluationStale = dirtyShotIds.length > 0 || structureDirty;

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/ai/status', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('AI 配置状态读取失败。');
        setAiStatus((await response.json()) as AiStatus);
      })
      .catch((caught) => {
        if (!controller.signal.aborted) console.error(caught);
      });
    return () => controller.abort();
  }, []);

  /** 载入或重置整份工作区状态；切换项目时必须整体替换，避免上一个项目的内容漏过来。 */
  const applyPayload = useCallback((restored: WorkspacePayload | null) => {
    setForm(restored?.form ?? initialInput);
    setPlan(restored?.plan ?? null);
    setEvaluationInput(restored?.evaluationInput ?? initialInput);
    setVersions(restored?.versions ?? []);
    setActiveVersionId(restored?.activeVersionId ?? null);
    setMode(restored?.mode ?? null);
    setNote(restored ? (restored.mode === 'offline' ? currentOfflineNote : restored.note) : '');
    setGenerationReviews(restored?.generationReviews ?? []);
    setReferenceAssets(restored?.referenceAssets ?? []);
    setLastAgentRun(restored?.lastAgentRun ?? null);
    setLastCompileReport(restored?.lastCompileReport ?? null);
    setSelectedShot(restored?.plan?.shots[0]?.id ?? null);
    setDirtyShotIds([]);
    setStructureDirty(false);
    setLastEvaluationChange(null);
    setTab('overview');
  }, []);

  // 打开当前项目：首次挂载时先解析项目索引，之后每次切换项目重新执行。
  useEffect(() => {
    const controller = new AbortController();

    const openProject = async () => {
      // localStorage 读不到服务端，只能在挂载后做；设置 id 会再次触发本 effect 完成载入。
      if (!workspaceId) {
        const index = ensureProjectIndex();
        setProjects(index.projects);
        setWorkspaceId(index.activeId);
        return;
      }
      const id = workspaceId;
      try {
        const response = await fetch(`/api/workspace?id=${encodeURIComponent(id)}`, {
          signal: controller.signal,
        });
        if (response.status === 501) {
          setSaveBackend('browser');
          const localPayload = window.localStorage.getItem(workspaceStorageKey(id));
          if (!localPayload) {
            applyPayload(null);
            setSaveStatus('saved');
            return;
          }
          const parsed = WorkspacePayloadSchema.safeParse(JSON.parse(localPayload));
          if (!parsed.success) throw new Error('本地工作区数据无法读取。');
          applyPayload(parsed.data);
          setSaveStatus('saved');
          return;
        }
        if (response.status === 404) {
          applyPayload(null);
          setSaveStatus('saved');
          return;
        }
        const data = (await response.json()) as WorkspaceResponse;
        if (!response.ok || !data.payload) throw new Error(data.error ?? '工作区恢复失败。');

        applyPayload(data.payload);
        setSaveStatus('saved');
        if (data.payload.plan) {
          setToast(`已恢复 ${data.payload.versions.length} 个方案版本`);
          window.setTimeout(() => setToast(''), 2200);
        }
      } catch (caught) {
        if (!controller.signal.aborted) {
          console.error('Workspace restore failed.', caught);
          setSaveStatus('error');
        }
      } finally {
        if (!controller.signal.aborted) setWorkspaceReady(true);
      }
    };

    void openProject();
    return () => controller.abort();
  }, [applyPayload, workspaceId]);

  useEffect(() => {
    if (!workspaceReady || !workspaceId) return;
    const controller = new AbortController();
    const payload: WorkspacePayload = {
      schemaVersion: 4,
      form,
      plan,
      evaluationInput,
      versions,
      activeVersionId,
      mode,
      note,
      generationReviews,
      lastAgentRun,
      referenceAssets,
      lastCompileReport,
    };

    const timer = window.setTimeout(async () => {
      setSaveStatus('saving');
      try {
        const response = await fetch('/api/workspace', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: workspaceId, payload }),
          signal: controller.signal,
        });
        if (response.status === 501) {
          window.localStorage.setItem(workspaceStorageKey(workspaceId), JSON.stringify(payload));
          setSaveBackend('browser');
          setSaveStatus('saved');
          return;
        }
        if (!response.ok) throw new Error('工作区保存失败。');
        setSaveStatus('saved');
      } catch (caught) {
        if (!controller.signal.aborted) {
          console.error('Workspace save failed.', caught);
          setSaveStatus('error');
        }
      } finally {
        // 项目列表里的更新时间与自动命名跟着存档一起走，保证切换器上的信息不过期。
        if (!controller.signal.aborted) {
          setProjects((current) =>
            touchProject(autoNameProjects(current, workspaceId, plan?.title ?? null), workspaceId),
          );
        }
      }
    }, 500);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeVersionId, evaluationInput, form, generationReviews, lastAgentRun, lastCompileReport, mode, note, plan, referenceAssets, versions, workspaceId, workspaceReady]);

  // 项目索引跟着列表与当前项目走；只有两者都就绪才写盘，避免初始化时写出空索引。
  useEffect(() => {
    if (!workspaceId || projects.length === 0) return;
    if (!projects.some((project) => project.id === workspaceId)) return;
    writeProjectIndex({ version: 1, activeId: workspaceId, projects });
  }, [projects, workspaceId]);

  const switchProject = (id: string) => {
    if (id === workspaceId) return;
    // 先关掉自动保存，再切 id，否则当前项目的内容会被写进目标项目。
    setWorkspaceReady(false);
    setSaveStatus('loading');
    setWorkspaceId(id);
  };

  const createProject = () => {
    const meta = createProjectMeta();
    setWorkspaceReady(false);
    setSaveStatus('loading');
    setProjects((current) => [...current, meta]);
    setWorkspaceId(meta.id);
    setToast('已新建方案，原有方案保留在切换器里');
    window.setTimeout(() => setToast(''), 2400);
  };

  const renameProject = (id: string, name: string) => {
    setProjects((current) => touchProject(current, id, { name }));
  };

  const deleteProject = async (id: string) => {
    const target = projects.find((project) => project.id === id);
    if (!target || projects.length <= 1) return;
    if (!window.confirm(`确认删除方案「${target.name}」？其中的分镜、版本与复盘记录都会一起删除，无法恢复。`)) return;

    // 先把这个项目的本地素材清掉，再删存档，避免留下取不回来的孤儿 blob。
    const stored = window.localStorage.getItem(workspaceStorageKey(id));
    if (stored) {
      const parsed = WorkspacePayloadSchema.safeParse(JSON.parse(stored));
      if (parsed.success) {
        await deleteLocalAssets([
          ...parsed.data.referenceAssets.map((reference) => reference.asset.key),
          ...parsed.data.generationReviews.map((review) => review.asset.key),
        ]);
      }
      window.localStorage.removeItem(workspaceStorageKey(id));
    }
    if (saveBackend === 'cloud') {
      await fetch(`/api/workspace?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(
        (caught) => console.error('Workspace delete failed.', caught),
      );
    }

    const remaining = removeProject(projects, id);
    setProjects(remaining);
    if (id === workspaceId) {
      setWorkspaceReady(false);
      setSaveStatus('loading');
      setWorkspaceId(remaining[0].id);
    }
    setToast(`已删除方案「${target.name}」`);
    window.setTimeout(() => setToast(''), 2400);
  };

  const updateForm = <K extends keyof DirectorInput>(key: K, value: DirectorInput[K]) => setForm((current) => ({ ...current, [key]: value }));

  const generate = async () => {
    const requestInput = { ...form };
    const references = toReferenceContexts(referenceAssets);
    setRegenerateConfirm(false);
    setLoading(true);
    setError('');
    setTab('overview');
    try {
      const response = await fetch('/api/director', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...requestInput, references, styleDirection: styleChoice }) });
      const data = (await response.json()) as DirectorResponse;
      if (!response.ok) throw new Error(data.error ?? 'Agent 暂时无法生成方案。');
      if (!data.plan || !data.mode || !data.agentRun) throw new Error('Agent 返回了不完整的分镜方案。');
      setPlan(data.plan);
      setEvaluationInput(requestInput);
      setDirtyShotIds([]);
      setStructureDirty(false);
      setLastEvaluationChange(null);
      const initialVersion = createPlanVersion(data.plan, 1, 'initial');
      setVersions([initialVersion]);
      setActiveVersionId(initialVersion.id);
      void deleteLocalAssets(generationReviews.map((review) => review.asset.key));
      setGenerationReviews([]);
      setLastAgentRun(data.agentRun);
      setLastCompileReport(data.compileReport ?? null);
      setMode(data.mode);
      setNote(data.note ?? '');
      setSelectedShot(data.plan.shots[0]?.id ?? null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '生成失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  };

  /**
   * 每镜两个变体。它们是镜头的纯函数，不进存档——
   * 5 个镜头存两套完整双语 Prompt 会让方案体积翻倍，而随时可以重算。
   */
  const shotVariants = useMemo(() => {
    if (!plan) return new Map<string, [ShotVariant, ShotVariant]>();
    return new Map(
      plan.shots.map((shot) => [
        shot.id,
        buildShotVariants(shot, {
          bible: plan.styleBible,
          input: evaluationInput,
          consistency: plan.consistency,
        }),
      ]),
    );
  }, [plan, evaluationInput]);

  /** 动态语义与泛化词校验：跟着方案走，改一处就整片重算。 */
  const promptIssues = useMemo<Issue[]>(
    () => (plan
      ? [
          ...validateShotPrompts(plan.shots),
          ...detectPlanRisks(plan.shots, modelPreset),
          ...annotatePlatform(plan.shots, evaluationInput).issues,
        ]
      : []),
    [plan, modelPreset, evaluationInput],
  );

  const platform = useMemo(
    () => (plan ? annotatePlatform(plan.shots, evaluationInput) : null),
    [plan, evaluationInput],
  );

  /** 换模型、改 Bible 都要整片重编译——两版 Prompt 与切片上限都会变。 */
  const recompileAll = (next: { preset?: ModelPreset; consistency?: ConsistencyBible }) => {
    setPlan((current) => {
      if (!current) return current;
      const withBible = next.consistency ? { ...current, consistency: next.consistency } : current;
      return renderPlanPrompts(evaluationInput, withBible, {
        preset: next.preset ?? modelPreset,
      }) as typeof current;
    });
    setDirtyShotIds(plan ? plan.shots.map((shot) => shot.id) : []);
    setActiveVersionId(null);
    setLastCompileReport(null);
  };

  /**
   * 一键修复。
   * 所有来源的修复动作走同一个执行器，执行器告诉我们这次改的是一个镜头、
   * 镜头数量，还是方案级设定——三条路径分开处理，不靠猜。
   */
  const applyIssueFix = (issue: Issue) => {
    if (!issue.autoFix || !issue.shotId) return;
    const shotId = issue.shotId;
    const target = plan?.shots.find((shot) => shot.id === shotId);
    if (!plan || !target) return;

    const outcome = applyShotFix(
      target,
      issue.autoFix.action as ShotFixAction,
      { ...issue.autoFix.payload, field: issue.field },
    );

    if (outcome.kind === 'split') { splitShot(shotId); return; }
    if (outcome.kind === 'open-bible') {
      setTab('references');
      setToast('主体在多镜之间漂移，通常是锚点不够——去一致性 Bible 补上再同步全片');
      window.setTimeout(() => setToast(''), 3200);
      return;
    }
    if (outcome.kind === 'unhandled') return;

    setPlan((current) => {
      if (!current) return current;
      const shots = current.shots.map((shot) => {
        if (outcome.kind === 'cover-frame') return { ...shot, isCoverFrame: shot.id === shotId };
        if (shot.id !== shotId) return shot;
        return outcome.kind === 'shot' ? outcome.shot : shot;
      });
      return renderPlanPrompts(evaluationInput, { ...current, shots }, { preset: modelPreset }) as typeof current;
    });
    setDirtyShotIds((current) => current.includes(shotId) ? current : [...current, shotId]);
    setActiveVersionId(null);
    setLastCompileReport(null);
    setToast(
      outcome.kind === 'cover-frame'
        ? '已指定封面帧'
        : '已按建议改写镜头，两版 Prompt 已重新编译',
    );
    window.setTimeout(() => setToast(''), 2400);
  };

  const updateShot = (id: string, field: EditableShotField, value: string | number) => {
    setPlan((current) => current ? { ...current, shots: current.shots.map((shot) => shot.id === id ? { ...shot, [field]: value } : shot) } : current);
    setDirtyShotIds((current) => current.includes(id) ? current : [...current, id]);
    setActiveVersionId(null);
    // 编译报告只描述最近一次编译；手动改动之后它就失效了，直到重新跑一次编译层。
    setLastCompileReport(null);
  };

  /**
   * 直接改 Prompt 文本是逃生舱：只写这一个语言版本，不回写结构化字段。
   * 中文版同时镜像到 imagePrompt / videoPrompt，评测器与导出读的是那几个字段。
   */
  const updateShotPrompt = (
    id: string,
    slot: 'image' | 'video' | 'negative',
    lang: 'en' | 'zh',
    value: string,
  ) => {
    setPlan((current) => current ? {
      ...current,
      shots: current.shots.map((shot) => {
        if (shot.id !== id) return shot;
        const prompts = { ...shot.prompts, [slot]: { ...shot.prompts[slot], [lang]: value } };
        const mirror = lang === 'zh'
          ? {
              image: { imagePrompt: value },
              video: { videoPrompt: value },
              negative: { negativePrompt: value },
            }[slot]
          : {};
        return { ...shot, prompts, ...mirror };
      }),
    } : current);
    setDirtyShotIds((current) => current.includes(id) ? current : [...current, id]);
    setActiveVersionId(null);
    setLastCompileReport(null);
  };

  /**
   * 锁定 A/B 变体。变体永远从 variantBase 派生，所以来回切换与退回原始
   * 都不会让镜头一路漂走。
   */
  const applyVariantLock = (id: string, variant: ShotVariant) => {
    setPlan((current) => current ? {
      ...current,
      shots: current.shots.map((shot) =>
        shot.id === id
          ? lockVariant(shot, variant, {
              bible: current.styleBible,
              input: evaluationInput,
              consistency: current.consistency,
            })
          : shot,
      ),
    } : current);
    setDirtyShotIds((current) => current.includes(id) ? current : [...current, id]);
    setActiveVersionId(null);
    setLastCompileReport(null);
  };

  /** 单镜视觉覆盖同样属于结构化字段，改完立刻重编译。 */
  const updateShotLook = (id: string, look: ShotLook | null) => {
    setPlan((current) => {
      if (!current) return current;
      const shots = current.shots.map((shot) => (shot.id === id ? { ...shot, look } : shot));
      return renderPlanPrompts(evaluationInput, { ...current, shots }, { preset: modelPreset }) as typeof current;
    });
    setDirtyShotIds((current) => current.includes(id) ? current : [...current, id]);
    setActiveVersionId(null);
    setLastCompileReport(null);
  };

  /** 改结构化动态语义会立刻重新编译两个语言版本——这正是分层的意义。 */
  const updateShotMotion = (id: string, patch: Partial<Shot['motion']>) => {
    setPlan((current) => {
      if (!current) return current;
      return {
        ...current,
        shots: current.shots.map((shot) => {
          if (shot.id !== id) return shot;
          const next = { ...shot, motion: { ...shot.motion, ...patch } };
          const prompts = compileShotPrompts({
            shot: next,
            bible: current.styleBible,
            input: evaluationInput,
            consistency: current.consistency,
          });
          return {
            ...next,
            prompts,
            imagePrompt: prompts.image.zh,
            videoPrompt: prompts.video.zh,
            negativePrompt: prompts.negative.zh || next.negativePrompt,
          };
        }),
      };
    });
    setDirtyShotIds((current) => current.includes(id) ? current : [...current, id]);
    setActiveVersionId(null);
    setLastCompileReport(null);
  };

  /** 增删镜头统一走这里：替换镜头数组，标记结构已变，并让编译报告失效。 */
  const applyShotStructureChange = (
    nextShots: Shot[],
    options: { select?: string | null; toast: string },
  ) => {
    setPlan((current) => (current ? { ...current, shots: nextShots } : current));
    setStructureDirty(true);
    setActiveVersionId(null);
    setLastCompileReport(null);
    if (options.select !== undefined) setSelectedShot(options.select);
    setToast(options.toast);
    window.setTimeout(() => setToast(''), 2400);
  };

  const splitShot = (id: string) => {
    if (!plan) return;
    const index = plan.shots.findIndex((shot) => shot.id === id);
    const shot = plan.shots[index];
    if (!shot || plan.shots.length >= MAX_SHOT_COUNT) return;
    const split = splitDurationInTwo(shot.duration);
    if (!split) return;

    const [firstAction, secondAction] = splitActionInTwo(shot.action);
    const secondId = createShotId(plan.shots);
    const first: Shot = { ...shot, duration: split[0], action: firstAction, title: `${shot.title}（上）` };
    const second: Shot = {
      ...shot,
      id: secondId,
      duration: split[1],
      action: secondAction,
      title: `${shot.title}（下）`,
    };

    applyShotStructureChange(
      [...plan.shots.slice(0, index), first, second, ...plan.shots.slice(index + 1)],
      {
        select: secondId,
        toast: secondAction
          ? '已拆成两个镜头，总时长不变，请分别检查动作与 Prompt'
          : '已拆成两个镜头，总时长不变；后一个镜头的动作需要你补写',
      },
    );
  };

  const duplicateShot = (id: string) => {
    if (!plan) return;
    const index = plan.shots.findIndex((shot) => shot.id === id);
    const shot = plan.shots[index];
    if (!shot || plan.shots.length >= MAX_SHOT_COUNT) return;
    const copyId = createShotId(plan.shots);
    const copy: Shot = { ...shot, id: copyId, title: `${shot.title}（副本）` };

    applyShotStructureChange(
      [...plan.shots.slice(0, index + 1), copy, ...plan.shots.slice(index + 1)],
      { select: copyId, toast: '镜头已复制，总时长超出部分可用自动补齐重新分配' },
    );
  };

  const removeShot = (id: string) => {
    if (!plan || plan.shots.length <= MIN_SHOT_COUNT) return;
    const nextShots = plan.shots.filter((shot) => shot.id !== id);
    setDirtyShotIds((current) => current.filter((shotId) => shotId !== id));
    applyShotStructureChange(nextShots, {
      select: nextShots[0]?.id ?? null,
      toast: '镜头已删除，剩余时长缺口可用自动补齐修复',
    });
  };

  /** 时间轴点击：展开对应镜头并滚动到卡片。 */
  const focusShot = (id: string) => {
    setSelectedShot(id);
    window.requestAnimationFrame(() => {
      document.getElementById(shotCardDomId(id))?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const rebalanceShotDurations = () => {
    if (!plan) return;
    const balanced = rebalanceDurations(plan.shots, evaluationInput.duration);
    if (!balanced) return;
    const changed = balanced.filter((shot, index) => shot.duration !== plan.shots[index].duration);
    setPlan({ ...plan, shots: balanced });
    setDirtyShotIds((current) => [
      ...new Set([...current, ...changed.map((shot) => shot.id)]),
    ]);
    setActiveVersionId(null);
    setLastCompileReport(null);
    setToast(`已按节奏比例调整 ${changed.length} 个镜头，总时长回到 ${evaluationInput.duration} 秒`);
    window.setTimeout(() => setToast(''), 2400);
  };

  const reevaluate = () => {
    if (!plan || !evaluationStale) {
      setTab('evaluation');
      return;
    }
    const previousScore = plan.evaluation.totalScore;
    const editedShots = dirtyShotIds.length;
    const evaluatedPlan = applyDynamicEvaluation(evaluationInput, plan);
    const nextNumber = (versions[versions.length - 1]?.number ?? 0) + 1;
    const nextVersion = createPlanVersion(evaluatedPlan, nextNumber, 'reevaluation', editedShots);
    setPlan(evaluatedPlan);
    setDirtyShotIds([]);
    setStructureDirty(false);
    setLastEvaluationChange({
      before: previousScore,
      after: evaluatedPlan.evaluation.totalScore,
      editedShots,
    });
    setVersions((current) => [...current, nextVersion].slice(-MAX_WORKSPACE_VERSIONS));
    setActiveVersionId(nextVersion.id);
    setTab('evaluation');
    const difference = evaluatedPlan.evaluation.totalScore - previousScore;
    const changeText = difference === 0 ? '分数保持不变' : `分数${difference > 0 ? '提升' : '下降'} ${Math.abs(difference)} 分`;
    setToast(`重新评测完成，${changeText}`);
    window.setTimeout(() => setToast(''), 2200);
  };

  const restoreVersion = (version: PlanVersion) => {
    setPlan(structuredClone(version.plan));
    setDirtyShotIds([]);
    setStructureDirty(false);
    setLastEvaluationChange(null);
    setActiveVersionId(version.id);
    setTab('overview');
    setToast(`已恢复 V${version.number}，后续版本仍然保留`);
    window.setTimeout(() => setToast(''), 2200);
  };

  const addGenerationReview = (review: GenerationReview) => {
    setGenerationReviews((current) => [...current, review].slice(-50));
    setToast('生成结果已上传，可以开始第二阶段复盘');
    window.setTimeout(() => setToast(''), 2200);
  };

  const updateGenerationReview = (
    id: string,
    patch: Partial<Pick<GenerationReview, 'model' | 'cost' | 'generationSeconds' | 'notes' | 'metrics'>>,
  ) => {
    setGenerationReviews((current) =>
      current.map((review) => review.id === id ? { ...review, ...patch } : review),
    );
  };

  const addReferenceAsset = (reference: ReferenceAsset) => {
    setReferenceAssets((current) => [...current, reference].slice(-12));
    setToast(reference.enabled ? '参考图已保存，并默认启用一致性继承' : '参考图已保存；当前已启用 4 份，请先关闭一份再启用');
    window.setTimeout(() => setToast(''), 2200);
  };

  const toggleReferenceAsset = (id: string, enabled: boolean) => {
    setReferenceAssets((current) =>
      current.map((reference) => reference.id === id ? { ...reference, enabled } : reference),
    );
  };

  const removeReferenceAsset = (id: string) => {
    setReferenceAssets((current) => current.filter((reference) => reference.id !== id));
    setToast('参考素材已删除；如需清理现有 Prompt，请重新同步参考规则');
    window.setTimeout(() => setToast(''), 2400);
  };

  /**
   * 重新跑一次确定性编译层：补齐机械约束、同步参考素材规则，然后重新评测。
   * 两个入口共用同一条链路，因此「一键修复」和「同步参考素材」的行为完全一致，
   * 补了什么都会写进 compileReport 供页面逐条展示。
   */
  const recompilePlan = (intent: 'repair' | 'references') => {
    if (!plan) return;
    const previousScore = plan.evaluation.totalScore;
    const references = toReferenceContexts(referenceAssets);
    const result = compileDirectorPlan(evaluationInput, plan, references);
    const evaluatedPlan = applyDynamicEvaluation(evaluationInput, result.plan);
    const report = buildCompileReport({
      input: evaluationInput,
      rawPlan: plan,
      result,
      compiledScore: evaluatedPlan.evaluation.totalScore,
      engine: mode ?? 'offline',
    });
    const editedShots = new Set(
      result.patches.map((patch) => patch.shotId).filter((id): id is string => Boolean(id)),
    ).size;
    const nextNumber = (versions[versions.length - 1]?.number ?? 0) + 1;
    const nextVersion = createPlanVersion(evaluatedPlan, nextNumber, 'reevaluation', editedShots);

    setPlan(evaluatedPlan);
    setDirtyShotIds([]);
    setStructureDirty(false);
    setLastCompileReport(report);
    setLastEvaluationChange({
      before: previousScore,
      after: evaluatedPlan.evaluation.totalScore,
      editedShots,
    });
    setVersions((current) => [...current, nextVersion].slice(-MAX_WORKSPACE_VERSIONS));
    setActiveVersionId(nextVersion.id);

    const fixes = report.patches.filter((patch) => patch.kind === 'fix').length;
    if (intent === 'references') {
      setTab('shots');
      setToast(`已把 ${references.length} 份参考规则同步到全部镜头`);
    } else {
      setTab('evaluation');
      setToast(fixes > 0 ? `已补齐 ${fixes} 处机械约束` : '所有机械约束本来就已满足，未做修改');
    }
    window.setTimeout(() => setToast(''), 2400);
  };

  const applyReviewPrompt = (
    shotId: string,
    field: 'imagePrompt' | 'videoPrompt',
    prompt: string,
  ) => {
    updateShot(shotId, field, prompt);
    setSelectedShot(shotId);
    setTab('shots');
    setToast('下一轮约束已写回镜头，请重新评测后再生成');
    window.setTimeout(() => setToast(''), 2400);
  };

  const copyText = async (value: string, label: string) => {
    await navigator.clipboard.writeText(value);
    setToast(`${label} 已复制`);
    window.setTimeout(() => setToast(''), 1800);
  };

  const exportPlan = (artifact: ExportArtifact) => {
    if (!plan) return;
    const url = URL.createObjectURL(new Blob([artifact.content], { type: artifact.mimeType }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${sanitizeFilename(plan.title)}-${artifact.id}.${artifact.extension}`;
    anchor.click();
    URL.revokeObjectURL(url);
    setExportOpen(false);
    setToast(`${artifact.label} 已导出`);
    window.setTimeout(() => setToast(''), 1800);
  };

  const exportArtifacts = plan
    ? buildExportArtifacts({ input: evaluationInput, plan, reviews: generationReviews, references: referenceAssets, preset: modelPreset })
    : [];

  return (
    <main className="min-h-screen bg-[#f5f4ef] text-[#22211f]">
      <header className="sticky top-0 z-30 border-b border-black/8 bg-[#f5f4ef]/92 px-5 py-3 backdrop-blur-xl md:px-8">
        <div className="mx-auto flex max-w-[1540px] items-center justify-between gap-4">
          <div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#1f4f45] text-sm font-bold text-white">镜</span><div><p className="text-[15px] font-semibold tracking-tight">镜策 FramePilot</p><p className="text-[10px] text-black/40">AI 短视频分镜导演</p></div><ProjectSwitcher projects={projects} activeId={workspaceId} busy={!workspaceReady} onSwitch={switchProject} onCreate={createProject} onRename={renameProject} onDelete={(id) => void deleteProject(id)} /></div>
          <div className="hidden items-center gap-2 md:flex"><span className="rounded-full border border-black/8 bg-white px-3 py-1.5 text-[11px] text-black/45">不消耗视频额度</span><span className={`rounded-full px-3 py-1.5 text-[11px] ${saveStatus === 'error' ? 'bg-[#fff0e7] text-[#a44d28]' : 'bg-[#edf3ef] text-[#1f4f45]'}`}>{saveStatus === 'loading' ? '正在恢复工作区' : saveStatus === 'saving' ? '正在自动保存' : saveStatus === 'error' ? '自动保存异常' : saveBackend === 'browser' ? '浏览器本地保存' : '工作区已保存'}</span>{aiStatus && <span title={`${aiStatus.provider} · ${aiStatus.model}`} className={`rounded-full px-3 py-1.5 text-[11px] ${aiStatus.configured ? 'bg-[#dfece5] text-[#1f4f45]' : 'bg-[#fff0e7] text-[#a44d28]'}`}>{aiStatus.configured ? '大模型已接入' : '待配置本地 API Key'}</span>}{mode && <span className={`rounded-full px-3 py-1.5 text-[11px] ${mode === 'ai' ? 'bg-[#dfece5] text-[#1f4f45]' : 'bg-[#eeeae1] text-black/45'}`}>{mode === 'ai' ? 'AI Agent 在线' : '离线导演引擎'}</span>}</div>
          <div className="relative"><button onClick={() => setExportOpen((current) => !current)} disabled={!plan || evaluationStale} title={evaluationStale ? '请先重新评测修改后的方案' : undefined} aria-expanded={exportOpen} className="rounded-xl border border-black/10 bg-white px-4 py-2 text-xs font-semibold transition hover:border-black/20 disabled:cursor-not-allowed disabled:opacity-35">导出制作包 ▾</button>{exportOpen && <div className="absolute right-0 top-11 z-50 w-52 overflow-hidden rounded-2xl border border-black/10 bg-white p-2 shadow-2xl">{exportArtifacts.map((artifact) => <button key={artifact.id} onClick={() => exportPlan(artifact)} className="block w-full rounded-xl px-3 py-2.5 text-left text-xs text-black/60 transition hover:bg-[#edf3ef] hover:text-[#1f4f45]">{artifact.label}<span className="float-right text-[9px] uppercase text-black/30">.{artifact.extension}</span></button>)}</div>}</div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1540px] gap-5 p-4 md:p-6 xl:grid-cols-[370px_minmax(0,1fr)] xl:p-8">
        <aside className="self-start rounded-[24px] border border-black/8 bg-white p-5 shadow-[0_18px_50px_rgba(45,43,35,0.05)] xl:sticky xl:top-[88px]">
          <div className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#c4663d]">创作 Brief</p><h1 className="mt-2 text-2xl font-semibold tracking-[-0.045em]">把想法交给导演 Agent</h1></div><span className="rounded-full bg-[#edf3ef] px-2.5 py-1 text-[10px] font-medium text-[#1f4f45]">MVP</span></div>
          <p className="mt-2 text-xs leading-5 text-black/42">先验证脚本、镜头和 Prompt 是否可执行，再决定把额度花在哪些镜头上。</p>
          {aiStatus && <ApiKeySetup status={aiStatus} onStatusChange={setAiStatus} />}

          <div className="mt-5">
            <FieldLabel>从一个模板开始</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {briefTemplates.map((template) => {
                const active = form.idea === template.input.idea;
                return (
                  <button
                    key={template.id}
                    onClick={() => setForm(template.input)}
                    title={template.hint}
                    aria-pressed={active}
                    className={`rounded-xl border px-3 py-2 text-[11px] font-semibold transition ${
                      active
                        ? 'border-[#1f4f45]/40 bg-[#edf3ef] text-[#1f4f45]'
                        : 'border-black/10 bg-white text-black/50 hover:border-black/25'
                    }`}
                  >
                    {template.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[10px] leading-4 text-black/35">模板只填充下面的表单，随时可以改；点「生成」才会产出方案。</p>
          </div>

          <label className="mt-4 block"><FieldLabel>你想拍什么？</FieldLabel><textarea value={form.idea} onChange={(event) => updateForm('idea', event.target.value)} className="min-h-32 w-full resize-y rounded-2xl border border-black/10 bg-[#faf9f6] p-4 text-sm leading-6 outline-none transition focus:border-[#1f4f45]/50 focus:ring-4 focus:ring-[#1f4f45]/8" /></label>
          <div className="mt-4 grid grid-cols-2 gap-3"><SelectField label="发布平台" value={form.platform} options={['小红书', '抖音', 'TikTok']} onChange={(value) => updateForm('platform', value as DirectorInput['platform'])} /><SelectField label="目标时长" value={`${form.duration} 秒`} options={['10 秒', '15 秒', '20 秒', '30 秒', '45 秒', '60 秒']} onChange={(value) => updateForm('duration', Number(value.replace(' 秒', '')))} /></div>
          <div className="mt-4"><SelectField label="创作目标" value={form.goal} options={['种草转化', '品牌展示', '知识分享', '故事表达']} onChange={(value) => updateForm('goal', value as DirectorInput['goal'])} /></div>
          <label className="mt-4 block"><FieldLabel>目标观众</FieldLabel><input value={form.audience} onChange={(event) => updateForm('audience', event.target.value)} className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
          <label className="mt-4 block"><FieldLabel>视觉风格</FieldLabel><input value={form.style} onChange={(event) => updateForm('style', event.target.value)} className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
          <div className="mt-5">
            <StyleDirectionPicker
              input={form}
              choice={styleChoice}
              onChoose={(next) => { setStyleChoice(next); if (next) setStyleSkipped(false); }}
              onSkip={() => setStyleSkipped(true)}
              disabled={loading}
            />
          </div>
          {error && <p role="alert" className="mt-4 rounded-xl bg-[#fff0e7] px-3 py-2.5 text-xs leading-5 text-[#8f4528]">{error}</p>}
          {!styleChoice && !styleSkipped && <p className="mt-4 rounded-xl bg-[#f5f4ef] px-3 py-2.5 text-[11px] leading-5 text-black/45">还没选风格方向。选一个能让全片视觉基调收敛，也可以直接跳过。</p>}
          <button onClick={() => (plan ? setRegenerateConfirm(true) : void generate())} disabled={!workspaceReady || loading || form.idea.trim().length < 10} className="mt-5 w-full rounded-2xl bg-[#1f4f45] px-4 py-3.5 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(31,79,69,0.22)] transition hover:bg-[#183f37] disabled:cursor-not-allowed disabled:opacity-45">{!workspaceReady ? '正在恢复工作区…' : loading ? '导演 Agent 工作中…' : plan ? '重新生成方案' : '生成创意与分镜'}</button>
          {regenerateConfirm && (
            <div role="alertdialog" aria-label="确认重新生成方案" className="mt-3 rounded-2xl border border-[#c4663d]/25 bg-[#fff0e7] p-4">
              <p className="text-xs font-semibold text-[#8f4528]">重新生成会丢弃当前方案的全部迭代记录</p>
              <ul className="mt-2 space-y-1 text-[11px] leading-5 text-[#8f4528]/80">
                <li>· {versions.length} 个方案版本将被重置为 V1</li>
                <li>· {generationReviews.length} 条真实结果复盘记录将被清空</li>
                <li>· 参考素材库和 Brief 会保留</li>
              </ul>
              <div className="mt-3 flex gap-2">
                <button onClick={() => void generate()} className="flex-1 rounded-xl bg-[#c4663d] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#a95131]">确认重新生成</button>
                <button onClick={() => setRegenerateConfirm(false)} className="flex-1 rounded-xl border border-black/10 bg-white px-3 py-2.5 text-xs font-semibold text-black/55">取消</button>
              </div>
            </div>
          )}
          <div className="mt-4 grid grid-cols-4 gap-1.5 text-center text-[10px] text-black/38">{[['1', '需求理解'], ['2', '风格预选'], ['3', '镜头拆解'], ['4', '风险评测']].map(([step, label]) => <div key={step} className="rounded-xl bg-[#f5f4ef] px-1 py-2.5"><strong className="mr-1 text-[#1f4f45]">{step}</strong>{label}</div>)}</div>
          {note && <p className="mt-4 border-t border-black/7 pt-4 text-[11px] leading-5 text-black/38">{note}</p>}
        </aside>

        <section className="min-w-0 overflow-hidden rounded-[24px] border border-black/8 bg-white shadow-[0_18px_60px_rgba(35,33,31,0.07)]">
          {loading ? <LoadingCanvas /> : !plan ? <EmptyCanvas /> : (
            <>
              <div className="bg-[#22211f] px-4 pt-5 text-white md:px-7 md:pt-6">
                <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#dda07c]">Director canvas</p><h2 className="mt-1 text-xl font-semibold">{plan.title}</h2></div><div className="flex gap-3 pb-1 text-[11px] text-white/40"><span>{plan.shots.length} 镜头</span><span>{totalDuration} 秒</span><span>{evaluationStale ? '评分待更新' : `${plan.evaluation.totalScore} 分`}</span></div></div>
                <nav className="mt-6 flex gap-1 overflow-x-auto" aria-label="方案视图">{tabs.map((item) => <button key={item.id} onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-3 py-3 text-xs transition md:px-4 ${tab === item.id ? 'border-[#dda07c] text-white' : 'border-transparent text-white/40 hover:text-white/70'}`}><span className="mr-2 text-[10px]">{item.step}</span>{item.label}</button>)}</nav>
              </div>
              <div className="bg-[#faf9f6]">
                {tab === 'overview' && <Overview plan={plan} run={lastAgentRun} onNext={() => setTab('shots')} />}
                {tab === 'references' && <div className="space-y-4"><ReferenceLibraryPanel workspaceId={workspaceId} references={referenceAssets} storage={saveBackend} hasPlan={Boolean(plan)} onAdd={addReferenceAsset} onToggle={toggleReferenceAsset} onRemove={removeReferenceAsset} onApply={() => recompilePlan('references')} />{plan && <ConsistencyBiblePanel bible={plan.consistency} onChange={(next) => { setPlan((current) => current ? { ...current, consistency: next } : current); setBibleDirty(true); }} onSyncAll={() => { recompileAll({ consistency: plan.consistency }); setBibleDirty(false); setToast('锚点已逐字同步到全部镜头的两版 Prompt'); window.setTimeout(() => setToast(''), 2400); }} dirty={bibleDirty} />}</div>}
                {tab === 'shots' && <div className="space-y-3 p-4 md:p-7"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold text-[#1f4f45]">SHOT LIST</p><h3 className="mt-1 text-xl font-semibold">点击镜头，检查并修改 Prompt</h3></div><span className={`rounded-full border px-3 py-1.5 text-[11px] ${evaluationStale ? 'border-[#c4663d]/20 bg-[#fff0e7] text-[#a44d28]' : 'border-black/8 bg-white text-black/40'}`}>{evaluationStale ? (dirtyShotIds.length > 0 ? `${dirtyShotIds.length} 个镜头待重新评测` : '方案结构已变，待重新评测') : '所有修改仅保存在当前页面'}</span></div><div className="mb-4"><GenerationPlanPanel shots={plan.shots} preset={modelPreset} selectedIds={generationSelection} onPresetChange={(next) => { setModelPreset(next); recompileAll({ preset: next }); }} onToggleShot={(shotId) => setGenerationSelection((current) => { const base = current ?? plan.shots.map((shot) => shot.id); return base.includes(shotId) ? base.filter((id) => id !== shotId) : [...base, shotId]; })} onToggleAll={(selectAll) => setGenerationSelection(selectAll ? null : [])} /></div>{platform && <p className="mb-3 rounded-xl bg-[#f5f4ef] px-3 py-2.5 text-[11px] leading-5 text-black/50"><span className="font-semibold text-[#1f4f45]">{evaluationInput.platform} 适配</span>　{safeAreaHint(platform.rule)}　·　开场钩子窗口 {platform.rule.hookWindowSeconds} 秒</p>}<div className="mb-4"><ShotTimingBar shots={plan.shots} target={evaluationInput.duration} stale={evaluationStale} selectedShotId={selectedShot} onSelectShot={focusShot} onRebalance={rebalanceShotDurations} /></div>{plan.shots.map((shot, index) => <ShotCard key={shot.id} shot={shot} index={index} selected={selectedShot === shot.id} onSelect={() => setSelectedShot(selectedShot === shot.id ? null : shot.id)} onChange={(field, value) => updateShot(shot.id, field, value)} onCopy={copyText} issues={promptIssues.filter((issue) => issue.shotId === shot.id)} variants={shotVariants.get(shot.id)!} onLockVariant={(variant) => applyVariantLock(shot.id, variant)} onFixIssue={applyIssueFix} onLookChange={(look) => updateShotLook(shot.id, look)} platformTag={{ hook: Boolean(platform?.hookShotIds.includes(shot.id)), cover: shot.isCoverFrame }} onPromptChange={(slot, lang, value) => updateShotPrompt(shot.id, slot, lang, value)} onMotionChange={(patch) => updateShotMotion(shot.id, patch)} onSplit={() => splitShot(shot.id)} onDuplicate={() => duplicateShot(shot.id)} onRemove={() => removeShot(shot.id)} canSplit={splitDurationInTwo(shot.duration) !== null} canAdd={plan.shots.length < MAX_SHOT_COUNT} canRemove={plan.shots.length > MIN_SHOT_COUNT} evaluationStale={dirtyShotIds.includes(shot.id)} />)}<div className="flex flex-wrap justify-end gap-3 pt-3">{evaluationStale && <button onClick={() => setTab('evaluation')} className="rounded-xl border border-black/10 bg-white px-5 py-3 text-sm font-semibold text-black/60">查看上次评测</button>}<button onClick={reevaluate} className="rounded-xl bg-[#1f4f45] px-5 py-3 text-sm font-semibold text-white">{evaluationStale ? '重新评测并查看结果 →' : '查看生成前评测 →'}</button></div></div>}
                {tab === 'evaluation' && <Evaluation plan={plan} evaluationStale={evaluationStale} onReevaluate={reevaluate} onRepair={() => recompilePlan('repair')} onRebalance={rebalanceShotDurations} targetDuration={evaluationInput.duration} lastChange={lastEvaluationChange} compileReport={lastCompileReport} onOpenResults={() => setTab('results')} />}
                {tab === 'history' && <VersionHistory versions={versions} activeVersionId={activeVersionId} onRestore={restoreVersion} />}
                {tab === 'results' && <div className="space-y-4"><GenerationReviewPanel plan={plan} workspaceId={workspaceId} reviews={generationReviews} onAdd={addGenerationReview} onUpdate={updateGenerationReview} onApplyPrompt={applyReviewPrompt} storage={saveBackend} /><FailureDiagnosisPanel shots={plan.shots} onFix={applyIssueFix} /></div>}
                {tab === 'adapters' && <PromptAdapterPanel plan={plan} onCopy={copyText} />}
              </div>
            </>
          )}
        </section>
      </div>

      {toast && <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#22211f] px-4 py-2.5 text-xs text-white shadow-xl">{toast}</div>}
    </main>
  );
}
