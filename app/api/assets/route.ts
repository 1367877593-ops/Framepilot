import { NextResponse } from 'next/server';
import { getCloudflareEnv } from '../../../lib/cloudflare-env';
import { UploadedAssetSchema } from '../../../lib/generation-review';
import { WorkspaceIdSchema } from '../../../lib/workspace';

const maxFileSize = 50 * 1024 * 1024;
const supportedTypes = new Map([
  ['image/jpeg', { mediaType: 'image' as const, extension: 'jpg' }],
  ['image/png', { mediaType: 'image' as const, extension: 'png' }],
  ['image/webp', { mediaType: 'image' as const, extension: 'webp' }],
  ['video/mp4', { mediaType: 'video' as const, extension: 'mp4' }],
  ['video/webm', { mediaType: 'video' as const, extension: 'webm' }],
  ['video/quicktime', { mediaType: 'video' as const, extension: 'mov' }],
]);

export async function POST(request: Request) {
  if (process.env.VERCEL) {
    return NextResponse.json(
      { error: 'Vercel 演示版尚未配置对象存储，真实素材上传暂不可用。' },
      { status: 503 },
    );
  }
  const formData = await request.formData();
  const file = formData.get('file');
  const workspaceId = WorkspaceIdSchema.safeParse(formData.get('workspaceId'));
  const shotId = formData.get('shotId');
  const fileType = file instanceof File ? supportedTypes.get(file.type) : undefined;

  if (!(file instanceof File) || !workspaceId.success || typeof shotId !== 'string' || !shotId) {
    return NextResponse.json({ error: '素材、工作区或镜头信息不完整。' }, { status: 400 });
  }
  if (!fileType) {
    return NextResponse.json({ error: '仅支持 JPG、PNG、WebP、MP4、WebM 和 MOV。' }, { status: 415 });
  }
  if (file.size <= 0 || file.size > maxFileSize) {
    return NextResponse.json({ error: '素材大小必须在 50MB 以内。' }, { status: 413 });
  }

  const key = `workspaces/${workspaceId.data}/shots/${encodeURIComponent(shotId)}/${crypto.randomUUID()}.${fileType.extension}`;
  const env = await getCloudflareEnv();
  await env.FILES.put(key, file.stream(), {
    httpMetadata: { contentType: file.type },
    customMetadata: {
      workspaceId: workspaceId.data,
      shotId,
      originalName: file.name.slice(0, 180),
    },
  });

  const asset = UploadedAssetSchema.parse({
    key,
    fileName: file.name,
    contentType: file.type,
    size: file.size,
    mediaType: fileType.mediaType,
  });
  return NextResponse.json({ asset });
}

export async function GET(request: Request) {
  if (process.env.VERCEL) {
    return NextResponse.json(
      { error: 'Vercel 演示版尚未配置对象存储。' },
      { status: 503 },
    );
  }
  const url = new URL(request.url);
  const workspaceId = WorkspaceIdSchema.safeParse(url.searchParams.get('workspaceId'));
  const key = url.searchParams.get('key');
  if (!workspaceId.success || !key || !key.startsWith(`workspaces/${workspaceId.data}/`)) {
    return NextResponse.json({ error: '素材地址无效。' }, { status: 400 });
  }

  const env = await getCloudflareEnv();
  const object = await env.FILES.get(key);
  if (!object) return NextResponse.json({ error: '素材不存在。' }, { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('cache-control', 'private, max-age=3600');
  return new Response(object.body, { headers });
}
