'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import type { UploadedAsset } from '../../lib/generation-review';
import { isLocalAssetKey, readLocalAssetUrl } from '../../lib/local-asset-store';

type AssetSource = 'references' | 'assets';

type PreviewProps = {
  workspaceId: string | null;
  asset: UploadedAsset;
  source: AssetSource;
  alt: string;
  sizes: string;
};

function remoteUrl(source: AssetSource, workspaceId: string, key: string) {
  const params = new URLSearchParams({ workspaceId, key });
  return `/api/${source}?${params.toString()}`;
}

function Placeholder({ text }: { text: string }) {
  return (
    <div className="grid h-full min-h-44 place-items-center px-4 text-center">
      <p className="text-[11px] leading-5 text-white/40">{text}</p>
    </div>
  );
}

function Media({ url, asset, alt, sizes }: { url: string } & Omit<PreviewProps, 'workspaceId' | 'source'>) {
  if (asset.mediaType === 'video') {
    return <video src={url} controls preload="metadata" className="h-full min-h-56 w-full object-contain" />;
  }
  return <Image src={url} alt={alt} fill sizes={sizes} unoptimized className="object-contain" />;
}

/** R2 素材：地址可以直接由 props 推导，不需要任何状态。 */
function RemoteAsset({ workspaceId, asset, source, alt, sizes }: PreviewProps) {
  if (!workspaceId) return <Placeholder text="正在恢复工作区…" />;
  return <Media url={remoteUrl(source, workspaceId, asset.key)} asset={asset} alt={alt} sizes={sizes} />;
}

/**
 * 演示版素材：需要异步从 IndexedDB 取 blob。
 * 外层用 asset.key 做 React key，换素材时直接重新挂载，避免展示上一份的地址。
 */
function LocalAsset({ asset, alt, sizes }: Omit<PreviewProps, 'workspaceId' | 'source'>) {
  const [resolved, setResolved] = useState<{ url: string | null } | null>(null);

  useEffect(() => {
    let active = true;
    readLocalAssetUrl(asset.key)
      .then((url) => {
        if (active) setResolved({ url });
      })
      .catch(() => {
        if (active) setResolved({ url: null });
      });
    return () => {
      active = false;
    };
  }, [asset.key]);

  if (!resolved) return <Placeholder text="正在载入素材…" />;
  if (!resolved.url) return <Placeholder text="这份素材保存在另一台设备的浏览器里，当前设备读取不到。" />;
  return <Media url={resolved.url} asset={asset} alt={alt} sizes={sizes} />;
}

/** 调用方只传 asset，不需要知道当前素材存在 R2 还是浏览器本地。 */
export function AssetPreview(props: PreviewProps) {
  if (isLocalAssetKey(props.asset.key)) {
    return <LocalAsset key={props.asset.key} asset={props.asset} alt={props.alt} sizes={props.sizes} />;
  }
  return <RemoteAsset {...props} />;
}
