'use client';

import { useRef, useState } from 'react';
import {
  referenceRoleLabels,
  type ReferenceAsset,
  type ReferenceRole,
} from '../../lib/reference-library';
import type { UploadedAsset } from '../../lib/generation-review';
import { REFERENCE_ASSET_ACCEPT } from '../../lib/asset-types';
import { deleteLocalAsset, isLocalAssetKey, saveLocalAsset } from '../../lib/local-asset-store';
import { AssetPreview } from './asset-preview';

export function ReferenceLibraryPanel({
  workspaceId,
  references,
  storage,
  hasPlan,
  onAdd,
  onToggle,
  onRemove,
  onApply,
}: {
  workspaceId: string | null;
  references: ReferenceAsset[];
  storage: 'cloud' | 'browser';
  hasPlan: boolean;
  onAdd: (reference: ReferenceAsset) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onRemove: (id: string) => void;
  onApply: () => void;
}) {
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<ReferenceRole>('product');
  const [description, setDescription] = useState('');
  const [locksText, setLocksText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const enabledCount = references.filter((reference) => reference.enabled).length;
  const locks = locksText
    .split(/[，,；;、\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 6);

  const upload = async () => {
    if (!workspaceId || !file || !label.trim() || description.trim().length < 4 || locks.length === 0) return;
    setUploading(true);
    setError('');
    const id = crypto.randomUUID();
    try {
      let asset: UploadedAsset;
      if (storage === 'browser') {
        asset = await saveLocalAsset({ file, workspaceId, scope: 'reference' });
      } else {
        const formData = new FormData();
        formData.set('file', file);
        formData.set('workspaceId', workspaceId);
        formData.set('referenceId', id);
        const response = await fetch('/api/references', { method: 'POST', body: formData });
        const data = (await response.json()) as { asset?: UploadedAsset; error?: string };
        if (!response.ok || !data.asset) throw new Error(data.error ?? '参考图上传失败。');
        asset = data.asset;
      }

      onAdd({
        id,
        createdAt: new Intl.DateTimeFormat('zh-CN', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date()),
        label: label.trim(),
        role,
        description: description.trim(),
        locks,
        enabled: enabledCount < 4,
        asset,
      });
      setLabel('');
      setDescription('');
      setLocksText('');
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '参考图上传失败。');
    } finally {
      setUploading(false);
    }
  };

  const remove = async (reference: ReferenceAsset) => {
    if (!workspaceId || !window.confirm(`确认删除参考素材“${reference.label}”？删除后无法从素材库恢复。`)) return;
    setDeletingId(reference.id);
    setError('');
    try {
      if (isLocalAssetKey(reference.asset.key)) {
        await deleteLocalAsset(reference.asset.key);
      } else {
        const response = await fetch('/api/references', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ workspaceId, key: reference.asset.key }),
        });
        const data = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(data.error ?? '参考素材删除失败。');
      }
      onRemove(reference.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '参考素材删除失败。');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6 p-5 md:p-8">
      <section className="rounded-[22px] bg-[#22211f] p-6 text-white md:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#dda07c]">Reference consistency</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
          <div>
            <h2 className="text-2xl font-semibold">参考素材与一致性库</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/50">保存角色、商品、场景与风格参考图，并把你确认的不可变化特征继承到全部镜头。参考图用于后续在即梦、可灵或 Runway 中配合 Prompt 上传。</p>
          </div>
          <div className="flex gap-3 text-center">
            <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3"><strong className="block text-xl">{references.length}/12</strong><span className="text-[10px] text-white/40">素材数量</span></div>
            <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3"><strong className="block text-xl">{enabledCount}</strong><span className="text-[10px] text-white/40">当前启用</span></div>
          </div>
        </div>
      </section>

      <section className="rounded-[22px] border border-black/8 bg-white p-5 md:p-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#1f4f45]">Add reference</p><h3 className="mt-1 text-lg font-semibold">添加一份可复用参考图</h3></div>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <label><span className="mb-2 block text-[11px] font-semibold text-black/40">素材名称</span><input value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)} placeholder="例：红色保温杯正面" className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
          <label><span className="mb-2 block text-[11px] font-semibold text-black/40">参考类型</span><select value={role} onChange={(event) => setRole(event.target.value as ReferenceRole)} className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50">{Object.entries(referenceRoleLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
          <label className="xl:col-span-2"><span className="mb-2 block text-[11px] font-semibold text-black/40">参考图描述</span><input value={description} maxLength={180} onChange={(event) => setDescription(event.target.value)} placeholder="例：哑光砖红杯身，黑色圆形杯盖，无品牌文字" className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
          <label><span className="mb-2 block text-[11px] font-semibold text-black/40">参考图 · 最大 10MB</span><input ref={fileInputRef} type="file" disabled={references.length >= 12} accept={REFERENCE_ASSET_ACCEPT} onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="block w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-45 file:mr-3 file:rounded-lg file:border-0 file:bg-[#edf3ef] file:px-3 file:py-1.5 file:text-[#1f4f45]" /></label>
        </div>
        <label className="mt-4 block"><span className="mb-2 block text-[11px] font-semibold text-black/40">不可变化特征 · 用逗号分隔，最多 6 项</span><input value={locksText} maxLength={360} onChange={(event) => setLocksText(event.target.value)} placeholder="例：杯身砖红色，杯盖黑色，圆柱比例不变，不出现文字" className="w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 text-sm outline-none focus:border-[#1f4f45]/50" /></label>
        {storage === 'browser' && <p className="mt-4 rounded-xl bg-[#f2eee5] px-4 py-3 text-xs leading-5 text-black/55">当前部署没有对象存储，参考图保存在这台设备的浏览器里，换设备或清理浏览数据后会丢失。完整版本会存入 Cloudflare R2。</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-[#fff0e7] px-4 py-3 text-xs text-[#8f4528]">{error}</p>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-[11px] text-black/38">图片不会发送给当前文本导演模型；最多同时启用 4 份，避免 Prompt 过载。</p><button onClick={upload} disabled={!workspaceId || !file || !label.trim() || description.trim().length < 4 || locks.length === 0 || uploading || references.length >= 12} className="rounded-xl bg-[#1f4f45] px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">{uploading ? '正在上传…' : '保存到参考库'}</button></div>
      </section>

      {references.length === 0 ? (
        <section className="rounded-[22px] border border-dashed border-black/15 bg-[#f5f4ef] p-8 text-center"><p className="text-sm font-semibold">还没有参考素材</p><p className="mt-2 text-xs leading-5 text-black/45">先上传一张角色、商品或场景图片，并写清楚必须保持不变的视觉特征。</p></section>
      ) : (
        <section className="grid gap-4 lg:grid-cols-2">
          {references.map((reference) => (
            <article key={reference.id} className={`overflow-hidden rounded-[22px] border bg-white ${reference.enabled ? 'border-[#1f4f45]/25' : 'border-black/8 opacity-70'}`}>
              <div className="grid sm:grid-cols-[180px_minmax(0,1fr)]">
                <div className="relative min-h-44 bg-[#22211f]"><AssetPreview workspaceId={workspaceId} asset={reference.asset} source="references" alt={reference.label} sizes="180px" /></div>
                <div className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><span className="rounded-full bg-[#edf3ef] px-2.5 py-1 text-[10px] text-[#1f4f45]">{referenceRoleLabels[reference.role]}</span><h3 className="mt-3 font-semibold">{reference.label}</h3></div><label className="flex items-center gap-2 text-[11px] text-black/45"><input type="checkbox" checked={reference.enabled} disabled={!reference.enabled && enabledCount >= 4} onChange={(event) => onToggle(reference.id, event.target.checked)} className="accent-[#1f4f45] disabled:opacity-40" />继承到分镜</label></div>
                  <p className="mt-3 text-xs leading-5 text-black/50">{reference.description}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">{reference.locks.map((lock) => <span key={lock} className="rounded-full bg-[#f2eee5] px-2.5 py-1 text-[10px] text-black/45">锁定 · {lock}</span>)}</div>
                  <div className="mt-4 flex items-center justify-between text-[10px] text-black/30"><span>{reference.createdAt} · {(reference.asset.size / 1024 / 1024).toFixed(1)}MB</span><button onClick={() => void remove(reference)} disabled={deletingId === reference.id} className="text-[#a44d28] disabled:opacity-40">{deletingId === reference.id ? '删除中…' : '删除素材'}</button></div>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-[#1f4f45]/15 bg-[#edf3ef] p-5 md:p-6"><div><h3 className="text-sm font-semibold text-[#1f4f45]">将 {enabledCount} 份参考规则同步到全部镜头</h3><p className="mt-1 text-xs leading-5 text-[#1f4f45]/65">会更新图片 Prompt、视频 Prompt 与 Style Bible，并重新运行生成前评测；全部关闭后同步可清除旧规则。</p></div><button onClick={onApply} disabled={!hasPlan} className="rounded-xl bg-[#1f4f45] px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">同步到当前分镜 →</button></section>
    </div>
  );
}
