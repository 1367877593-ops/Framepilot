'use client';

import { useState } from 'react';
import { KNOWN_SYMPTOM_HINTS, diagnoseFailure } from '../../lib/failure-diagnosis';
import type { Issue } from '../../lib/issues';
import type { Shot } from '../../lib/storyboard';

/**
 * 失败回流。
 * 用户拿到崩掉的结果，这里给的是「改哪个字段」，不是重新生成一整套。
 */
export function FailureDiagnosisPanel({
  shots,
  onFix,
}: {
  shots: Shot[];
  onFix: (issue: Issue) => void;
}) {
  const [shotId, setShotId] = useState(shots[0]?.id ?? '');
  const [description, setDescription] = useState('');
  const [issues, setIssues] = useState<Issue[] | null>(null);

  const shot = shots.find((item) => item.id === shotId) ?? shots[0];

  const run = () => {
    if (!shot) return;
    setIssues(diagnoseFailure(description, shot));
  };

  return (
    <section className="rounded-[22px] border border-black/8 bg-white p-4 md:p-5">
      <p className="text-xs font-semibold text-[#c4663d]">生成结果不满意</p>
      <h3 className="mt-1 text-base font-semibold">说说哪里不对，我给定向修改</h3>
      <p className="mt-1 max-w-xl text-[11px] leading-5 text-black/45">
        不重新生成一整套方案。描述崩在哪里，系统对照已知失败模式定位到具体字段，
        改完只重编译这一个镜头的两版 Prompt。
      </p>

      <div className="mt-4 grid gap-3 md:grid-cols-[12rem_minmax(0,1fr)]">
        <label className="block">
          <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">哪个镜头</span>
          <select
            value={shotId}
            onChange={(event) => { setShotId(event.target.value); setIssues(null); }}
            className="mt-1 w-full rounded-lg border border-black/10 bg-white px-2.5 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
          >
            {shots.map((item, index) => (
              <option key={item.id} value={item.id}>
                {String(index + 1).padStart(2, '0')}｜{item.title}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">哪里不对</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="例：手指糊成一团，而且背景一直在变"
            className="mt-1 min-h-20 w-full resize-y rounded-lg border border-black/10 bg-white px-3 py-2 text-xs leading-6 outline-none focus:border-[#1f4f45]/50"
          />
        </label>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {KNOWN_SYMPTOM_HINTS.map((hint) => (
          <button
            key={hint}
            onClick={() => { setDescription((current) => current ? `${current}，${hint}` : hint); setIssues(null); }}
            className="rounded-md border border-black/10 bg-white px-2 py-0.5 text-[10px] text-black/45 transition hover:border-black/30 hover:text-black"
          >
            {hint}
          </button>
        ))}
      </div>

      <button
        onClick={run}
        disabled={!description.trim() || !shot}
        className="mt-3 rounded-xl bg-[#c4663d] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#a95131] disabled:cursor-not-allowed disabled:opacity-40"
      >
        定位到具体字段
      </button>

      {issues && (
        <ul className="mt-4 space-y-2">
          {issues.map((issue) => (
            <li
              key={issue.code}
              className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-3 py-2.5 text-[11px] leading-5 ${
                issue.level === 'info' ? 'bg-[#f5f4ef] text-black/55' : 'bg-[#fff0e7] text-[#8f4528]'
              }`}
            >
              {issue.level !== 'info' && (
                <span className="rounded bg-white/70 px-1.5 py-0.5 font-mono text-[10px]">{issue.field}</span>
              )}
              <span className="min-w-0 flex-1">{issue.message}</span>
              {issue.autoFix && (
                <button
                  onClick={() => onFix(issue)}
                  className="shrink-0 rounded-lg border border-current/30 bg-white/80 px-2.5 py-1 text-[10px] font-semibold transition hover:bg-white"
                >
                  {issue.autoFix.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
