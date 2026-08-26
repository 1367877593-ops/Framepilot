/**
 * 真实模型调用的用量闸门。
 *
 * 线上演示版把 DeepSeek Key 配在服务器环境变量里，而 /api/director 没有登录、
 * 没有验证码。任何人拿到公开 URL 都可以脚本循环 POST，直到账户余额清零——
 * 这不是理论风险，是一个对公网开放的付费接口。
 *
 * 超限时不返回 429，而是降级到离线导演引擎：演示版的价值在于任何人点进来都能
 * 走完整条流程，把这条路堵死比省下几次调用的代价更大。降级原因会写进运行报告，
 * 不会伪装成模型输出。
 *
 * 注意边界：计数存在进程内存里。Serverless 多实例部署时每个实例各算各的，
 * 因此这是「显著抬高滥用成本」，不是「精确配额」。真正的配额需要 KV / D1 之类的
 * 共享存储，那属于 P1 待办里的「记录 token、调用成本和失败率趋势」。
 */

type Bucket = { count: number; resetAt: number };

const PER_IP_WINDOW_MS = 10 * 60 * 1000;
const DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;

const vaultKey = Symbol.for('framepilot.ai-usage-gate');

type Vault = { perIp: Map<string, Bucket>; global: Bucket };

function getVault(): Vault {
  const scope = globalThis as typeof globalThis & { [vaultKey]?: Vault };
  scope[vaultKey] ??= { perIp: new Map(), global: { count: 0, resetAt: Date.now() + DAILY_WINDOW_MS } };
  return scope[vaultKey];
}

function readLimit(name: string, fallback: number) {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** 单个 IP 在 10 分钟窗口内允许的真实模型调用次数。 */
const perIpLimit = () => readLimit('AI_RATE_LIMIT_PER_IP', 6);
/** 全站每天允许的真实模型调用次数，主要用来兜住账单。 */
const dailyLimit = () => readLimit('AI_RATE_LIMIT_PER_DAY', 200);

/** 取调用方 IP。取不到时归到同一个匿名桶，宁可误伤也不放行未知来源。 */
export function clientKey(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

function take(bucket: Bucket, limit: number, windowMs: number, now: number) {
  if (now >= bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + windowMs;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

export type QuotaVerdict = { allowed: true } | { allowed: false; scope: 'ip' | 'global' };

/**
 * 申请一次真实模型调用额度。
 * 只有真的要打模型时才调用它——离线引擎不消耗额度，也就不该计数。
 */
export function takeAiQuota(request: Request, now = Date.now()): QuotaVerdict {
  const vault = getVault();

  if (!take(vault.global, dailyLimit(), DAILY_WINDOW_MS, now)) {
    return { allowed: false, scope: 'global' };
  }

  const key = clientKey(request);
  const bucket = vault.perIp.get(key) ?? { count: 0, resetAt: now + PER_IP_WINDOW_MS };
  vault.perIp.set(key, bucket);
  if (!take(bucket, perIpLimit(), PER_IP_WINDOW_MS, now)) {
    // 已经从全站桶里扣过了，被单 IP 限流挡下就要还回去，否则一个人刷不动
    // 却能顺手把全站配额烧光。
    vault.global.count = Math.max(0, vault.global.count - 1);
    return { allowed: false, scope: 'ip' };
  }

  // 内存里的 IP 桶不能无限长：过期的直接丢掉。
  if (vault.perIp.size > 5000) {
    for (const [entryKey, entry] of vault.perIp) {
      if (now >= entry.resetAt) vault.perIp.delete(entryKey);
    }
  }

  return { allowed: true };
}

/** 仅供测试使用：清空进程内的计数。 */
export function resetAiQuota() {
  const scope = globalThis as typeof globalThis & { [vaultKey]?: Vault };
  delete scope[vaultKey];
}
