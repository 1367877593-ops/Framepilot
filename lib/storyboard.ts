import { z } from 'zod';

export const DirectorInputSchema = z.object({
  idea: z.string().min(10).max(1200),
  platform: z.enum(['小红书', '抖音', 'TikTok']),
  duration: z.number().int().min(10).max(60),
  goal: z.enum(['种草转化', '品牌展示', '知识分享', '故事表达']),
  audience: z.string().min(2).max(120),
  style: z.string().min(2).max(120),
});

export const ShotSchema = z.object({
  id: z.string(),
  title: z.string(),
  duration: z.number(),
  visual: z.string(),
  framing: z.string(),
  camera: z.string(),
  action: z.string(),
  transition: z.string(),
  voiceover: z.string(),
  imagePrompt: z.string(),
  videoPrompt: z.string(),
  negativePrompt: z.string(),
  generationMethod: z.string(),
  score: z.number().min(0).max(100),
  riskLevel: z.enum(['低', '中', '高']),
  issues: z.array(z.string()),
});

export const StoryboardPlanSchema = z.object({
  title: z.string(),
  logline: z.string(),
  creativeAngle: z.string(),
  hook: z.string(),
  structure: z.string(),
  audienceInsight: z.string(),
  styleBible: z.object({
    palette: z.string(),
    lighting: z.string(),
    texture: z.string(),
    consistencyLocks: z.array(z.string()),
  }),
  shots: z.array(ShotSchema).min(3).max(10),
  evaluation: z.object({
    totalScore: z.number().min(0).max(100),
    dimensions: z.array(
      z.object({ name: z.string(), score: z.number(), max: z.number() }),
    ),
    hardChecks: z.array(
      z.object({ label: z.string(), passed: z.boolean(), detail: z.string() }),
    ),
    risks: z.array(
      z.object({ level: z.enum(['低', '中', '高']), title: z.string(), advice: z.string() }),
    ),
    verdict: z.string(),
  }),
});

export type DirectorInput = z.infer<typeof DirectorInputSchema>;
export type Shot = z.infer<typeof ShotSchema>;
export type StoryboardPlan = z.infer<typeof StoryboardPlanSchema>;

