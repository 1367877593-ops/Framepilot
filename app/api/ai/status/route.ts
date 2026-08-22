import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  clearDeepSeekSessionKey,
  getPublicAiStatus,
  isLocalSecretSetupRequest,
  setDeepSeekSessionKey,
} from '../../../../lib/ai-config';

export const dynamic = 'force-dynamic';

const SecretInputSchema = z.object({
  apiKey: z.string().trim().min(12).max(300),
});

const secureHeaders = {
  'Cache-Control': 'no-store, max-age=0',
  Pragma: 'no-cache',
  'Referrer-Policy': 'no-referrer',
};

export async function GET(request: Request) {
  return NextResponse.json(getPublicAiStatus(request), { headers: secureHeaders });
}

export async function POST(request: Request) {
  if (!isLocalSecretSetupRequest(request)) {
    return NextResponse.json({ error: '密钥输入只允许在本机开发页面使用。' }, { status: 403, headers: secureHeaders });
  }

  const parsed = SecretInputSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'API Key 格式不完整。' }, { status: 400, headers: secureHeaders });
  }

  const validation = await fetch('https://api.deepseek.com/models', {
    headers: { Authorization: `Bearer ${parsed.data.apiKey}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  }).catch(() => null);

  if (!validation?.ok) {
    return NextResponse.json(
      { error: 'DeepSeek 未通过此 Key 的验证，请检查 Key 和账户余额后重试。' },
      { status: 401, headers: secureHeaders },
    );
  }

  setDeepSeekSessionKey(parsed.data.apiKey);
  return NextResponse.json(getPublicAiStatus(request), { headers: secureHeaders });
}

export async function DELETE(request: Request) {
  if (!isLocalSecretSetupRequest(request)) {
    return NextResponse.json({ error: '密钥管理只允许在本机开发页面使用。' }, { status: 403, headers: secureHeaders });
  }
  clearDeepSeekSessionKey();
  return NextResponse.json(getPublicAiStatus(request), { headers: secureHeaders });
}
