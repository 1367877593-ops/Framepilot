import { NextResponse } from 'next/server';
import { createAiAgentRun, createOfflineAgentRun } from '../../../lib/agent-run';
import { directorAgent } from '../../../lib/director-agent';
import { applyDynamicEvaluation } from '../../../lib/evaluate-storyboard';
import { createFallbackPlan } from '../../../lib/fallback-director';
import { DirectorInputSchema } from '../../../lib/storyboard';

export async function POST(request: Request) {
  const started = Date.now();
  const runSeed = () => ({
    id: crypto.randomUUID(),
    startedAt: new Date(started).toISOString(),
    durationMs: Date.now() - started,
  });
  const parsed = DirectorInputSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: '创作需求不完整，请补充主题、受众和风格后再试。' },
      { status: 400 },
    );
  }

  if (!process.env.AI_GATEWAY_API_KEY) {
    return NextResponse.json({
      plan: createFallbackPlan(parsed.data),
      mode: 'offline',
      note: '当前使用可复现的离线导演引擎。配置 AI Gateway 后会自动切换为真实模型生成。',
      agentRun: createOfflineAgentRun(runSeed(), 'missing-key'),
    });
  }

  try {
    const result = await directorAgent.generate({
      prompt: `请为以下 Brief 生成完整短视频方案：\n${JSON.stringify(parsed.data, null, 2)}`,
    });
    return NextResponse.json({
      plan: applyDynamicEvaluation(parsed.data, result.output),
      mode: 'ai',
      agentRun: createAiAgentRun(runSeed()),
    });
  } catch (error) {
    console.error('Director agent failed, using fallback.', error);
    return NextResponse.json({
      plan: createFallbackPlan(parsed.data),
      mode: 'offline',
      note: '模型暂时不可用，已切换到离线导演引擎，所有评分仍可继续使用。',
      agentRun: createOfflineAgentRun(runSeed(), 'model-error'),
    });
  }
}
