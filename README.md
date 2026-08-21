# 镜策 FramePilot

一个面向 AIGC 短视频创作者的分镜导演 Agent。它把模糊的创作 Brief 转化为可执行、可评测、可剪辑的短视频方案，并在消耗视频生成额度之前发现高风险镜头。

## 当前能力

- 结构化输入平台、时长、目标受众、创作目标与视觉风格
- 生成创意切口、开场钩子、节奏结构与视觉一致性设定
- 展示每次方案来自真实模型还是离线引擎，并记录路由、结构校验和独立评测阶段
- 自动拆解 3—10 个镜头，并保证镜头总时长严格闭合
- 为每个镜头分别生成图片 Prompt 与视频 Prompt
- 检查单镜头动作复杂度、全局设定继承和 Prompt 冲突
- 通过独立动态规则引擎，从需求遵循、可执行性、连贯性、视觉一致性与节奏等维度评分
- 编辑分镜和 Prompt，标记待评测镜头并一键重新计算分数与风险
- 保存初始方案与每次重新评测结果，支持版本对比和一键恢复
- 使用 D1 自动保存 Brief、当前方案与最近 20 个版本，刷新页面后可恢复
- 在 Vercel 演示环境自动切换为浏览器本地保存，避免伪装成云端持久化
- 将真实生成图片或视频上传到 R2，并按镜头记录模型、复盘维度和第二阶段评分
- 将真实结果中的低分维度转成下一轮生成建议，并可一键写回对应镜头 Prompt
- 对同一镜头的不同模型做质量、可用率、成本和耗时 A/B 对比
- 按即梦、可灵与 Runway 的工作流习惯重组每个镜头的 Prompt
- 在评测结果为最新状态时导出 Markdown、CSV、JSON、SRT 与 TXT 制作包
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

当前评分是“生成前可执行性评测”，由独立规则引擎根据镜头时长、动作复杂度、运镜冲突、Prompt 完整性与全局一致性动态计算，不采用模型自评分。它不代表最终视频质量。主体稳定性、动作完成度、物理合理性和画面闪烁等指标，必须在上传真实生成视频后进行第二阶段评测。

## 主要目录

```text
app/page.tsx                 产品界面与交互
app/api/director/route.ts    Agent 接口与离线回退
lib/director-agent.ts        ToolLoopAgent 配置
lib/evaluate-storyboard.ts   确定性的动态规则评分引擎
lib/fallback-director.ts     可复现的离线导演引擎
lib/generation-review.ts     生成后评分、诊断与模型 A/B 实验
lib/prompt-adapters.ts       多平台 Prompt 工作流适配
lib/export-package.ts        制作包文件生成
lib/storyboard.ts            输入、分镜与评测数据结构
```

## 验证

```bash
npx tsc --noEmit
npm run build
```
