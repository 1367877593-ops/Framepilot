import { z } from 'zod';

export const ReviewMetricsSchema = z.object({
  subjectConsistency: z.number().int().min(1).max(5),
  promptAlignment: z.number().int().min(1).max(5),
  detailQuality: z.number().int().min(1).max(5),
  actionCompletion: z.number().int().min(1).max(5).nullable(),
  temporalStability: z.number().int().min(1).max(5).nullable(),
});

export const UploadedAssetSchema = z.object({
  key: z.string().min(10).max(240),
  fileName: z.string().min(1).max(180),
  contentType: z.string().min(3).max(100),
  size: z.number().int().positive().max(50 * 1024 * 1024),
  mediaType: z.enum(['image', 'video']),
});

export const GenerationReviewSchema = z.object({
  id: z.string().uuid(),
  shotId: z.string().min(1).max(100),
  createdAt: z.string().min(4).max(60),
  model: z.string().min(1).max(80),
  notes: z.string().max(800),
  asset: UploadedAssetSchema,
  metrics: ReviewMetricsSchema,
});

export type ReviewMetrics = z.infer<typeof ReviewMetricsSchema>;
export type UploadedAsset = z.infer<typeof UploadedAssetSchema>;
export type GenerationReview = z.infer<typeof GenerationReviewSchema>;

export function calculateGenerationScore(metrics: ReviewMetrics) {
  const values = Object.values(metrics).filter((value): value is number => value !== null);
  if (values.length === 0) return 0;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 20);
}

export function defaultReviewMetrics(mediaType: UploadedAsset['mediaType']): ReviewMetrics {
  return {
    subjectConsistency: 3,
    promptAlignment: 3,
    detailQuality: 3,
    actionCompletion: mediaType === 'video' ? 3 : null,
    temporalStability: mediaType === 'video' ? 3 : null,
  };
}
