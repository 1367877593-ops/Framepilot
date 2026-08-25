'use client';

import { useMemo, useState } from 'react';
import type { DirectorInput } from '../../lib/storyboard';
import {
  platformFit,
  suggestStyleDirections,
  type StyleDirection,
} from '../../lib/style-directions';

export type StyleChoice = { id: string; keywords: string[] };

/** 色卡缩略图：用色板本身排出来，不调用任何图像模型，所以这一步是零成本的。 */
function Swatch({ colors, active }: { colors: string[]; active: boolean }) {
  return (
    <svg viewBox="0 0 120 14" preserveAspectRatio="none" className="h-3.5 w-full rounded" aria-hidden="true">
      {colors.map((color, index) => (
        <rect
          key={color + index}
          x={(120 / colors.length) * index}
          y={0}
          width={120 / colors.length}
          height={14}
          fill={color}
        />
      ))}
      {active && <rect x={0.75} y={0.75} width={118.5} height={12.5} fill="none" stroke="#1f4f45" strokeWidth={1.5} />}
    </svg>
  );
}

export function StyleDirectionPicker({
  input,
  choice,
  onChoose,
  onSkip,
  disabled,
}: {
  input: DirectorInput;
  choice: StyleChoice | null;
  onChoose: (choice: StyleChoice | null) => void;
  onSkip: () => void;
  disabled: boolean;
}) {
  const [excluded, setExcluded] = useState<string[]>([]);
  const directions = useMemo(
    () => suggestStyleDirections(input, excluded),
    [input, excluded],
  );

  const selected = directions.find((direction) => direction.id === choice?.id) ?? null;
  const others = directions.filter((direction) => direction.id !== choice?.id);

  const pick = (direction: StyleDirection) => {
    onChoose({ id: direction.id, keywords: [...direction.keywords] });
  };

  const toggleKeyword = (keyword: string) => {
    if (!choice) return;
    const has = choice.keywords.includes(keyword);
    onChoose({
      ...choice,
      keywords: has
        ? choice.keywords.filter((item) => item !== keyword)
        : [...choice.keywords, keyword],
    });
  };

  const reroll = () => {
    // 把用户否定过的这一批当成负样本排除掉，而不是随机重抽。
    setExcluded((current) => [...new Set([...current, ...directions.map((item) => item.id)])]);
    onChoose(null);
  };

  return (
    <section className="rounded-[22px] border border-black/8 bg-white p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#1f4f45]">风格预选</p>
          <h3 className="mt-1 text-base font-semibold">先选一个方向，再拆分镜</h3>
          <p className="mt-1 max-w-lg text-xs leading-5 text-black/45">
            冷调极简的安静、暖调胶片的安静、水墨留白的安静，是三个完全不同的方向。
            在这里选定，比生成之后再烧额度试错便宜得多。
          </p>
        </div>
        <span className="rounded-full border border-[#1f4f45]/15 bg-[#edf3ef] px-3 py-1.5 text-[11px] text-[#1f4f45]">
          不消耗额度
        </span>
      </div>

      <div className="mt-4 grid gap-2.5">
        {directions.map((direction) => {
          const active = direction.id === choice?.id;
          return (
            <button
              key={direction.id}
              type="button"
              onClick={() => pick(direction)}
              disabled={disabled}
              className={`rounded-xl border p-2.5 text-left transition disabled:opacity-50 ${
                active
                  ? 'border-[#1f4f45]/50 bg-[#f4f8f6] shadow-[0_10px_26px_rgba(31,79,69,.10)]'
                  : 'border-black/10 bg-white hover:border-black/25'
              }`}
            >
              <Swatch colors={direction.swatch} active={active} />
              <div className="mt-2 flex items-baseline gap-2">
                <p className="text-[13px] font-semibold">{direction.name}</p>
                {active && <span className="text-[10px] text-[#1f4f45]">已选</span>}
              </div>
              <p className="mt-1 text-[11px] leading-5 text-black/45">{direction.positioning}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {direction.keywords.slice(0, 3).map((keyword) => (
                  <span key={keyword} className="rounded bg-[#f2eee5] px-1.5 py-0.5 text-[10px] leading-4 text-black/50">
                    {keyword}
                  </span>
                ))}
                {direction.keywords.length > 3 && (
                  <span className="px-0.5 py-0.5 text-[10px] leading-4 text-black/30">
                    +{direction.keywords.length - 3}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[10px] leading-4 text-black/35">{platformFit(direction, input)}</p>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="mt-4 rounded-2xl border border-[#1f4f45]/15 bg-[#f7faf8] p-4">
          <p className="text-xs font-semibold text-[#1f4f45]">
            已选「{selected.name}」· 这些关键词会写进全片视觉圣经
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {selected.keywords.map((keyword) => {
              const on = choice!.keywords.includes(keyword);
              return (
                <button
                  key={keyword}
                  type="button"
                  onClick={() => toggleKeyword(keyword)}
                  className={`rounded-lg border px-2 py-1 text-[11px] transition ${
                    on
                      ? 'border-[#1f4f45]/40 bg-[#1f4f45] text-white'
                      : 'border-black/12 bg-white text-black/35 line-through'
                  }`}
                >
                  {keyword}
                </button>
              );
            })}
          </div>

          {others.length > 0 && (
            <>
              <p className="mt-3.5 text-[11px] text-black/40">
                想混合？从另外两个方向里挑关键词加进来
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {others.flatMap((direction) =>
                  direction.keywords.map((keyword) => {
                    const on = choice!.keywords.includes(keyword);
                    return (
                      <button
                        key={`${direction.id}-${keyword}`}
                        type="button"
                        onClick={() => toggleKeyword(keyword)}
                        className={`rounded-lg border px-2 py-1 text-[11px] transition ${
                          on
                            ? 'border-[#c4663d]/40 bg-[#c4663d] text-white'
                            : 'border-black/12 bg-white text-black/45 hover:border-black/30'
                        }`}
                      >
                        {keyword}
                      </button>
                    );
                  }),
                )}
              </div>
            </>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={reroll}
          disabled={disabled}
          className="rounded-xl border border-black/10 bg-white px-4 py-2.5 text-xs font-semibold text-black/55 transition hover:border-black/25 disabled:opacity-50"
        >
          都不是，换一批
        </button>
        <button
          type="button"
          onClick={() => { onChoose(null); onSkip(); }}
          disabled={disabled}
          className="rounded-xl px-3 py-2.5 text-xs text-black/40 transition hover:text-black disabled:opacity-50"
        >
          跳过，让 Agent 自己定
        </button>
        {excluded.length > 0 && (
          <span className="text-[10px] text-black/30">
            已排除 {excluded.length} 个方向，不会再出现
          </span>
        )}
      </div>
    </section>
  );
}
