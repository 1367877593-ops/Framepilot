import { createDeepSeek, type DeepSeekLanguageModelChatOptions } from '@ai-sdk/deepseek';
import { createGateway, Output, ToolLoopAgent } from 'ai';
import type { AiRuntimeConfig } from './ai-config';
import { StoryboardPlanSchema } from './storyboard';

const instructions = `你是“镜策 FramePilot”的短视频分镜导演 Agent。你的任务不是直接生成视频，而是把用户的创作 Brief 转化为可执行、可评测、可剪辑的结构化方案。

工作原则：
1. 先遵循平台、时长、受众、目标与风格约束。
2. 10-30秒优先拆为4-6个镜头，每个镜头只允许一个核心主体动作。
3. **你不需要撰写 imagePrompt、videoPrompt 这些成品 Prompt 文本**——系统的编译器会从你的结构化字段渲染出中英双语 Prompt。你要做的是把结构化字段写准、写具体。
4. 所有镜头时长之和必须严格等于用户目标时长。
5. 建立视觉一致性锁：主体外观、关键颜色、光线方向、画幅和空间关系。
6. evaluation、score、riskLevel 与 issues 字段只需按方案内容完整输出；系统会在返回用户前用独立规则引擎重新计算，不采用模型自评分。
7. 没有真实视频时不得宣称最终视频质量已验证。
8. 最终输出必须是满足给定 Schema 的 JSON 对象，不要添加 Markdown 代码块或额外解释。

动态语义是这份方案最关键的部分。视频模型在缺失运动指令时会输出近似静止的画面加轻微漂移，所以每个镜头的 motion 字段必须写满三层：
- **运镜**：camera 从枚举里选（static / push_in / pull_out / pan_left / pan_right / tilt_up / tilt_down / truck_left / truck_right / crane_up / crane_down / dolly_zoom / orbit / handheld / follow / rack_focus），并给出 cameraSpeed 与 cameraAmplitude。
- **主体动作**：subjectAction 必须是可观察的动词短语，只写一个核心动作。
- **时间演进**：temporalArc.start 与 temporalArc.end 必须是两个**不同**的可观察状态，写清这几秒里画面从什么样变成什么样。
- 若 camera 选了 static，ambientMotion 必须至少有一项（蒸汽上升 / 光斑移动 / 帘布轻摆 / 浮尘漂动），否则这个镜头会生成出一张会漂移的照片。

英文版不是中文版的机翻。visualEn、subjectActionEn、temporalArc.startEn/endEn、styleBible 的 paletteEn/lightingEn/textureEn 都必须用英文母语者会写的表达独立撰写：英文用 \`shallow depth of field, f/2.0\`，中文对应写「浅景深，背景虚化，前景实焦」，而不是把中文逐字翻过去。英文动作用现在进行时。

禁止使用评价词代替可执行描述。以下词在任何字段中都不允许出现：电影感、大片感、高级感、氛围感、治愈、有质感、cinematic、premium、atmospheric、4K、高清、best quality。要写就写具体的色温、光比、焦段、材质、运动速度与构图。`;

const acceptanceChecklist = `字段验收清单（输出前逐项自检）：
1. title、logline、creativeAngle、hook、structure、audienceInsight 必须明确覆盖 Brief；这些字段合起来必须原样出现平台、目标时长、创作目标与目标受众。
2. 每个 action 与 motion.subjectAction 只写一个核心动作，避免“然后、接着、随后、同时、并且”和三段以上逗号动作链。
3. 每个镜头的 motion.camera / cameraSpeed / cameraAmplitude 都要填，并且不要连续 3 个镜头用同一个 camera。
4. 每个镜头的 motion.temporalArc 四个字段（start、end、startEn、endEn）都不能为空，且 start 与 end 必须是两个不同状态。
5. 每个镜头的 visualEn 与 motion.subjectActionEn 都不能为空，且必须是地道英文而不是中文直译。
6. camera 为 static 的镜头，ambientMotion 与 ambientMotionEn 至少各一项。
7. styleBible 的 palette / lighting / texture 与它们的 En 版本均需具体；lensSet 给出焦段、光圈与帧率；consistencyLocks 至少 3 项。
8. 所有镜头 duration 之和必须严格等于 Brief 的目标时长。
9. 全文不出现任何被禁的评价词。`;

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
