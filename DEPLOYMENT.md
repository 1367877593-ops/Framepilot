# FramePilot 部署说明

## 1. 环境能力矩阵

| 能力 | 本地开发 | Vercel | Cloudflare Sites |
| --- | --- | --- | --- |
| Next.js 页面与 API | 支持 | 支持 | 支持 |
| 离线导演引擎 | 支持 | 支持 | 支持 |
| AI Gateway | 配置密钥后支持 | 配置密钥后支持 | 配置密钥后支持 |
| 工作区持久化 | Miniflare D1 | 浏览器本地保存 | D1 |
| 素材上传 | Miniflare R2 | 浏览器 IndexedDB | R2 |
| 参考素材库 | Miniflare R2 + D1 元数据 | 浏览器 IndexedDB + localStorage 元数据 | R2 + D1 元数据 |

## 2. 环境变量

本地页面支持直接输入 DeepSeek Key。该 Key 验证通过后只保存在当前 Node 进程内存，关闭服务即清除，不需要写入环境文件。

如果需要重启后仍生效，可以使用可选的服务器端变量：

```env
DEEPSEEK_API_KEY=
AI_GATEWAY_API_KEY=

# 真实模型调用的用量闸门（可选，留空用默认值）
AI_RATE_LIMIT_PER_IP=6      # 单 IP 每 10 分钟，默认 6
AI_RATE_LIMIT_PER_DAY=200   # 全站每天，默认 200
```

本地开发时把真实值写入 `.env.local`，不要写入 `.env.example`。`.env.local` 已被 Git 忽略，API Key 只在 `/api/director` 服务端模型调用中使用；`/api/ai/status` 只返回是否配置、提供方、模型名和配置来源，不返回密钥内容。

- 未配置时使用离线导演引擎。
- 不要使用 `NEXT_PUBLIC_` 前缀，避免密钥进入浏览器代码。
- 不要把 `.env.local` 提交到 GitHub。

### 本地密钥输入安全边界

- `POST/DELETE /api/ai/status` 在生产环境直接拒绝，并只接受 loopback 地址的同源请求。
- 提交后只向 DeepSeek 官方 `https://api.deepseek.com/models` 发起一次验证。
- 验证成功后 Key 只保存在服务端内存保险箱，前端立即清空输入框。
- 公开部署若需要模型能力，应在 Vercel 环境变量中配置服务方自己的 Key，不允许访客提交私人 Key。

### 公开部署的成本边界

一旦在环境变量里配置了 Key，`/api/director` 就是一个没有登录、没有验证码的付费接口——任何拿到 URL 的人都可以脚本循环调用，直到账户余额清零。因此该接口设有用量闸门：

- 单 IP 每 10 分钟 6 次，全站每天 200 次，均可通过环境变量调整。
- 超限不返回 429，而是降级到离线导演引擎，并在运行报告里写明是限流还是当日额度用尽。演示版的价值在于任何人点进来都能走完整条流程，把这条路堵死的代价比省下几次调用更大。
- 被单 IP 限流挡下的请求不扣全站配额，避免一个人刷不动却顺手烧光所有人的额度。

**边界说明：** 计数存在进程内存里。Serverless 多实例部署时每个实例各算各的，所以这是「显著抬高滥用成本」，不是精确配额。真正的配额需要 KV / D1 之类的共享存储，属于路线图上「记录 token、调用成本和失败率趋势」那一项。

## 3. 本地开发

```bash
npm install
npm run dev
```

默认地址：[http://localhost:3000](http://localhost:3000)。

## 4. Vercel 部署

仓库中的 `vercel.json` 指定标准 Next.js 构建：

```json
{
  "framework": "nextjs",
  "buildCommand": "npx next build"
}
```

`postcss.config.mjs` 用于让标准 Next.js 构建正确生成 Tailwind CSS。缺少该文件时，页面会只显示无布局的原始 HTML。

### 上线前检查

```bash
npx tsc --noEmit
npm run lint
npm test
VERCEL=1 npx next build
```

### 当前生产地址

[https://framepilot-smoky.vercel.app](https://framepilot-smoky.vercel.app)

### Vercel 能力边界

- 工作区使用浏览器 `localStorage`，只在当前浏览器保存。
- 参考图与生成结果改存浏览器 IndexedDB，全流程可用，但素材只留在当前设备，换设备或清理浏览数据后会丢失。
- 素材 key 以 `local:` 前缀与 R2 路径区分，页面据此决定读取 blob 还是请求接口，两种来源共用同一套类型与体积校验（`lib/asset-types.ts`）。
- 如需跨设备共享素材，应接入 Vercel Blob 或其他对象存储，并替换 `app/api/assets/route.ts` 的平台分支。

## 5. Cloudflare Sites 部署

`.openai/hosting.json` 声明：

- `DB`：D1 工作区数据库。
- `FILES`：R2 素材对象存储。

`vite.config.ts` 使用 Vinext、Sites 和 Cloudflare Vite 插件生成 Worker 产物。构建命令：

```bash
npm run build
```

## 6. 发布后验证

至少检查以下路径和行为：

1. `/` 返回 200，页面样式表也返回 200。
2. 提交 Brief 后 `/api/director` 返回 `plan`、`mode` 和 `agentRun`。
3. 无密钥时运行报告明确显示离线降级原因。
4. 修改镜头后导出按钮被禁用，重新评测后恢复。
5. 启用参考素材后，所有镜头的图片与视频 Prompt 都包含对应一致性锁。
6. Vercel 页面显示“浏览器本地保存”，参考图与生成结果可以正常上传、预览与删除。
7. 时间轴按时长等比铺开；删除镜头后出现缺口，自动补齐可让总时长重新闭合。
8. 生成前评测展示编译前后双分与自主达标率。
7. 生产运行日志没有 5xx 或未处理异常。

## 7. 常见问题

### 页面只有原始文字，没有卡片和布局

检查 `postcss.config.mjs` 是否随源码部署，并确认生成的 CSS 包含 Tailwind utilities。

### 页面一直显示离线导演引擎

确认部署环境已配置 `AI_GATEWAY_API_KEY`，然后重新部署。运行报告会显示具体路由和降级原因。

### Vercel 上传的素材换台设备就看不到了

这是当前产品边界，不是故障。Vercel 版本没有对象存储，素材保存在浏览器 IndexedDB 中，只属于当前设备与当前浏览器。页面会在读取不到时说明原因。Cloudflare 完整版使用 R2，素材跨设备可见。
