import { NextResponse } from 'next/server';
import { createAiAgentRun, createOfflineAgentRun } from '../../../lib/agent-run';
import { takeAiQuota } from '../../../lib/rate-limit';
import { getAiRuntimeConfig } from '../../../lib/ai-config';
import {
  buildCompileReport,
  compileDirectorPlan,
  type CompileReport,
} from '../../../lib/compile-director-plan';
import { generateDirectorPlan } from '../../../lib/director-agent';
import { applyDynamicEvaluation } from '../../../lib/evaluate-storyboard';
import { createFallbackPlan } from '../../../lib/fallback-director';
import { DirectorRequestSchema } from '../../../lib/reference-library';
import type { ReferenceContext } from '../../../lib/reference-library';
import {
  applyStyleDirection,
  describeDirection,
  findStyleDirection,
  type StyleDirection,
} from '../../../lib/style-directions';
import type { DirectorInput, StoryboardPlan } from '../../../lib/storyboard';

/**
 * 同一份原始方案评两次：编译前反映模型自身水平，编译后是交付给用户的结果。
 * 两者之差由 compileReport 记录，页面据此展示系统兜底了多少。
 */
function buildPlanPayload(
  input: DirectorInput,
  rawPlan: Omit<StoryboardPlan, 'evaluation'> | StoryboardPlan,
  references: ReferenceContext[],
  engine: CompileReport['engine'],
  direction: { direction: StyleDirection; keywords: string[] } | null = null,
) {
  // 用户选定的视觉方向优先于模型自己发挥的视觉基调：
  // 这一步的全部意义就是把「要哪一种」的决定权交回给用户。
  const directed = direction
    ? applyStyleDirection(rawPlan, direction.direction, direction.keywords)
    : rawPlan;
  const result = compileDirectorPlan(input, directed, references);
  const plan = applyDynamicEvaluation(input, result.plan);
  const compileReport = buildCompileReport({
    input,
    rawPlan: directed,
    result,
    compiledScore: plan.evaluation.totalScore,
    engine,
  });
  return { plan, compileReport };
}

export async function POST(request: Request) {
  const started = Date.now();
  const runSeed = () => ({
    id: crypto.randomUUID(),
    startedAt: new Date(started).toISOString(),
    durationMs: Date.now() - started,
  });
  const parsed = DirectorRequestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: '创作需求不完整，请补充主题、受众和风格后再试。' },
      { status: 400 },
    );
  }
  const { references, styleDirection, ...directorInput } = parsed.data;
  const chosen = styleDirection ? findStyleDirection(styleDirection.id) : null;
  const direction = chosen ? { direction: chosen, keywords: styleDirection?.keywords ?? [] } : null;

  const aiConfig = getAiRuntimeConfig();
  if (!aiConfig) {
    const fallback = createFallbackPlan(directorInput);
    return NextResponse.json({
      ...buildPlanPayload(directorInput, fallback, references, 'offline', direction),
      mode: 'offline',
      note: '当前使用可复现的离线导演引擎。本地接入 DeepSeek API Key 后会自动切换为 V4-Pro 生成。',
      agentRun: createOfflineAgentRun(runSeed(), 'missing-key'),
    });
  }

  // 真实模型调用要花钱，而这个接口没有登录也没有验证码：先过闸门再打模型。
  const quota = takeAiQuota(request);
  if (!quota.allowed) {
    const fallback = createFallbackPlan(directorInput);
    const reason = quota.scope === 'ip' ? 'rate-limited' : 'daily-quota';
    return NextResponse.json({
      ...buildPlanPayload(directorInput, fallback, references, 'offline', direction),
      mode: 'offline',
      note: quota.scope === 'ip'
        ? '短时间内生成得有点频繁，本次使用离线导演引擎。稍等几分钟即可恢复真实模型通道。'
        : '演示版今日的真实模型额度已用完，本次使用离线导演引擎，评测与导出全部可用。',
      agentRun: createOfflineAgentRun(runSeed(), reason),
    });
  }

  try {
    const output = await generateDirectorPlan(
      aiConfig,
      [
        '请为以下 Brief 生成完整短视频方案，并只输出符合 Schema 的 JSON。参考素材图片本身不会发送给你，请严格依据其中已经由用户确认的文字描述和一致性锁：',
        JSON.stringify({ ...directorInput, references }, null, 2),
        ...(direction ? ['', describeDirection(direction.direction, direction.keywords)] : []),
      ].join('\n'),
    );
    return NextResponse.json({
      ...buildPlanPayload(directorInput, output, references, 'ai', direction),
      mode: 'ai',
      agentRun: createAiAgentRun(runSeed(), aiConfig.model, aiConfig.provider),
    });
  } catch (error) {
    const safeError = error as { name?: string; statusCode?: number; isRetryable?: boolean };
    console.error('Director agent failed, using fallback.', {
      name: safeError?.name ?? 'UnknownError',
      statusCode: safeError?.statusCode ?? null,
      retryable: safeError?.isRetryable ?? false,
    });
    const fallback = createFallbackPlan(directorInput);
    return NextResponse.json({
      ...buildPlanPayload(directorInput, fallback, references, 'offline', direction),
      mode: 'offline',
      note: '模型暂时不可用，已切换到离线导演引擎，所有评分仍可继续使用。',
      agentRun: createOfflineAgentRun(runSeed(), 'model-error'),
    });
  }
}
