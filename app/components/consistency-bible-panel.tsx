'use client';

import { buildAnchorBlock, type ConsistencyBible } from '../../lib/consistency-bible';

/**
 * 一致性 Bible 编辑器。
 * 改这里等于改全片：锚点只有这一份，编译器逐字注入每一条 Prompt。
 */
export function ConsistencyBiblePanel({
  bible,
  onChange,
  onSyncAll,
  dirty,
}: {
  bible: ConsistencyBible;
  onChange: (next: ConsistencyBible) => void;
  onSyncAll: () => void;
  dirty: boolean;
}) {
  const anchorPreview = buildAnchorBlock(bible, 'zh');
  const anchorPreviewEn = buildAnchorBlock(bible, 'en');

  const field = (label: string, value: string, set: (value: string) => void, placeholder = '') => (
    <label className="block">
      <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => set(event.target.value)}
        className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
      />
    </label>
  );

  return (
    <section className="rounded-2xl border border-black/8 bg-white p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#1f4f45]">一致性 BIBLE</p>
          <h3 className="mt-1 text-base font-semibold">全片共享的实体锚点</h3>
          <p className="mt-1 max-w-lg text-[11px] leading-5 text-black/45">
            同一个实体在所有镜头里必须使用完全相同的字符串。
            锚点只存在这一份，由编译器逐字注入每一条 Prompt——
            让模型在每个镜头各写一遍，必然写出五个版本的杯子。
          </p>
        </div>
        <button
          onClick={onSyncAll}
          disabled={!dirty}
          className="rounded-xl bg-[#1f4f45] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#183f37] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {dirty ? '同步到全片 Prompt' : '已与全片同步'}
        </button>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {field('空间锚点', bible.space.anchorDescription, (value) =>
          onChange({ ...bible, space: { ...bible.space, anchorDescription: value } }),
          '例：临街转角的新中式咖啡店，深胡桃木吧台在画面左侧')}
        {field('空间锚点 · 英文', bible.space.anchorDescriptionEn, (value) =>
          onChange({ ...bible, space: { ...bible.space, anchorDescriptionEn: value } }),
          'e.g. a corner tea-house-style coffee bar with a dark walnut counter on the left')}
      </div>

      <label className="mt-3 block">
        <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">固定标志物 · 逗号分隔</span>
        <input
          value={bible.space.keyLandmarks.join('，')}
          placeholder="例：木格窗，吊灯，一排陶罐"
          onChange={(event) =>
            onChange({
              ...bible,
              space: {
                ...bible.space,
                keyLandmarks: event.target.value.split(/[，,]/).map((item) => item.trim()).filter(Boolean).slice(0, 6),
              },
            })
          }
          className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-xs outline-none focus:border-[#1f4f45]/50"
        />
      </label>

      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {(['primary', 'secondary', 'accent'] as const).map((key) => (
          <label key={key} className="block">
            <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">
              {key === 'primary' ? '主色' : key === 'secondary' ? '辅色' : '强调色'}
            </span>
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-black/10 bg-white px-2 py-1.5">
              <span
                className="h-5 w-5 shrink-0 rounded border border-black/10"
                style={{ background: bible.palette[key] || 'transparent' }}
              />
              <input
                value={bible.palette[key]}
                placeholder="#f3ece1"
                onChange={(event) =>
                  onChange({ ...bible, palette: { ...bible.palette, [key]: event.target.value } })
                }
                className="w-full bg-transparent font-mono text-xs outline-none"
              />
            </div>
          </label>
        ))}
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {field('光线规则', bible.lightingRule, (value) => onChange({ ...bible, lightingRule: value }))}
        {field('光线规则 · 英文', bible.lightingRuleEn, (value) => onChange({ ...bible, lightingRuleEn: value }))}
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_10rem]">
        {field('镜头设定 · 逗号分隔', bible.lensSet.join(', '), (value) =>
          onChange({
            ...bible,
            lensSet: value.split(/[，,]/).map((item) => item.trim()).filter(Boolean).slice(0, 6),
          }))}
        <label className="block">
          <span className="text-[10px] uppercase tracking-[0.1em] text-black/35">随机种子 · 可选</span>
          <input
            value={bible.seed ?? ''}
            placeholder="模型支持时填"
            inputMode="numeric"
            onChange={(event) => {
              const raw = event.target.value.trim();
              const parsed = Number.parseInt(raw, 10);
              onChange({ ...bible, seed: raw === '' || Number.isNaN(parsed) ? null : parsed });
            }}
            className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#1f4f45]/50"
          />
        </label>
      </div>

      {(bible.characters.length > 0 || bible.props.length > 0) && (
        <div className="mt-4 space-y-2">
          <p className="text-[10px] uppercase tracking-[0.1em] text-black/35">来自参考素材的人物与道具锚点</p>
          {[...bible.characters, ...bible.props].map((anchor) => (
            <div key={anchor.id} className="rounded-xl border border-black/8 bg-[#faf9f6] p-3">
              <p className="text-xs font-semibold">{anchor.label}</p>
              <textarea
                value={anchor.anchorDescription}
                onChange={(event) => {
                  const next = (list: typeof bible.characters) =>
                    list.map((item) =>
                      item.id === anchor.id ? { ...item, anchorDescription: event.target.value } : item,
                    );
                  onChange({ ...bible, characters: next(bible.characters), props: next(bible.props) });
                }}
                className="mt-1.5 min-h-14 w-full resize-y bg-transparent text-[11px] leading-5 text-black/55 outline-none"
              />
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 rounded-xl bg-[#f5f4ef] p-3">
        <p className="text-[10px] uppercase tracking-[0.1em] text-black/35">逐字注入每条 Prompt 的文本</p>
        <p className="mt-1.5 font-mono text-[11px] leading-5 text-black/55">
          {anchorPreview || '锚点为空，暂时不会往 Prompt 里注入任何内容。'}
        </p>
        {anchorPreviewEn && (
          <p className="mt-2 border-t border-black/8 pt-2 font-mono text-[11px] leading-5 text-black/45">
            {anchorPreviewEn}
          </p>
        )}
      </div>
    </section>
  );
}
