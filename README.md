# 镜策 FramePilot

一个面向 AIGC 短视频创作者的分镜导演 Agent。它把模糊的创作 Brief 转化为可执行、可评测、可剪辑的短视频方案，并在消耗视频生成额度之前发现高风险镜头。

## 当前能力

- 结构化输入平台、时长、目标受众、创作目标与视觉风格
- 生成创意切口、开场钩子、节奏结构与视觉一致性设定
- 自动拆解 3—10 个镜头，并保证镜头总时长严格闭合
- 为每个镜头分别生成图片 Prompt 与视频 Prompt
- 检查单镜头动作复杂度、全局设定继承和 Prompt 冲突
- 从需求遵循、可执行性、连贯性、视觉一致性与节奏等维度评分
- 编辑分镜和 Prompt，一键复制并导出 Markdown 制作单
- 无模型密钥时使用可复现的离线导演引擎

## 技术栈

- Next.js 16 / React 19 / TypeScript
- Tailwind CSS 4
- Vercel AI SDK `ToolLoopAgent`
- Zod 结构化输出校验

## 本地运行

需要 Node.js 22.13 或更高版本。

```bash
npm install
npm run dev
```

打开 `http://localhost:3000`。

## 启用真实 AI Agent

项目默认不需要密钥即可演示完整流程。如果需要启用真实模型生成：

```bash
cp .env.example .env.local
```

然后在 `.env.local` 中配置：

```env
AI_GATEWAY_API_KEY=your_key_here
```

未配置密钥或模型调用失败时，接口会自动回退至离线导演引擎，不影响演示和生成前评测。

## 评测边界

当前评分是“生成前可执行性评测”，用于判断分镜与 Prompt 是否清晰、一致、可执行。它不代表最终视频质量。主体稳定性、动作完成度、物理合理性和画面闪烁等指标，必须在上传真实生成视频后进行第二阶段评测。

## 主要目录

```text
app/page.tsx                 产品界面与交互
app/api/director/route.ts    Agent 接口与离线回退
lib/director-agent.ts        ToolLoopAgent 配置
lib/fallback-director.ts     可复现的离线导演引擎
lib/storyboard.ts            输入、分镜与评测数据结构
```

## 验证

```bash
npx tsc --noEmit
npm run build
```
