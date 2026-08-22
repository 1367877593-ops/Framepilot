import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DirectorRequestSchema,
  ReferenceAssetSchema,
  ReferenceLibrarySchema,
  buildReferenceConstraint,
  toReferenceContexts,
} from '../lib/reference-library';

const asset = {
  id: '86e1a702-78dd-4c38-bc73-e75d81649cf0',
  createdAt: '08-22 14:30',
  label: '旗袍角色正面',
  role: 'character' as const,
  description: '黑色长发，米白色立领旗袍，右侧珍珠耳饰',
  locks: ['发型不变', '旗袍领型不变', '耳饰位置不变'],
  enabled: true,
  asset: {
    key: 'workspaces/86e1/references/asset.png',
    fileName: 'character.png',
    contentType: 'image/png',
    size: 1024,
    mediaType: 'image' as const,
  },
};

test('参考素材只接受图片并限制必要的一致性字段', () => {
  assert.equal(ReferenceAssetSchema.safeParse(asset).success, true);
  assert.equal(
    ReferenceAssetSchema.safeParse({
      ...asset,
      asset: { ...asset.asset, contentType: 'video/mp4', mediaType: 'video' },
    }).success,
    false,
  );
  assert.equal(ReferenceAssetSchema.safeParse({ ...asset, locks: [] }).success, false);
});

test('只有启用的参考素材进入导演请求', () => {
  const contexts = toReferenceContexts([asset, { ...asset, id: crypto.randomUUID(), enabled: false }]);
  assert.equal(contexts.length, 1);
  assert.match(buildReferenceConstraint(contexts), /角色参考“旗袍角色正面”/);
  assert.doesNotMatch(buildReferenceConstraint(contexts), /undefined/);
});

test('素材库可保存十二份但最多启用四份', () => {
  const fiveEnabled = Array.from({ length: 5 }, (_, index) => ({
    ...asset,
    id: crypto.randomUUID(),
    label: `参考图 ${index + 1}`,
  }));
  assert.equal(ReferenceLibrarySchema.safeParse(fiveEnabled).success, false);
  assert.equal(
    ReferenceLibrarySchema.safeParse(
      fiveEnabled.map((reference, index) => ({ ...reference, enabled: index < 4 })),
    ).success,
    true,
  );
});

test('导演请求兼容没有参考素材的旧客户端', () => {
  const parsed = DirectorRequestSchema.parse({
    idea: '为一家旗袍店制作一条安静治愈的品牌短片',
    platform: '小红书',
    duration: 20,
    goal: '品牌展示',
    audience: '22到32岁的城市女性',
    style: '新中式自然电影光',
  });
  assert.deepEqual(parsed.references, []);
});
