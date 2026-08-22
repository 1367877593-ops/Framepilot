# FramePilot 系统架构

## 1. 架构目标

- 让模型生成、确定性评测和真实结果复盘彼此独立。
- 在没有模型密钥时仍能完整演示产品流程。
- 保证所有关键输出都有结构化数据契约和可复现测试。
- 同时支持 Vercel 在线 Demo 与 Cloudflare D1/R2 完整能力。

## 2. 总体数据流

```mermaid
sequenceDiagram
    participant U as 用户
    participant UI as Next.js 工作台
    participant API as Director API
    participant AI as ToolLoopAgent
    participant FB as 离线导演引擎
    participant PC as Prompt 编译器
    participant EV as 规则评测引擎
    participant ST as 工作区存储

    U->>UI: 提交 Brief 与启用的参考素材规则
    UI->>API: POST /api/director
    alt AI Gateway 可用
        API->>AI: 生成结构化 StoryboardPlan
        AI-->>API: Zod 校验后的方案
    else 无密钥或调用失败
        API->>FB: 生成可复现方案
        FB-->>API: StoryboardPlan
    end
    API->>EV: 先对未编译方案评一次（模型原始分）
    API->>PC: 补齐机械约束并继承参考素材锁
    PC->>EV: 重新计算评分与风险（交付分）
    EV-->>UI: 最终方案 + AgentRun + 编译报告
    UI->>ST: 自动保存方案和版本
    U->>UI: 编辑镜头 / 上传结果 / 重新评测
    UI->>EV: 执行确定性检查
    EV-->>UI: 分数变化和下一轮建议
```

## 3. 模块划分

| 模块 | 入口 | 责任 |
| --- | --- | --- |
| 产品工作台 | `app/page.tsx` | 管理 Brief、方案、版本、标签页和导出交互 |
| 导演接口 | `app/api/director/route.ts` | 校验输入、路由在线/离线引擎、统一返回 |
| 真实 Agent | `lib/director-agent.ts` | 定义模型、Agent 指令和结构化输出 |
| Prompt 编译 | `lib/compile-director-plan.ts` | 补齐机械字段、清理冲突运镜、继承参考素材锁，并记录每一处补齐 |
| 时长与镜头结构 | `lib/shot-timing.ts` | 时长重分配、镜头拆分、时间轴计算 |
| 离线引擎 | `lib/fallback-director.ts` | 根据主题和参数生成可复现分镜 |
| 规则评测 | `lib/evaluate-storyboard.ts` | 计算维度分、硬规则、风险和镜头问题 |
| 结果复盘 | `lib/generation-review.ts` | 真实结果评分、诊断、Prompt 回写和模型 A/B |
| Prompt 适配 | `lib/prompt-adapters.ts` | 生成即梦、可灵和 Runway 工作流版本 |
| 制作包导出 | `lib/export-package.ts` | 生成 Markdown、CSV、JSON、SRT 和 TXT |
| 工作区契约 | `lib/workspace.ts` | 版本、复盘记录和 AgentRun 的存档 Schema |
| 项目索引 | `lib/projects.ts` | 多方案的列表、当前项目、迁移与删除清理 |
| 素材接口 | `app/api/assets/route.ts` | 校验并保存真实图片或视频 |
| 参考素材库 | `lib/reference-library.ts`、`app/api/references/route.ts` | 保存参考图元数据、限制启用数量并隔离 R2 文件路径 |
| 素材类型契约 | `lib/asset-types.ts` | 类型与体积的唯一事实来源，客户端与服务端共用 |
| 本地素材存储 | `lib/local-asset-store.ts` | 无对象存储时把素材存入 IndexedDB |

## 4. 数据契约

`lib/storyboard.ts` 使用 Zod 定义三层核心对象：

1. `DirectorInput`：主题、平台、时长、目标、受众、风格。
2. `Shot`：画面、景别、动作、运镜、旁白、双层 Prompt、风险。
3. `StoryboardPlan`：创意概要、视觉规范、镜头数组和评测结果。

模型输出、离线输出、API 返回和工作区保存共用同一套 Schema，避免不同路径产生不兼容数据。工作区 V3 新增参考素材元数据，V4 新增编译报告，并自动兼容 V1 / V2 / V3 存档。

## 5. 为什么不采用模型自评分

大模型既生成方案又给方案评分，会产生一致性偏差，而且相同输入可能得到不同分数。FramePilot 的做法是：

- 模型只负责生成候选方案。
- 规则引擎根据时长、动作数量、运镜冲突、Prompt 完整度和一致性锁重新评分。
- 真实视频质量由第二阶段人工复盘记录。

这样得到的生成前评分可以重复运行、编写单元测试，也便于解释每个扣分原因。

### 编译层曾经污染过这套评分

规则引擎解决了「模型不该给自己打分」，但没有解决「编译层替模型答题」。确定性 Prompt 编译会把评测器要检查的字段直接补进方案，而评测在编译之后运行，于是几个维度必然满分。

现在的做法是对同一份方案评两次：编译前的原始分反映模型自身水平，编译后的交付分反映用户拿到的方案质量，两者之差全部由 `CompileReport` 中的补齐记录解释。机械约束被显式拆成检查点（全局 5 项 + 每镜头 9 项），模型自行满足即计入自主达标率；用户启用参考素材而注入的规则标记为 `kind='reference'`，不计入达标率。

## 6. Agent 运行可解释性

每次生成都会保存 `AgentRun`：

- 使用真实模型还是离线引擎。
- 模型或引擎名称。
- Brief 校验、引擎路由、方案生成、结构校验、独立评测五个阶段。
- 是否发生降级及安全化后的原因。
- 整体执行耗时。

这里只展示可审计的运行事件，不展示或伪造模型的隐藏思考过程。

## 7. 持久化策略

| 环境 | 方案与版本 | 图片 / 视频 |
| --- | --- | --- |
| Cloudflare Sites | D1 | R2 |
| Vercel Demo | 浏览器 `localStorage` | 浏览器 `IndexedDB` |

工作区以 id 为主键，因此多方案不需要改动服务端：D1 表天然按 id 隔离，浏览器模式则按 id 分键存储。客户端另存一份项目索引，记录方案列表与当前方案。
| 本地开发 | Miniflare D1 | Miniflare R2 |

Vercel 在工作区接口返回 `501 + storage: browser` 后，客户端会自动切换为浏览器本地保存，并在页面顶部明确展示。

## 8. 失败与降级

- 输入不完整：API 返回 400，并提示补充 Brief。
- 无模型密钥：不发起外部请求，直接使用离线引擎。
- 模型调用失败：记录安全化降级原因，使用离线方案。
- 分镜被编辑：标记评分已过期，重新评测前禁止导出。
- 无对象存储：素材改存浏览器 IndexedDB，并明确提示只保存在当前设备。
- 本地素材读不到（换设备或清理浏览数据）：说明原因而不是显示裂图。
- 浏览器存储配额超限：提示先删除素材而不是静默失败。
- 工作区数据不合法：拒绝读取，避免错误状态污染页面。
- 项目索引损坏或当前方案不在列表中：Schema 直接拒绝并重建索引，不让坏数据卡住启动。
- 切换方案：先停止自动保存再切换 id，并整体替换全部状态，避免上一个方案的内容漏进下一个。

## 9. 测试策略

`tests/` 覆盖以下稳定行为：

- 完整方案通过规则检查，缺陷会导致对应扣分。
- 修复缺陷后分数可以恢复。
- 工作区 Schema 兼容旧版本并限制记录数量。
- 参考素材只接受图片、最多保存 12 份且最多启用 4 份，并可从全部 Prompt 中同步或清理。
- 图片和视频使用不同复盘维度。
- 模型 A/B 能区分质量冠军、成本冠军和综合推荐。
- Prompt 适配器保留所有镜头并遵循平台差异。
- CSV 转义、SRT 时间轴和五类制作包正确生成。
- AgentRun 明确在线、离线和降级状态。
- 完整方案的自主达标率为满分且不产生补齐；缺字段方案会拉开编译前后分差并记录每一处补齐。
- 时长重分配精确闭合、镜头数量无法承载目标时长时拒绝分配、拆分保持总时长不变。
- 时间轴等比铺开、缺口与超出刻度线的占比计算正确。
- 本地素材 key 通过与 R2 相同的素材校验，且不会与 R2 路径互相误判。
