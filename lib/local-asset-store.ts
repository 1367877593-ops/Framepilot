'use client';

import {
  MAX_REFERENCE_ASSET_SIZE,
  MAX_RESULT_ASSET_SIZE,
  REFERENCE_ASSET_TYPES,
  RESULT_ASSET_TYPES,
  type AssetTypeInfo,
} from './asset-types';
import type { UploadedAsset } from './generation-review';

/**
 * 演示版没有对象存储，素材改为存进浏览器 IndexedDB，只留在这台设备上。
 * key 用 `local:` 前缀与 R2 的 `workspaces/...` 路径区分，
 * 页面据此决定是取 blob 还是请求 /api/assets。
 */
const DB_NAME = 'framepilot-assets';
const DB_VERSION = 1;
const STORE_NAME = 'assets';
const LOCAL_KEY_PREFIX = 'local:';

type StoredAsset = {
  key: string;
  workspaceId: string;
  blob: Blob;
  fileName: string;
  contentType: string;
  size: number;
  mediaType: AssetTypeInfo['mediaType'];
  createdAt: number;
};

export type LocalAssetScope = 'reference' | 'result';

export function isLocalAssetKey(key: string) {
  return key.startsWith(LOCAL_KEY_PREFIX);
}

/** 本地 key 与 R2 路径共用 UploadedAssetSchema，长度必须落在 10—240 之间。 */
export function createLocalAssetKey() {
  return `${LOCAL_KEY_PREFIX}${crypto.randomUUID()}`;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本地素材库。'));
  });
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, mode);
        const request = run(transaction.objectStore(STORE_NAME));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('本地素材库读写失败。'));
        transaction.oncomplete = () => db.close();
      }),
  );
}

/** 同一个 key 反复渲染时复用同一个 object URL，避免重复占用内存。 */
const objectUrlCache = new Map<string, string>();

export async function saveLocalAsset({
  file,
  workspaceId,
  scope,
}: {
  file: File;
  workspaceId: string;
  scope: LocalAssetScope;
}): Promise<UploadedAsset> {
  const types = scope === 'reference' ? REFERENCE_ASSET_TYPES : RESULT_ASSET_TYPES;
  const maxSize = scope === 'reference' ? MAX_REFERENCE_ASSET_SIZE : MAX_RESULT_ASSET_SIZE;
  const typeInfo = types.get(file.type);

  if (!typeInfo) {
    throw new Error(
      scope === 'reference' ? '参考图仅支持 JPG、PNG 和 WebP。' : '仅支持 JPG、PNG、WebP、MP4、WebM 和 MOV。',
    );
  }
  if (file.size <= 0 || file.size > maxSize) {
    throw new Error(`素材大小必须在 ${Math.round(maxSize / 1024 / 1024)}MB 以内。`);
  }

  const record: StoredAsset = {
    key: createLocalAssetKey(),
    workspaceId,
    blob: file.slice(0, file.size, file.type),
    fileName: file.name,
    contentType: file.type,
    size: file.size,
    mediaType: typeInfo.mediaType,
    createdAt: Date.now(),
  };

  try {
    await runTransaction('readwrite', (store) => store.put(record));
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === 'QuotaExceededError') {
      throw new Error('浏览器本地存储空间已满，请先删除一些素材再上传。');
    }
    throw caught;
  }

  return {
    key: record.key,
    fileName: record.fileName,
    contentType: record.contentType,
    size: record.size,
    mediaType: record.mediaType,
  };
}

export async function readLocalAssetUrl(key: string): Promise<string | null> {
  const cached = objectUrlCache.get(key);
  if (cached) return cached;

  const record = await runTransaction<StoredAsset | undefined>('readonly', (store) => store.get(key));
  if (!record) return null;

  const url = URL.createObjectURL(record.blob);
  objectUrlCache.set(key, url);
  return url;
}

export async function deleteLocalAsset(key: string) {
  const cached = objectUrlCache.get(key);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(key);
  }
  await runTransaction('readwrite', (store) => store.delete(key));
}

/** 批量清理（例如重新生成方案后丢弃的复盘素材），单个失败不影响其余。 */
export async function deleteLocalAssets(keys: string[]) {
  await Promise.allSettled(keys.filter(isLocalAssetKey).map((key) => deleteLocalAsset(key)));
}
