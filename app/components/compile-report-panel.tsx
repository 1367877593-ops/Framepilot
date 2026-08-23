'use client';

import { useMemo, useState } from 'react';
import type { CompilePatch, CompileReport } from '../../lib/compile-director-plan';

function groupPatches(patches: CompilePatch[]) {
  const groups = new Map<string, CompilePatch[]>();
  for (const patch of patches) {
    groups.set(patch.scope, [...(groups.get(patch.scope) ?? []), patch]);
  }
  return [...groups.entries()];
}

function autonomyTone(rate: number) {
  if (rate >= 85) return 'bg-[#dfece5] text-[#1f4f45]';
  if (rate >= 60) return 'bg-[#fff0e7] text-[#a44d28]';
  return 'bg-[#f8dddd] text-[#8c2929]';
}

export function CompileReportPanel({ report }: { report: CompileReport }) {
  const [open, setOpen] = useState(false);
  const fixes = useMemo(
    () => report.patches.filter((patch) => patch.kind === 'fix'),
    [report.patches],
  );
  const references = useMemo(
    () => report.patches.filter((patch) => patch.kind === 'reference'),
    [report.patches],
  );
  const gain = report.compiledScore - report.rawScore;
  const engineLabel = report.engine === 'ai' ? '模型' : '离线引擎';

  return (
    <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#c4663d]">Compile transparency</p>
          <h3 className="mt-1 text-lg font-semibold">编译层补了多少</h3>
          <p className="mt-1.5 max-w-xl text-xs leading-5 text-black/45">
            同一份方案评两次：编译前反映{engineLabel}自身水平，编译后是交付给你的结果。中间的差值全部由下面这些机械补齐动作产生。
          </p>
        </div>
        <span className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${autonomyTone(report.autonomyRate)}`}>
          {engineLabel}自主达标率 {report.autonomyRate}%
        </span>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-[#faf9f6] p-4">
          <p className="text-[11px] font-semibold text-black/35">编译前 · {engineLabel}原始分</p>
          <strong className="mt-1.5 block text-2xl text-black/70">{report.rawScore}</strong>
        </div>
        <div className="rounded-2xl bg-[#edf3ef] p-4">
          <p className="text-[11px] font-semibold text-[#1f4f45]/60">编译后 · 交付分</p>
          <strong className="mt-1.5 block text-2xl text-[#1f4f45]">{report.compiledScore}</strong>
        </div>
        <div className="rounded-2xl bg-[#fff8f3] p-4">
          <p className="text-[11px] font-semibold text-[#a44d28]/70">系统兜底</p>
          <strong className="mt-1.5 block text-2xl text-[#c4663d]">
            {gain > 0 ? `+${gain}` : gain}
          </strong>
          <p className="mt-1 text-[10px] text-black/38">
            {report.checkpointTotal - report.checkpointPassed} / {report.checkpointTotal} 项机械约束由系统补齐
          </p>
        </div>
      </div>

      {fixes.length === 0 ? (
        <p className="mt-4 rounded-xl bg-[#edf3ef] px-4 py-3 text-xs leading-5 text-[#1f4f45]">
          本轮 {report.checkpointTotal} 项机械约束全部由{engineLabel}自行满足，编译层没有做任何补齐。
        </p>
      ) : (
        <>
          <button
            onClick={() => setOpen((current) => !current)}
            aria-expanded={open}
            className="mt-4 w-full rounded-xl border border-black/10 bg-[#faf9f6] px-4 py-3 text-left text-xs font-semibold text-black/60 transition hover:border-black/20"
          >
            {open ? '收起' : '展开'}这 {fixes.length} 处补齐明细
            <span className="float-right text-black/30">{open ? '−' : '+'}</span>
          </button>
          {open && (
            <div className="mt-3 space-y-3">
              {groupPatches(fixes).map(([scope, items]) => (
                <div key={scope} className="rounded-2xl bg-[#faf9f6] p-4">
                  <p className="text-xs font-semibold text-[#1f4f45]">{scope}</p>
                  <ul className="mt-2 space-y-1.5">
                    {items.map((patch, index) => (
                      <li key={`${patch.field}-${index}`} className="text-[11px] leading-5 text-black/50">
                        <span className="mr-2 rounded bg-white px-1.5 py-0.5 text-[10px] text-black/40">{patch.field}</span>
                        {patch.reason} → {patch.change}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {references.length > 0 && (
        <p className="mt-3 text-[11px] leading-5 text-black/38">
          另有 {references.length} 处由你启用的参考素材规则注入，不计入{engineLabel}自主达标率。
        </p>
      )}
    </section>
  );
}
