'use client';

import { useState } from 'react';
import type { Issue } from '../../lib/issues';
import { estimateTokens } from '../../lib/prompt-compiler';
import { expandTerm, findVagueTerms } from '../../lib/prompt-lint';
import type { ShotVariant } from '../../lib/shot-variants';
import { emptyLook, type Shot, type ShotLook, type ShotMotion } from '../../lib/storyboard';
import {
  CAMERA_AMPLITUDES,
  CAMERA_MOVES,
  CAMERA_SPEEDS,
  amplitudeTerms,
  cameraTerms,
  speedTerms,
} from '../../lib/taxonomy';

type PromptSlot = 'image' | 'video' | 'negative';
type Lang = 'en' | 'zh';

const slotMeta: Record<PromptSlot, { label: string; hint: string; accent: string }> = {
  image: { label: '图片 Prompt · 静态首帧', hint: '只描述这一帧长什么样', accent: '#1f4f45' },
  video: { label: '视频 Prompt · 动态语义', hint: '运镜、主体动作、时间演进', accent: '#c4663d' },
  negative: { label: '负面约束', hint: '明确禁止出现的失败项', accent: '#8c2929' },
};

function IssueList({ issues, onFix }: { issues: Issue[]; onFix: (issue: Issue) => void }) {
  if (issues.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1.5">
      {issues.map((issue) => (
        <li
          key={`${issue.code}-${issue.field}`}
          className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl px-3 py-2 text-[11px] leading-5 ${
            issue.level === 'error'
              ? 'bg-[#f8dddd] text-[#8c2929]'
              : 'bg-[#fff0e7] text-[#8f4528]'
          }`}
        >
          <span className="font-semibold">{issue.level === 'error' ? '拦截' : '提示'}</span>
          <span className="opacity-40">·</span>
          <span className="min-w-0 flex-1">{issue.message}</span>
          {issue.autoFix && issue.autoFix.action !== 'expand-vague-term' && (
            <button
              onClick={() => onFix(issue)}
              className="shrink-0 rounded-lg border border-current/30 bg-white/70 px-2 py-1 text-[10px] font-semibold transition hover:bg-white"
            >
              {issue.autoFix.label}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function BilingualPromptPanel({
  shot,
  issues,
  variants,
  onCopy,
  onPromptChange,
  onMotionChange,
  onLockVariant,
  onFixIssue,
  onLookChange,
}: {
  shot: Shot;
  issues: Issue[];
  variants: [ShotVariant, ShotVariant];
  onCopy: (value: string, label: string) => void;
  onPromptChange: (slot: PromptSlot, lang: Lang, value: string) => void;
  onMotionChange: (patch: Partial<ShotMotion>) => void;
  onLockVariant: (variant: ShotVariant) => void;
  onFixIssue: (issue: Issue) => void;
  onLookChange: (look: ShotLook | null) => void;
}) {
  // 海外视频模型的训练语料以英文为主，指令遵循度更高，所以英文是默认主版。
  const [lang, setLang] = useState<Lang>('en');
  // 结构化编辑是主路径，纯文本是逃生舱：直接改文本不会回写结构化字段。
  const [mode, setMode] = useState<'fields' | 'text'>('fields');
  const motion = shot.motion;
  const look = shot.look;

  const box = (slot: PromptSlot) => {
    const meta = slotMeta[slot];
    const value = shot.prompts[slot][lang];
    const vague = findVagueTerms(value);
    return (
      <div key={slot} className="rounded-2xl border border-black/8 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold" style={{ color: meta.accent }}>{meta.label}</p>
            <p className="mt-0.5 text-[10px] text-black/35">{meta.hint}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[10px] text-black/30">约 {estimateTokens(value)} token</span>
            <button
              onClick={() => onCopy(value, `${meta.label}（${lang === 'en' ? 'EN' : '中文'}）`)}
              disabled={value.length === 0}
              className="rounded-lg border border-black/10 px-2.5 py-1 text-[11px] text-black/50 transition hover:border-black/25 hover:text-black disabled:opacity-30"
            >
              复制 {lang === 'en' ? 'EN' : '中文'}
            </button>
          </div>
        </div>
        {vague.length > 0 && (
          <div className="mt-2.5 rounded-xl bg-[#fff0e7] px-3 py-2">
            <p className="text-[10px] text-[#8f4528]">命中泛化评价词，点一下就地展开成可执行描述</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {vague.map(({ term, matched }) => (
                <button
                  key={term.code}
                  onClick={() => onPromptChange(slot, lang, expandTerm(value, term.code, lang))}
                  title={term.why}
                  className="rounded-md border border-[#c4663d]/35 bg-white px-1.5 py-0.5 text-[11px] text-[#a44d28] transition hover:bg-[#c4663d] hover:text-white"
                >
                  {matched} →
                </button>
              ))}
            </div>
          </div>
        )}
        {value.length === 0 ? (
          <p className="mt-3 rounded-lg bg-black/[0.03] px-3 py-4 text-center text-[11px] text-black/30">
            当前模型预设不使用负面 Prompt
          </p>
        ) : (
          <textarea
            value={value}
            readOnly={mode === 'fields'}
            onChange={(event) => onPromptChange(slot, lang, event.target.value)}
            className={`mt-3 min-h-32 w-full resize-y bg-transparent text-xs leading-6 outline-none ${
              mode === 'fields' ? 'cursor-default text-black/45' : 'text-black/70'
            }`}
          />
        )}
      </div>
    );
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-black/10 bg-white p-1">
          {(['en', 'zh'] as const).map((item) => (
            <button
              key={item}
              onClick={() => setLang(item)}
              className={`rounded-lg px-3.5 py-1.5 text-[11px] font-semibold transition ${
                lang === item ? 'bg-[#1f4f45] text-white' : 'text-black/45 hover:text-black'
              }`}
            >
              {item === 'en' ? 'EN · 主版' : '中文 · 镜像版'}
            </button>
          ))}
        </div>
        <p className="text-[10px] leading-4 text-black/35">
          {lang === 'en'
            ? '海外模型（Veo / Runway / Sora）用这一版'
            : '国内模型（可灵 / 即梦 / 海螺）用这一版。两版同源编译，不是互相机翻。'}
        </p>
      </div>

      <div className="mt-4 rounded-2xl border border-black/8 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs font-semibold text-[#1f4f45]">这个镜头的两种拍法</p>
          <p className="text-[10px] text-black/35">
            {shot.lockedVariant ? `已锁定变体 ${shot.lockedVariant}，再点一次可退回原始` : '未锁定，当前用的是原始方案'}
          </p>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {variants.map((variant) => {
            const locked = shot.lockedVariant === variant.id;
            return (
              <div
                key={variant.id}
                className={`rounded-xl border p-3 transition ${
                  locked ? 'border-[#1f4f45]/45 bg-[#f4f8f6]' : 'border-black/10 bg-[#fbfaf7]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-[#1f4f45] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {variant.id}
                  </span>
                  <span className="text-xs font-semibold">{variant.label}</span>
                  <span
                    className={`ml-auto rounded-full px-2 py-0.5 text-[10px] ${
                      variant.riskLevel === '高'
                        ? 'bg-[#f8dddd] text-[#8c2929]'
                        : variant.riskLevel === '中'
                          ? 'bg-[#fff0e7] text-[#a44d28]'
                          : 'bg-[#edf3ef] text-[#1f4f45]'
                    }`}
                  >
                    {variant.riskLevel}风险
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-5 text-black/50">{variant.whyDifferent}</p>
                <p className="mt-1.5 text-[10px] text-black/35">
                  运镜 {cameraTerms[variant.shot.motion.camera].label} ·{' '}
                  {amplitudeTerms[variant.shot.motion.cameraAmplitude].label}幅度
                </p>
                <button
                  onClick={() => onLockVariant(variant)}
                  className={`mt-2.5 w-full rounded-lg px-3 py-2 text-[11px] font-semibold transition ${
                    locked
                      ? 'bg-[#1f4f45] text-white'
                      : 'border border-black/12 bg-white text-black/55 hover:border-black/30'
                  }`}
                >
                  {locked ? '已锁定 · 点击退回原始' : `锁定变体 ${variant.id}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-black/8 bg-white p-4">
        <p className="text-xs font-semibold text-[#1f4f45]">动态语义 · 改这里会重新编译两版 Prompt</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">运镜</span>
            <select
              value={motion.camera}
              onChange={(event) => onMotionChange({ camera: event.target.value as ShotMotion['camera'] })}
              className="mt-1 w-full rounded-lg border border-black/10 bg-white px-2.5 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
            >
              {CAMERA_MOVES.map((move) => (
                <option key={move} value={move}>{cameraTerms[move].label} · {cameraTerms[move].zh}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">速度</span>
            <select
              value={motion.cameraSpeed}
              onChange={(event) => onMotionChange({ cameraSpeed: event.target.value as ShotMotion['cameraSpeed'] })}
              className="mt-1 w-full rounded-lg border border-black/10 bg-white px-2.5 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
            >
              {CAMERA_SPEEDS.map((speed) => (
                <option key={speed} value={speed}>{speedTerms[speed].label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">幅度</span>
            <select
              value={motion.cameraAmplitude}
              onChange={(event) => onMotionChange({ cameraAmplitude: event.target.value as ShotMotion['cameraAmplitude'] })}
              className="mt-1 w-full rounded-lg border border-black/10 bg-white px-2.5 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
            >
              {CAMERA_AMPLITUDES.map((amplitude) => (
                <option key={amplitude} value={amplitude}>{amplitudeTerms[amplitude].label}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="mt-3 block">
          <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">主体动作 · 只写一个核心动作</span>
          <input
            value={motion.subjectAction}
            onChange={(event) => onMotionChange({ subjectAction: event.target.value })}
            className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
          />
        </label>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">起点状态</span>
            <input
              value={motion.temporalArc.start}
              onChange={(event) =>
                onMotionChange({ temporalArc: { ...motion.temporalArc, start: event.target.value } })
              }
              className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
            />
          </label>
          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">终点状态</span>
            <input
              value={motion.temporalArc.end}
              onChange={(event) =>
                onMotionChange({ temporalArc: { ...motion.temporalArc, end: event.target.value } })
              }
              className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
            />
          </label>
        </div>
        {motion.ambientMotion.length > 0 && (
          <p className="mt-3 text-[11px] leading-5 text-black/40">
            环境动态：{motion.ambientMotion.join('、')}
          </p>
        )}
        <IssueList issues={issues} onFix={onFixIssue} />
      </div>

      <div className="mt-4 rounded-2xl border border-black/8 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs font-semibold text-[#1f4f45]">视觉字段块</p>
          <button
            onClick={() => onLookChange(look ? null : emptyLook())}
            className="text-[11px] text-black/45 underline-offset-2 transition hover:text-black hover:underline"
          >
            {look ? '恢复继承全片' : '覆盖此镜'}
          </button>
        </div>
        {look ? (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {([
              ['光线', 'lighting', 'lightingEn'],
              ['色彩', 'palette', 'paletteEn'],
              ['质感', 'texture', 'textureEn'],
            ] as const).map(([label, zhKey, enKey]) => (
              <div key={zhKey} className="grid gap-1.5">
                <label className="block">
                  <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">{label}</span>
                  <input
                    value={look[zhKey]}
                    placeholder="留空则继承全片"
                    onChange={(event) => onLookChange({ ...look, [zhKey]: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
                  />
                </label>
                <input
                  value={look[enKey]}
                  placeholder={`${label} · English`}
                  onChange={(event) => onLookChange({ ...look, [enKey]: event.target.value })}
                  className="w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
                />
              </div>
            ))}
            <label className="block md:col-span-2">
              <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">镜头设定 · 逗号分隔</span>
              <input
                value={look.lensSet.join(', ')}
                placeholder="留空则继承全片，例：85mm, f/1.4, 24fps"
                onChange={(event) =>
                  onLookChange({
                    ...look,
                    lensSet: event.target.value.split(/[，,]/).map((item) => item.trim()).filter(Boolean).slice(0, 6),
                  })
                }
                className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
              />
            </label>
          </div>
        ) : (
          <p className="mt-2 text-[11px] leading-5 text-black/40">
            光线、色彩、质感与镜头设定继承全片视觉圣经。这个镜头需要例外时再覆盖——
            覆盖只对填了的字段生效，留空的仍然继承。
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center gap-2">
        <div className="inline-flex rounded-lg border border-black/10 bg-white p-0.5">
          {([['fields', '结构化'], ['text', '纯文本']] as const).map(([value, label]) => (
            <button
              key={value}
              onClick={() => setMode(value)}
              className={`rounded-md px-2.5 py-1 text-[11px] transition ${
                mode === value ? 'bg-[#f2eee5] font-semibold text-black/70' : 'text-black/40 hover:text-black'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-[10px] leading-4 text-black/35">
          {mode === 'fields'
            ? '改上面的字段块，两版 Prompt 立刻重新编译'
            : '直接改 Prompt 文本是逃生舱，不会回写结构化字段'}
        </p>
      </div>

      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        {box('image')}
        {box('video')}
      </div>
      <div className="mt-4">{box('negative')}</div>
    </div>
  );
}
