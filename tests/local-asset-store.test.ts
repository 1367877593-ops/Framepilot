import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_REFERENCE_ASSET_SIZE,
  MAX_RESULT_ASSET_SIZE,
  REFERENCE_ASSET_ACCEPT,
  REFERENCE_ASSET_TYPES,
  RESULT_ASSET_ACCEPT,
  RESULT_ASSET_TYPES,
} from '../lib/asset-types';
import { createLocalAssetKey, isLocalAssetKey } from '../lib/local-asset-store';
import { UploadedAssetSchema } from '../lib/generation-review';

test('本地素材 key 能通过与 R2 相同的素材校验', () => {
  const asset = {
    key: createLocalAssetKey(),
    fileName: '首帧测试.png',
    contentType: 'image/png',
    size: 240_000,
    mediaType: 'image' as const,
  };

  const parsed = UploadedAssetSchema.safeParse(asset);
  assert.equal(parsed.success, true, '本地 key 必须落在 UploadedAssetSchema 的长度区间内');
  assert.ok(isLocalAssetKey(asset.key));
});

test('R2 路径不会被误判成本地素材', () => {
  assert.equal(
    isLocalAssetKey('workspaces/86e1a702-78dd-4c38-bc73-e75d81649cf0/references/abc/def.png'),
    false,
  );
});

test('参考素材只接受图片，生成结果额外接受视频', () => {
  assert.ok([...REFERENCE_ASSET_TYPES.values()].every((type) => type.mediaType === 'image'));
  assert.ok([...RESULT_ASSET_TYPES.values()].some((type) => type.mediaType === 'video'));
  assert.ok(REFERENCE_ASSET_TYPES.size < RESULT_ASSET_TYPES.size);
  assert.equal(MAX_REFERENCE_ASSET_SIZE < MAX_RESULT_ASSET_SIZE, true);
});

test('文件选择器的 accept 与校验表来自同一份定义', () => {
  assert.deepEqual(REFERENCE_ASSET_ACCEPT.split(','), [...REFERENCE_ASSET_TYPES.keys()]);
  assert.deepEqual(RESULT_ASSET_ACCEPT.split(','), [...RESULT_ASSET_TYPES.keys()]);
});
