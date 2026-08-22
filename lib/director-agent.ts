import { createDeepSeek, type DeepSeekLanguageModelChatOptions } from '@ai-sdk/deepseek';
import { createGateway, Output, ToolLoopAgent } from 'ai';
import type { AiRuntimeConfig } from './ai-config';
import { StoryboardPlanSchema } from './storyboard';

const instructions = `你是“镜策 FramePilot”的短视频分镜导演 Agent。你的任务不是直接生成视频，而是把用户的创作 Brief 转化为可执行、可评测、可剪辑的结构化方案。

工作原则：
1. 先遵循平台、时长、受众、目标与风格约束。
2. 10-30秒优先拆为4-6个镜头，每个镜头只允许一个核心主体动作。
3. 图片 Prompt 描述静态首帧；视频 Prompt 只描述时序动作、运镜、时长和稳定性约束。
4. 所有镜头时长之和必须严格等于用户目标时长。
5. 建立视觉一致性锁：主体外观、关键颜色、光线方向、画幅和空间关系。
6. 不用“高级感、大片感”等空词替代可执行的视觉描述。
7. evaluation、score、riskLevel 与 issues 字段只需按方案内容完整输出；系统会在返回用户前用独立规则引擎重新计算，不采用模型自评分。
8. 没有真实视频时不得宣称最终视频质量已验证。
9. 最终输出必须是满足给定 Schema 的 JSON 对象，不要添加 Markdown 代码块或额外解释。`;

const acceptanceChecklist = `字段验收清单（输出前逐项自检）：
1. title、logline、creativeAngle、hook、structure、audienceInsight 必须明确覆盖 Brief；这些字段合起来必须原样出现平台、目标时长、创作目标与目标受众。
2. 每个 action 只写一个核心动作，避免“然后、接着、随后、同时、并且”和三段以上逗号动作链；状态与稳定性要求放入 videoPrompt。
3. 每个 imagePrompt 只描述静态首帧，且必须包含：明确景别（远景/全景/中景/近景/特写之一）、Brief 原始风格词、光线或色彩或质感、9:16竖屏。不得写时长或摄像机运动。
4. 每个 videoPrompt 只描述动态变化，且必须包含：镜头核心动作、一个明确运镜、该镜头准确时长，以及“保持主体外观、场景布局、光线方向与色彩不变，不新增人物或物体，运动稳定连续”。固定机位不得与推进、拉远、跟随或环绕同时出现。
5. 每个 negativePrompt 至少包含主体变形、背景漂移、闪烁、多余人物或物体等明确禁用项。
6. styleBible 的 palette、lighting、texture 均需具体；consistencyLocks 至少 3 项。
7. 所有镜头 duration 之和必须严格等于 Brief 的目标时长。`;

export function createDirectorAgent(config: AiRuntimeConfig) {
  const model = config.provider === 'DeepSeek'
    ? createDeepSeek({ apiKey: config.apiKey })(config.model)
    : createGateway({ apiKey: config.apiKey })(config.model);

  return new ToolLoopAgent({
    model,
    output: Output.object({ schema: StoryboardPlanSchema }),
    instructions,
    providerOptions: config.provider === 'DeepSeek'
      ? {
          deepseek: {
            thinking: { type: 'disabled' },
          } satisfies DeepSeekLanguageModelChatOptions,
        }
      : undefined,
  });
}

export async function generateDirectorPlan(config: AiRuntimeConfig, prompt: string) {
  const agent = createDirectorAgent(config);
  const checkedPrompt = `${prompt}\n\n${acceptanceChecklist}`;
  if (config.provider === 'DeepSeek') {
    const result = await agent.stream({
      prompt: checkedPrompt,
      timeout: { totalMs: 75_000, firstChunkMs: 25_000, chunkMs: 15_000 },
    });
    return await result.output;
  }

  const result = await agent.generate({ prompt: checkedPrompt, timeout: 75_000 });
  return result.output;
}
