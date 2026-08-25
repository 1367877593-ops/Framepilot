import { z } from 'zod';
import { UploadedAssetSchema } from './generation-review';
import { StyleDirectionChoiceSchema } from './style-directions';

export const ReferenceRoleSchema = z.enum(['character', 'product', 'scene', 'style']);

export const ReferenceContextSchema = z.object({
  label: z.string().min(1).max(60),
  role: ReferenceRoleSchema,
  description: z.string().min(4).max(180),
  locks: z.array(z.string().min(2).max(60)).min(1).max(6),
});

export const ReferenceAssetSchema = ReferenceContextSchema.extend({
  id: z.string().uuid(),
  createdAt: z.string().min(4).max(60),
  enabled: z.boolean(),
  asset: UploadedAssetSchema.refine((asset) => asset.mediaType === 'image', {
    message: '参考素材必须是图片。',
  }).refine((asset) => asset.size <= 10 * 1024 * 1024, {
    message: '参考素材必须在 10MB 以内。',
  }),
});

export const ReferenceLibrarySchema = z.array(ReferenceAssetSchema).max(12).refine(
  (references) => references.filter((reference) => reference.enabled).length <= 4,
  { message: '最多同时启用 4 份参考素材。' },
);

export const DirectorRequestSchema = z.object({
  idea: z.string().min(10).max(1200),
  platform: z.enum(['小红书', '抖音', 'TikTok']),
  duration: z.number().int().min(10).max(60),
  goal: z.enum(['种草转化', '品牌展示', '知识分享', '故事表达']),
  audience: z.string().min(2).max(120),
  style: z.string().min(2).max(120),
  references: z.array(ReferenceContextSchema).max(4).default([]),
  /** 用户在分镜之前选定的视觉方向；未选时由模型自行决定 */
  styleDirection: StyleDirectionChoiceSchema.nullable().default(null),
});

export type ReferenceRole = z.infer<typeof ReferenceRoleSchema>;
export type ReferenceContext = z.infer<typeof ReferenceContextSchema>;
export type ReferenceAsset = z.infer<typeof ReferenceAssetSchema>;

export const referenceRoleLabels: Record<ReferenceRole, string> = {
  character: '角色参考',
  product: '商品参考',
  scene: '场景参考',
  style: '风格参考',
};

export function toReferenceContexts(references: ReferenceAsset[]): ReferenceContext[] {
  return references
    .filter((reference) => reference.enabled)
    .slice(0, 4)
    .map(({ label, role, description, locks }) => ({ label, role, description, locks }));
}

export function buildReferenceConstraint(references: ReferenceContext[]) {
  return references
    .map((reference) =>
      `${referenceRoleLabels[reference.role]}“${reference.label}”：${reference.description}；锁定${reference.locks.join('、')}`,
    )
    .join('；');
}
