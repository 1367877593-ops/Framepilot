# 镜策 FramePilot

[![Vercel](https://img.shields.io/badge/Vercel-Live-000000?logo=vercel)](https://framepilot-smoky.vercel.app)
[![CI](https://github.com/1367877593-ops/Framepilot/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/1367877593-ops/Framepilot/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)

面向 AIGC 短视频创作者的分镜导演 Agent：把模糊 Brief 转成可执行分镜、图片/视频 Prompt、生成前评测与真实结果复盘，在消耗视频额度前发现高风险镜头。

> **当前状态：** P0 产品闭环已经完成。没有模型密钥时可使用可复现的离线导演引擎；本地页面可安全接入 DeepSeek V4-Pro，服务器环境也可配置 AI Gateway。Vercel 演示版把工作区与素材保存在浏览器本地，全部功能可用，但数据只留在当前设备。

## 在线体验

- **产品 Demo：** [https://framepilot-smoky.vercel.app](https://framepilot-smoky.vercel.app)

演示版无需任何配置即可走完整条流程：生成分镜、编辑与重新评测、上传参考图与生成结果、导出制作包。

![镜策 FramePilot 产品预览](public/og.png)

## 为什么做这个项目

AIGC 视频的关键成本不只来自生成费用，还来自反复试错。创作者在正式生成前通常缺少三个工具：

1. 把创意拆成单镜头、单动作的可执行方案。
2. 判断 Prompt、运镜、时长和视觉设定是否互相冲突。
3. 用真实生成结果反向修正 Prompt，并比较不同模型的质量和成本。

FramePilot 将这三步串成一个可以演示、评测和迭代的产品闭环。

## 核心工作流

| 阶段 | 用户操作 | 系统输出 | 产品价值 |
| --- | --- | --- | --- |
| 1. 创作 Brief | 选一个模板或直接输入主题、平台、时长、目标、受众和风格 | 标准化导演需求 | 减少需求遗漏 |
| 2. 参考素材 | 上传角色、商品、场景或风格参考图，确认不可变化特征 | 可复用一致性锁 | 降低跨镜头主体漂移 |
| 3. 导演生成 | 启动 Agent | 创意切口、钩子、节奏结构、视觉规范和分镜 | 将模糊想法转为制作方案 |
| 4. 生成前评测 | 查看硬规则与风险 | 动态评分、失败原因和修改建议 | 在消耗额度前发现问题 |
| 5. 编辑与版本 | 修改镜头或 Prompt 并重新评测 | 分数变化、版本记录和一键恢复 | 证明每轮修改是否有效 |
| 6. 平台适配 | 选择即梦、可灵或 Runway | 对应工具的图片/视频 Prompt | 减少跨平台重复整理 |
| 7. 生成后复盘 | 上传结果并按维度评分 | 下一轮 Prompt、模型 A/B 与成本结论 | 用真实结果持续校准 |
| 8. 制作交付 | 选择导出格式 | Markdown、CSV、JSON、SRT、TXT | 衔接生成与剪辑流程 |

## 已实现能力

### 导演与分镜

- 提供 6 个 Brief 模板（品牌氛围、美妆种草、知识口播、探店 Vlog、产品开箱、情绪短片），覆盖三个平台与四类创作目标，点一下填满表单。
- 支持 10—60 秒；离线引擎按时长反推合法镜头数，长片自动拆得更细，而不是生成超过 8 秒的单镜头。
- 自动拆解 3—10 个镜头，并让总时长严格等于目标时长。
- 每个镜头分别生成画面、景别、动作、运镜、转场、旁白和生成方式。
- 将静态首帧 Prompt 与动态视频 Prompt 分开，避免互相污染。
- 建立主体、颜色、光线、画幅和空间关系的一致性锁。
- 在模型输出后增加确定性 Prompt 编译层，只补齐景别、画幅、时长、运镜与稳定性等机械约束，并消除互斥运镜。

### 编译透明度

- 同一份方案评测两次，分别给出编译前原始分、编译后交付分与系统兜底的分差。
- 统计模型自主达标率：全局 5 项 + 每镜头 9 项机械约束中，有多少是模型自己写对的。
- 逐条列出编译层补了什么，精确到镜头与字段；参考素材注入单独标记，不计入自主达标率。
- 硬规则未通过时可一键补齐机械约束，只补景别、画幅、时长、运镜与稳定性锁，不改写画面、动作与旁白。

### 分镜编辑与节奏

- 按时长等比铺开的时间轴：宽度即时长占比，颜色即风险等级，点击色块跳到对应镜头。
- 拆分镜头时时长对半、总时长严格不变，动作链按连接词切成两半。
- 支持复制与删除镜头，并按 3—10 个镜头的上下限守卫，禁用时说明原因。
- 总时长出现缺口时可按当前节奏比例一键补齐，每个镜头保持在 1—8 秒；镜头数量无法承载目标时长时会说明需要先增减镜头。
- 编辑内容或增删镜头都会让评分过期并锁定导出，时间轴同步转为中性色，不用旧结论着色。

### 评测与迭代

- 独立规则引擎重新计算评分，不采用模型自评分。
- 检查总时长、单镜头单动作、冲突运镜、Prompt 分层和全局设定继承。
- 编辑后标记待评测镜头，展示重新评测前后的分数变化。
- 保存最近 20 个方案版本，支持对比与恢复。

### 真实结果复盘

- 按主体一致性、Prompt 还原、细节正确性、动作完成度和时序稳定性评分。
- 把低分维度转成下一轮约束，并一键写回镜头 Prompt。
- 对同一镜头的不同模型比较平均分、可用率、成本、耗时和单个可用结果成本。

### 参考素材与一致性

- 保存最多 12 份角色、商品、场景或风格参考图，一次方案最多启用 4 份，避免 Prompt 过载。
- 为每份素材记录由用户确认的外观描述与不可变化特征，不假装文本模型已经完成视觉识别。
- 将启用规则同步到全部图片 Prompt、视频 Prompt 与 Style Bible，关闭后可清理旧规则。
- 参考图文件存入 R2；没有对象存储时改存浏览器 IndexedDB，演示版同样可以上传与预览。
- 结构化元数据随工作区保存，并进入 Markdown / JSON 制作包。

### 平台与交付

- 提供即梦 / Seedance、可灵 Kling、Runway 三套 Prompt 工作流适配。
- 导出 Markdown 制作单、CSV 分镜表、JSON 项目数据、SRT 字幕和 TXT Prompt 包。
- 展示每次方案来自真实模型还是离线引擎，以及路由、结构校验和独立评测阶段。

## 在线模式与离线模式

| 模式 | 触发条件 | 方案来源 | 评测方式 |
| --- | --- | --- | --- |
| DeepSeek Agent | 本地内存 Key 或服务器配置 `DEEPSEEK_API_KEY` | `ToolLoopAgent` 直连 `deepseek-v4-pro` 生成结构化方案 | 编译前后各评一次，独立规则引擎覆盖模型自评分，并记录系统补齐了多少 |
| AI Gateway Agent | 服务器配置 `AI_GATEWAY_API_KEY` | `ToolLoopAgent` 通过 Gateway 生成结构化方案 | 使用同一 Prompt 编译与独立评测流程 |
| 离线导演引擎 | 无密钥或模型调用失败 | 可复现的镜头蓝图与动态参数拼装 | 使用同一套独立规则引擎 |

页面中的“Agent 运行报告”会明确标记本次使用的引擎和降级原因，不会把模板输出伪装成模型分析。

## 评测边界

生成前评分衡量的是**方案可执行性**，不是最终视频质量。

| 生成前可以判断 | 必须通过真实结果判断 |
| --- | --- |
| 时长是否闭合 | 主体在多帧中是否稳定 |
| 单镜头动作是否过多 | 动作是否真正完成 |
| 运镜指令是否冲突 | 是否出现闪烁、漂移和融化 |
| Prompt 是否缺少关键字段 | 物理运动是否自然 |
| 全局视觉设定是否被继承 | 最终审美是否满足创作者预期 |

## 系统架构

```mermaid
flowchart LR
    A[创作 Brief] --> R[参考素材与一致性锁]
    R --> B[/api/director]
    B --> C{AI 可用?}
    C -->|是| D[ToolLoopAgent]
    C -->|否| E[离线导演引擎]
    D --> F[StoryboardPlan]
    E --> F
    F --> G0[编译前评测 · 原始分]
    F --> P[确定性 Prompt 编译]
    P --> G[编译后评测 · 交付分]
    G0 --> RPT[编译报告 · 自主达标率与补齐明细]
    G --> RPT
    G --> H[编辑与版本]
    H --> I[平台 Prompt 适配]
    H --> J[真实结果复盘]
    J --> K[下一轮 Prompt]
    I --> L[制作包导出]
    K --> G
```

更完整的模块、数据流和运行时说明见 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 仓库结构与文件职责

| 目录 / 文件 | 职责 | 面试时可以展示什么 |
| --- | --- | --- |
| `app/` | Next.js 页面、组件与 API 路由 | 完整产品交互和前后端闭环 |
| `app/page.tsx` | 主工作台、状态管理和工作流编排 | Brief → 分镜 → 评测 → 复盘 |
| `app/components/` | Agent 报告、结果复盘和平台适配组件 | 可解释性、实验设计和工具适配 |
| `app/api/director/` | 真实模型调用与离线降级 | 模型接入、结构化输出和容错 |
| `app/api/workspace/` | 工作区保存接口 | D1 与浏览器本地保存的差异 |
| `app/api/assets/` | 真实图片/视频素材接口 | R2 对象存储和素材绑定 |
| `app/api/references/` | 参考图上传、读取与删除 | R2 文件边界和工作区隔离 |
| `lib/storyboard.ts` | Brief、镜头与方案的 Zod Schema | 数据契约与结构化输出 |
| `lib/director-agent.ts` | `ToolLoopAgent` 配置 | Agent 指令、模型与输出约束 |
| `lib/compile-director-plan.ts` | 模型输出后的确定性 Prompt 编译 | 模型创意与生产规则如何分层 |
| `lib/reference-library.ts` | 参考素材 Schema、角色类型与一致性约束 | 跨镜头一致性产品抽象 |
| `lib/brief-templates.ts` | 六个行业 Brief 模板 | 首次体验与演示覆盖面 |
| `lib/shot-timing.ts` | 时长分配、镜头拆分与时间轴计算 | 用整数步长规避浮点的确定性算法 |
| `lib/asset-types.ts` | 素材类型与体积的唯一事实来源 | 客户端与服务端校验口径一致 |
| `lib/local-asset-store.ts` | 演示版素材的 IndexedDB 存储 | 无对象存储时的能力保全 |
| `lib/fallback-director.ts` | 可复现离线导演引擎 | 无 API Key Demo 与安全降级 |
| `lib/evaluate-storyboard.ts` | 生成前动态评测 | 非模型自评分的确定性 Checker |
| `lib/generation-review.ts` | 生成后评分、诊断和模型 A/B | 数据闭环与成本效率决策 |
| `lib/prompt-adapters.ts` | 即梦、可灵、Runway Prompt 适配 | 多平台产品抽象 |
| `lib/export-package.ts` | 五种制作交付格式 | 从产品结果衔接实际制作 |
| `tests/` | 规则、Schema、时长、素材、导出与存档测试 | 52 项可复现自动测试 |
| `ARCHITECTURE.md` | 技术架构与设计取舍 | 为什么这样拆模块 |
| `PRODUCT_BRIEF.md` | 用户问题、范围和成功指标 | AI 产品经理思考过程 |
| `DEPLOYMENT.md` | 本地、Vercel 与 Cloudflare 部署说明 | 环境差异与上线边界 |
| `.github/workflows/ci.yml` | 自动化检查 | 工程质量和持续集成 |

## 技术栈

- Next.js 16、React 19、TypeScript 5
- Tailwind CSS 4
- Vercel AI SDK `ToolLoopAgent`
- Zod 结构化数据校验
- Cloudflare D1 / R2（完整持久化版本）
- Vercel（在线演示版本）

## 本地运行

需要 Node.js 22.13 或更高版本。

```bash
git clone https://github.com/1367877593-ops/Framepilot.git
cd Framepilot
npm install
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)。

### 启用真实 AI Agent

本地打开页面后，在 Brief 区点击“**接入 Key**”，直接输入 DeepSeek API Key。系统会先通过 DeepSeek 官方 `/models` 接口验证，然后只把 Key 保存在当前本地服务进程的内存中：

- 不写入 Git、项目文件或浏览器 `localStorage`；
- 不在状态接口、错误信息或日志中返回 Key；
- 只允许 `localhost` / `127.0.0.1` 同源页面提交；
- 关闭本地开发服务后自动清除；
- 线上 Vercel 页面不会开放私人 Key 输入接口。

当前直连模型为 DeepSeek 官方 `deepseek-v4-pro`。如果希望重启后仍保留，也可以选择把服务器端变量写入本机 `.env.local`：

```env
DEEPSEEK_API_KEY=your_deepseek_key_here
```

`.env.local` 已被 `.gitignore` 排除；不要添加 `NEXT_PUBLIC_` 前缀。

## 测试与构建

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

当前测试覆盖：动态评测、Prompt 编译与自主达标率、参考素材继承、时长分配与镜头拆分、素材存储边界、评分修复、密钥安全边界、工作区 Schema、真实结果复盘、模型 A/B、平台适配、制作包导出和 Agent 运行记录。

### 编译透明度：这个分数是谁挣来的

生成前评分曾经存在一个结构性问题：确定性 Prompt 编译层会把评测器要检查的字段（画幅、时长、稳定性锁、平台与受众原文）直接补进方案，而评测在编译之后运行。结果是「需求遵循」「视觉一致」「Prompt 清晰」几个维度几乎必然满分——分数反映的是编译层的兜底能力，而不是模型的输出质量。

现在同一份方案会被评测两次，并把差值明确归因：

| 指标 | 含义 |
| --- | --- |
| 编译前原始分 | 模型或离线引擎自己写出的方案得分 |
| 编译后交付分 | 补齐机械约束后交付给用户的方案得分 |
| 自主达标率 | 全局 5 项 + 每镜头 9 项机械约束中，未经补齐即达标的比例 |

以默认的 20 秒咖啡 Brief 为例，离线导演引擎的 50 项机械约束全部自行满足，自主达标率 100%，编译前后同为 99 分，编译层没有做任何补齐——它的 99 分是模板本身挣来的。把其中一个镜头的三条 Prompt 手动删残后，自主达标率降到 86%，编译前 91 分、编译后 99 分，页面会逐条列出这 7 处补齐分别发生在哪个镜头的哪个字段，例如「图片 Prompt 缺少画幅信息 → 补充『9:16竖屏』」。

用户启用参考素材而注入的规则单独标记，不计入自主达标率——那是用户的选择，不是模型的失分。

该分数只代表方案在生成前的结构与可执行性，不代表最终视频画质。

## 部署能力差异

| 能力 | Vercel Demo | Cloudflare Sites 完整版 |
| --- | --- | --- |
| 分镜生成与离线降级 | 支持 | 支持 |
| 生成前评测与版本 | 支持 | 支持 |
| Prompt 适配与导出 | 支持 | 支持 |
| 工作区保存 | 浏览器本地 | D1 云端保存 |
| 参考图与生成结果上传 | 浏览器本地（IndexedDB） | R2 对象存储 |
| 真实模型 | 配置密钥后支持 | 配置密钥后支持 |

具体发布步骤和上线检查见 [DEPLOYMENT.md](DEPLOYMENT.md)。

## 产品路线图

- [x] P0：动态生成前评测、编辑重评、版本记录和工作区保存
- [x] P0：真实结果复盘、Prompt 回写、模型 A/B 和制作包导出
- [x] P0：即梦、可灵、Runway Prompt 工作流适配
- [x] P1：Agent 运行来源、处理阶段和降级原因可验证
- [x] P1：接入 DeepSeek V4-Pro，并展示调用引擎、模型与时延
- [x] P1：参考素材与一致性库，支持 R2 上传与全镜头 Prompt 继承
- [x] P1：编译前后双评分与模型自主达标率，逐条展示编译层补齐明细
- [x] P1：镜头增删拆分、时长自动补齐与分镜时间轴
- [x] P1：演示版素材改存浏览器本地，参考素材与生成复盘全流程可用
- [ ] P1：记录 token、调用成本和失败率趋势
- [ ] P1：为 Vercel 配置持久数据库与对象存储
- [ ] P2：接入图片/视频模型 API，形成自动生成与回传任务
- [ ] P2：建立真实样本集和 Prompt 回归评测

## 进一步阅读

- [产品 Brief](PRODUCT_BRIEF.md)
- [系统架构](ARCHITECTURE.md)
- [部署说明](DEPLOYMENT.md)
