export const GATEWAY_MODEL = 'openai/gpt-5.6-terra';
export const DEEPSEEK_MODEL = 'deepseek-v4-pro';

export type AiRuntimeConfig = {
  apiKey: string;
  provider: 'DeepSeek' | 'Vercel AI Gateway';
  model: string;
  source: 'session' | 'environment';
};

type SecretVault = {
  deepseekApiKey?: string;
};

const PLACEHOLDER_VALUES = new Set([
  'your_api_key_here',
  'your_key_here',
  'xxxxxxxxx',
]);

const vaultKey = Symbol.for('framepilot.server-secret-vault');

function getSecretVault() {
  const scope = globalThis as typeof globalThis & { [vaultKey]?: SecretVault };
  scope[vaultKey] ??= {};
  return scope[vaultKey];
}

export function isUsableSecret(value: string | undefined) {
  const normalized = value?.trim();
  return Boolean(normalized && normalized.length >= 12 && !PLACEHOLDER_VALUES.has(normalized.toLowerCase()));
}

export function setDeepSeekSessionKey(value: string) {
  const normalized = value.trim();
  if (!isUsableSecret(normalized) || normalized.length > 300) {
    throw new Error('invalid-api-key');
  }
  getSecretVault().deepseekApiKey = normalized;
}

export function clearDeepSeekSessionKey() {
  delete getSecretVault().deepseekApiKey;
}

export function getAiRuntimeConfig(): AiRuntimeConfig | null {
  const sessionKey = getSecretVault().deepseekApiKey;
  if (isUsableSecret(sessionKey)) {
    return { apiKey: sessionKey!, provider: 'DeepSeek', model: DEEPSEEK_MODEL, source: 'session' };
  }

  if (isUsableSecret(process.env.DEEPSEEK_API_KEY)) {
    return {
      apiKey: process.env.DEEPSEEK_API_KEY!.trim(),
      provider: 'DeepSeek',
      model: DEEPSEEK_MODEL,
      source: 'environment',
    };
  }

  if (isUsableSecret(process.env.AI_GATEWAY_API_KEY)) {
    return {
      apiKey: process.env.AI_GATEWAY_API_KEY!.trim(),
      provider: 'Vercel AI Gateway',
      model: GATEWAY_MODEL,
      source: 'environment',
    };
  }

  return null;
}

export function isLocalHostname(hostname: string) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

export function isLocalSecretSetupRequest(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = request.headers.get('origin');
  if (process.env.NODE_ENV === 'production' || !isLocalHostname(requestUrl.hostname) || !origin) return false;
  try {
    return new URL(origin).origin === requestUrl.origin;
  } catch {
    return false;
  }
}

export function getPublicAiStatus(request?: Request) {
  const config = getAiRuntimeConfig();
  const localSetupAvailable = request
    ? process.env.NODE_ENV !== 'production' && isLocalHostname(new URL(request.url).hostname)
    : process.env.NODE_ENV !== 'production';
  return {
    configured: Boolean(config),
    provider: config?.provider ?? 'DeepSeek',
    model: config?.model ?? DEEPSEEK_MODEL,
    source: config?.source ?? 'none',
    localSetupAvailable,
  } as const;
}
