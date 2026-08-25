'use client';

import { useState } from 'react';
import type { Issue } from '../../lib/issues';
import { estimateTokens } from '../../lib/prompt-compiler';
import type { Shot, ShotMotion } from '../../lib/storyboard';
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

function IssueList({ issues }: { issues: Issue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1.5">
      {issues.map((issue) => (
        <li
          key={`${issue.code}-${issue.field}`}
          className={`rounded-xl px-3 py-2 text-[11px] leading-5 ${
            issue.level === 'error'
              ? 'bg-[#f8dddd] text-[#8c2929]'
              : 'bg-[#fff0e7] text-[#8f4528]'
          }`}
        >
          <span className="font-semibold">{issue.level === 'error' ? '拦截' : '提示'}</span>
          <span className="mx-1.5 opacity-40">·</span>
          {issue.message}
        </li>
      ))}
    </ul>
  );
}

export function BilingualPromptPanel({
  shot,
  issues,
  onCopy,
  onPromptChange,
  onMotionChange,
}: {
  shot: Shot;
  issues: Issue[];
  onCopy: (value: string, label: string) => void;
  onPromptChange: (slot: PromptSlot, lang: Lang, value: string) => void;
  onMotionChange: (patch: Partial<ShotMotion>) => void;
}) {
  // 海外视频模型的训练语料以英文为主，指令遵循度更高，所以英文是默认主版。
  const [lang, setLang] = useState<Lang>('en');
  const motion = shot.motion;

  const box = (slot: PromptSlot) => {
    const meta = slotMeta[slot];
    const value = shot.prompts[slot][lang];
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
        {value.length === 0 ? (
          <p className="mt-3 rounded-lg bg-black/[0.03] px-3 py-4 text-center text-[11px] text-black/30">
            当前模型预设不使用负面 Prompt
          </p>
        ) : (
          <textarea
            value={value}
            onChange={(event) => onPromptChange(slot, lang, event.target.value)}
            className="mt-3 min-h-32 w-full resize-y bg-transparent text-xs leading-6 text-black/60 outline-none"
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
        <IssueList issues={issues} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {box('image')}
        {box('video')}
      </div>
      <div className="mt-4">{box('negative')}</div>
      <p className="mt-2 text-[10px] leading-4 text-black/30">
        直接改 Prompt 文本是逃生舱，不会回写结构化字段；改上面的动态语义才会重新编译两个语言版本。
      </p>
    </div>
  );
}
