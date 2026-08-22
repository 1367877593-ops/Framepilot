/**
 * 素材类型与体积的唯一事实来源。
 * R2 上传路径与浏览器本地存储路径共用这份规则，避免演示版和完整版校验口径不一致。
 */
export type MediaKind = 'image' | 'video';
export type AssetTypeInfo = { mediaType: MediaKind; extension: string };

export const MAX_RESULT_ASSET_SIZE = 50 * 1024 * 1024;
export const MAX_REFERENCE_ASSET_SIZE = 10 * 1024 * 1024;

const IMAGE_TYPES: [string, AssetTypeInfo][] = [
  ['image/jpeg', { mediaType: 'image', extension: 'jpg' }],
  ['image/png', { mediaType: 'image', extension: 'png' }],
  ['image/webp', { mediaType: 'image', extension: 'webp' }],
];

const VIDEO_TYPES: [string, AssetTypeInfo][] = [
  ['video/mp4', { mediaType: 'video', extension: 'mp4' }],
  ['video/webm', { mediaType: 'video', extension: 'webm' }],
  ['video/quicktime', { mediaType: 'video', extension: 'mov' }],
];

/** 生成结果复盘：图片或视频。 */
export const RESULT_ASSET_TYPES: ReadonlyMap<string, AssetTypeInfo> = new Map([
  ...IMAGE_TYPES,
  ...VIDEO_TYPES,
]);

/** 参考素材库：只接受图片。 */
export const REFERENCE_ASSET_TYPES: ReadonlyMap<string, AssetTypeInfo> = new Map(IMAGE_TYPES);

const acceptAttribute = (types: ReadonlyMap<string, AssetTypeInfo>) => [...types.keys()].join(',');

export const RESULT_ASSET_ACCEPT = acceptAttribute(RESULT_ASSET_TYPES);
export const REFERENCE_ASSET_ACCEPT = acceptAttribute(REFERENCE_ASSET_TYPES);
