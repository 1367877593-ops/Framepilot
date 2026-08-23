import { NextResponse } from 'next/server';
import { getCloudflareEnv } from '../../../lib/cloudflare-env';
import {
  WorkspaceIdSchema,
  WorkspacePayloadSchema,
  WorkspaceSaveSchema,
} from '../../../lib/workspace';

let schemaPromise: Promise<void> | null = null;

async function ensureWorkspaceTable() {
  schemaPromise ??= getCloudflareEnv().then((env) => env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY NOT NULL,
        payload TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `).run()).then(() => undefined);

  try {
    await schemaPromise;
  } catch (error) {
    schemaPromise = null;
    throw error;
  }
}

export async function GET(request: Request) {
  const id = WorkspaceIdSchema.safeParse(new URL(request.url).searchParams.get('id'));
  if (!id.success) {
    return NextResponse.json({ error: '工作区标识无效。' }, { status: 400 });
  }

  if (process.env.VERCEL) {
    return NextResponse.json(
      { error: '当前部署使用浏览器本地工作区。', storage: 'browser' },
      { status: 501 },
    );
  }

  await ensureWorkspaceTable();
  const env = await getCloudflareEnv();
  const row = await env.DB.prepare('SELECT payload, updated_at FROM workspaces WHERE id = ?')
    .bind(id.data)
    .first<{ payload: string; updated_at: number }>();

  if (!row) {
    return NextResponse.json({ error: '尚未保存工作区。' }, { status: 404 });
  }

  let decodedPayload: unknown;
  try {
    decodedPayload = JSON.parse(row.payload);
  } catch {
    return NextResponse.json({ error: '已保存的工作区数据无法解析。' }, { status: 500 });
  }
  const payload = WorkspacePayloadSchema.safeParse(decodedPayload);
  if (!payload.success) {
    return NextResponse.json({ error: '已保存的工作区数据无法读取。' }, { status: 500 });
  }

  return NextResponse.json({ payload: payload.data, updatedAt: row.updated_at });
}

export async function PUT(request: Request) {
  const body = WorkspaceSaveSchema.safeParse(await request.json());
  if (!body.success) {
    return NextResponse.json({ error: '工作区数据不完整。' }, { status: 400 });
  }


  if (process.env.VERCEL) {
    return NextResponse.json(
      { error: '当前部署使用浏览器本地工作区。', storage: 'browser' },
      { status: 501 },
    );
  }

  await ensureWorkspaceTable();
  const env = await getCloudflareEnv();
  const updatedAt = Date.now();
  await env.DB.prepare(`
    INSERT INTO workspaces (id, payload, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      payload = excluded.payload,
      updated_at = excluded.updated_at
  `)
    .bind(body.data.id, JSON.stringify(body.data.payload), updatedAt)
    .run();

  return NextResponse.json({ saved: true, updatedAt });
}

export async function DELETE(request: Request) {
  const id = WorkspaceIdSchema.safeParse(new URL(request.url).searchParams.get('id'));
  if (!id.success) {
    return NextResponse.json({ error: '工作区标识无效。' }, { status: 400 });
  }

  if (process.env.VERCEL) {
    return NextResponse.json(
      { error: '当前部署使用浏览器本地工作区。', storage: 'browser' },
      { status: 501 },
    );
  }

  await ensureWorkspaceTable();
  const env = await getCloudflareEnv();
  await env.DB.prepare('DELETE FROM workspaces WHERE id = ?').bind(id.data).run();

  return NextResponse.json({ deleted: true });
}
