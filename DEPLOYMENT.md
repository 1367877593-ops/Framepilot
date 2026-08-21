# FramePilot 部署说明

## 1. 环境能力矩阵

| 能力 | 本地开发 | Vercel | Cloudflare Sites |
| --- | --- | --- | --- |
| Next.js 页面与 API | 支持 | 支持 | 支持 |
| 离线导演引擎 | 支持 | 支持 | 支持 |
| AI Gateway | 配置密钥后支持 | 配置密钥后支持 | 配置密钥后支持 |
| 工作区持久化 | Miniflare D1 | 浏览器本地保存 | D1 |
| 素材上传 | Miniflare R2 | 暂未配置 | R2 |

## 2. 环境变量

项目只需要一个可选的服务器端变量：

```env
AI_GATEWAY_API_KEY=
```

- 未配置时使用离线导演引擎。
- 不要使用 `NEXT_PUBLIC_` 前缀，避免密钥进入浏览器代码。
- 不要把 `.env.local` 提交到 GitHub。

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
- 素材上传按钮会被禁用，因为尚未配置对象存储。
- 如需完整生成后素材闭环，应接入 Vercel Blob 或其他对象存储，并替换 `app/api/assets/route.ts` 的平台分支。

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
5. Vercel 页面显示“浏览器本地保存”，素材上传不可用。
6. 生产运行日志没有 5xx 或未处理异常。

## 7. 常见问题

### 页面只有原始文字，没有卡片和布局

检查 `postcss.config.mjs` 是否随源码部署，并确认生成的 CSS 包含 Tailwind utilities。

### 页面一直显示离线导演引擎

确认部署环境已配置 `AI_GATEWAY_API_KEY`，然后重新部署。运行报告会显示具体路由和降级原因。

### Vercel 无法上传视频

这是当前产品边界，不是浏览器故障。Vercel 版本尚未配置对象存储；Cloudflare 完整版使用 R2。
