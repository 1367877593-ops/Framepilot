import { z } from 'zod';
import { AgentRunSchema } from './agent-run';
import { GenerationReviewSchema } from './generation-review';
import { DirectorInputSchema, StoryboardPlanSchema } from './storyboard';

export const MAX_WORKSPACE_VERSIONS = 20;
export const WorkspaceIdSchema = z.string().uuid();

export const PlanVersionSchema = z.object({
  id: z.string().min(8).max(100),
  number: z.number().int().positive(),
  createdAt: z.string().min(4).max(40),
  trigger: z.enum(['initial', 'reevaluation']),
  editedShots: z.number().int().min(0).max(10),
  plan: StoryboardPlanSchema,
});

const WorkspacePayloadV1Schema = z.object({
  schemaVersion: z.literal(1),
  form: DirectorInputSchema,
  plan: StoryboardPlanSchema.nullable(),
  evaluationInput: DirectorInputSchema,
  versions: z.array(PlanVersionSchema).max(MAX_WORKSPACE_VERSIONS),
  activeVersionId: z.string().nullable(),
  mode: z.enum(['offline', 'ai']).nullable(),
  note: z.string().max(500),
});

const WorkspacePayloadV2Schema = z.object({
  schemaVersion: z.literal(2),
  form: DirectorInputSchema,
  plan: StoryboardPlanSchema.nullable(),
  evaluationInput: DirectorInputSchema,
  versions: z.array(PlanVersionSchema).max(MAX_WORKSPACE_VERSIONS),
  activeVersionId: z.string().nullable(),
  mode: z.enum(['offline', 'ai']).nullable(),
  note: z.string().max(500),
  generationReviews: z.array(GenerationReviewSchema).max(50),
  lastAgentRun: AgentRunSchema.nullable().default(null),
});

export const WorkspacePayloadSchema = z
  .union([WorkspacePayloadV2Schema, WorkspacePayloadV1Schema])
  .transform((payload) =>
    payload.schemaVersion === 1
      ? { ...payload, schemaVersion: 2 as const, generationReviews: [], lastAgentRun: null }
      : payload,
  );

export const WorkspaceSaveSchema = z.object({
  id: WorkspaceIdSchema,
  payload: WorkspacePayloadSchema,
});

export type PlanVersion = z.infer<typeof PlanVersionSchema>;
export type WorkspacePayload = z.infer<typeof WorkspacePayloadSchema>;
