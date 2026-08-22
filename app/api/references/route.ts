import { NextResponse } from 'next/server';
import { getCloudflareEnv } from '../../../lib/cloudflare-env';
import { UploadedAssetSchema } from '../../../lib/generation-review';
import { WorkspaceIdSchema } from '../../../lib/workspace';

const maxFileSize = 10 * 1024 * 1024;
const supportedTypes = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

export async function POST(request: Request) {
  if (process.env.VERCEL) {
    return NextResponse.json(
      { error: 'Vercel 演示版尚未配置对象存储，参考图上传暂不可用。' },
      { status: 503 },
    );
  }

  const formData = await request.formData();
  const file = formData.get('file');
  const workspaceId = WorkspaceIdSchema.safeParse(formData.get('workspaceId'));
  const referenceId = formData.get('referenceId');
  const extension = file instanceof File ? supportedTypes.get(file.type) : undefined;

  if (!(file instanceof File) || !workspaceId.success || typeof referenceId !== 'string' || !referenceId) {
    return NextResponse.json({ error: '参考图或工作区信息不完整。' }, { status: 400 });
  }
  if (!extension) {
    return NextResponse.json({ error: '参考图仅支持 JPG、PNG 和 WebP。' }, { status: 415 });
  }
  if (file.size <= 0 || file.size > maxFileSize) {
    return NextResponse.json({ error: '参考图大小必须在 10MB 以内。' }, { status: 413 });
  }

  const key = `workspaces/${workspaceId.data}/references/${encodeURIComponent(referenceId)}/${crypto.randomUUID()}.${extension}`;
  const env = await getCloudflareEnv();
  await env.FILES.put(key, file.stream(), {
    httpMetadata: { contentType: file.type },
    customMetadata: {
      workspaceId: workspaceId.data,
      referenceId,
      originalName: file.name.slice(0, 180),
    },
  });

  const asset = UploadedAssetSchema.parse({
    key,
    fileName: file.name,
    contentType: file.type,
    size: file.size,
    mediaType: 'image',
  });
  return NextResponse.json({ asset });
}

export async function GET(request: Request) {
  if (process.env.VERCEL) {
    return NextResponse.json({ error: 'Vercel 演示版尚未配置对象存储。' }, { status: 503 });
  }
  const url = new URL(request.url);
  const workspaceId = WorkspaceIdSchema.safeParse(url.searchParams.get('workspaceId'));
  const key = url.searchParams.get('key');
  if (!workspaceId.success || !key || !key.startsWith(`workspaces/${workspaceId.data}/references/`)) {
    return NextResponse.json({ error: '参考图地址无效。' }, { status: 400 });
  }

  const env = await getCloudflareEnv();
  const object = await env.FILES.get(key);
  if (!object) return NextResponse.json({ error: '参考图不存在。' }, { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('cache-control', 'private, max-age=3600');
  return new Response(object.body, { headers });
}

export async function DELETE(request: Request) {
  if (process.env.VERCEL) {
    return NextResponse.json({ error: 'Vercel 演示版没有可删除的云端参考图。' }, { status: 503 });
  }
  const body = (await request.json()) as { workspaceId?: unknown; key?: unknown };
  const workspaceId = WorkspaceIdSchema.safeParse(body.workspaceId);
  const key = typeof body.key === 'string' ? body.key : '';
  if (!workspaceId.success || !key.startsWith(`workspaces/${workspaceId.data}/references/`)) {
    return NextResponse.json({ error: '参考图地址无效。' }, { status: 400 });
  }

  const env = await getCloudflareEnv();
  await env.FILES.delete(key);
  return NextResponse.json({ deleted: true });
}
