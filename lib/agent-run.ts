import { z } from 'zod';
import { GATEWAY_MODEL } from './ai-config';

export const AGENT_MODEL = GATEWAY_MODEL;

export const AgentRunStageSchema = z.object({
  id: z.enum(['brief', 'routing', 'generation', 'schema', 'evaluation']),
  label: z.string().min(2).max(40),
  status: z.enum(['completed', 'fallback']),
  detail: z.string().min(2).max(240),
});

export const AgentRunSchema = z.object({
  id: z.string().uuid(),
  startedAt: z.string().datetime(),
  durationMs: z.number().int().min(0).max(300_000),
  engine: z.enum(['ai', 'offline']),
  model: z.string().min(2).max(100),
  fallbackReason: z.string().min(2).max(240).nullable(),
  stages: z.array(AgentRunStageSchema).min(4).max(6),
});

export type AgentRun = z.infer<typeof AgentRunSchema>;

type RunSeed = {
  id: string;
  startedAt: string;
  durationMs: number;
};

export type FallbackReason = 'missing-key' | 'model-error' | 'rate-limited' | 'daily-quota';

const fallbackReasons: Record<FallbackReason, string> = {
  'missing-key': '未配置可用的模型密钥，因此没有发起外部模型请求。',
  'model-error': '外部模型调用未成功，系统已安全降级，未向页面暴露敏感错误信息。',
  'rate-limited': '短时间内的真实模型调用次数已达上限，本次改用离线导演引擎，稍后可再试。',
  'daily-quota': '演示版今日的真实模型调用额度已用完，本次改用离线导演引擎，全部功能仍可使用。',
};

export function createOfflineAgentRun(
  seed: RunSeed,
  reason: FallbackReason,
): AgentRun {
  const fallbackReason = fallbackReasons[reason];
  return AgentRunSchema.parse({
    ...seed,
    engine: 'offline',
    model: 'FramePilot deterministic fallback v1',
    fallbackReason,
    stages: [
      { id: 'brief', label: 'Brief 校验', status: 'completed', detail: '主题、平台、时长、目标、受众和风格已通过结构校验。' },
      { id: 'routing', label: '引擎路由', status: 'fallback', detail: fallbackReason },
      { id: 'generation', label: '方案生成', status: 'completed', detail: '使用可复现的镜头蓝图与动态参数生成分镜和 Prompt。' },
      { id: 'schema', label: '结构校验', status: 'completed', detail: '输出已满足 FramePilot 分镜数据结构。' },
      { id: 'evaluation', label: '独立评测', status: 'completed', detail: '规则引擎重新计算可执行性分数、硬规则与风险。' },
    ],
  });
}

export function createAiAgentRun(seed: RunSeed, model = AGENT_MODEL, provider = 'Vercel AI Gateway'): AgentRun {
  return AgentRunSchema.parse({
    ...seed,
    engine: 'ai',
    model,
    fallbackReason: null,
    stages: [
      { id: 'brief', label: 'Brief 校验', status: 'completed', detail: '主题、平台、时长、目标、受众和风格已通过结构校验。' },
      { id: 'routing', label: '引擎路由', status: 'completed', detail: `检测到服务器端 ${provider} 配置，已选择真实模型通道。` },
      { id: 'generation', label: '模型生成', status: 'completed', detail: `${model} 已返回新的结构化导演方案。` },
      { id: 'schema', label: '结构校验', status: 'completed', detail: '模型输出已通过 StoryboardPlan 数据结构校验。' },
      { id: 'evaluation', label: '独立评测', status: 'completed', detail: '规则引擎已覆盖模型自评分，重新计算硬规则与风险。' },
    ],
  });
}
