'use client';

import { useState, type FormEvent } from 'react';

export type AiStatus = {
  configured: boolean;
  provider: string;
  model: string;
  source: 'session' | 'environment' | 'none';
  localSetupAvailable: boolean;
};

type StatusResponse = AiStatus & { error?: string };

export function ApiKeySetup({
  status,
  onStatusChange,
}: {
  status: AiStatus;
  onStatusChange: (status: AiStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const connect = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/ai/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey }),
      });
      const data = (await response.json()) as StatusResponse;
      if (!response.ok) throw new Error(data.error ?? '连接 DeepSeek 失败。');
      setApiKey('');
      onStatusChange(data);
      setOpen(false);
    } catch (caught) {
      setApiKey('');
      setError(caught instanceof Error ? caught.message : '连接 DeepSeek 失败。');
    } finally {
      setSubmitting(false);
    }
  };

  const disconnect = async () => {
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/ai/status', { method: 'DELETE' });
      const data = (await response.json()) as StatusResponse;
      if (!response.ok) throw new Error(data.error ?? '断开连接失败。');
      setApiKey('');
      onStatusChange(data);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '断开连接失败。');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <section role="status" className={`mt-4 rounded-xl border px-3 py-3 text-[11px] leading-5 ${status.configured ? 'border-[#1f4f45]/12 bg-[#edf3ef] text-[#1f4f45]' : 'border-[#c4663d]/15 bg-[#fff0e7] text-[#8f4528]'}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <strong>{status.configured ? '真实大模型通道已就绪' : '当前仍会使用离线导演引擎'}</strong>
            <span className="block opacity-70">{status.configured ? `${status.model} · ${status.provider}` : '接入 DeepSeek V4-Pro 后即可生成真实 AI 分镜。'}</span>
          </div>
          {status.localSetupAvailable && (
            <button type="button" onClick={() => { setError(''); setOpen(true); }} className="shrink-0 rounded-lg bg-white px-2.5 py-1.5 font-semibold shadow-sm">
              {status.source === 'session' ? '更换 Key' : '接入 Key'}
            </button>
          )}
        </div>
        {status.source === 'session' && (
          <button type="button" onClick={disconnect} disabled={submitting} className="mt-2 text-[10px] font-semibold underline decoration-current/25 underline-offset-4 disabled:opacity-40">断开并立即清除内存 Key</button>
        )}
      </section>

      {open && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-black/45 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="deepseek-key-title" className="w-full max-w-md rounded-[24px] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#1f4f45]">Local secret vault</p><h2 id="deepseek-key-title" className="mt-1 text-xl font-semibold">接入 DeepSeek V4-Pro</h2></div>
              <button type="button" onClick={() => { setApiKey(''); setOpen(false); }} aria-label="关闭" className="grid h-8 w-8 place-items-center rounded-full bg-[#f2eee5] text-black/45">×</button>
            </div>
            <div className="mt-4 rounded-xl bg-[#edf3ef] p-3 text-[11px] leading-5 text-[#1f4f45]">
              Key 仅通过本机同源接口发送到 DeepSeek 官方进行验证，成功后只保存在当前服务进程内存中；不写入 Git、文件、localStorage 或日志，关闭服务即清除。
            </div>
            <form onSubmit={connect} className="mt-5">
              <label htmlFor="deepseek-api-key" className="text-[11px] font-semibold text-black/45">DeepSeek API Key</label>
              <input id="deepseek-api-key" type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} autoComplete="off" spellCheck={false} placeholder="sk-••••••••••••••••" className="mt-2 w-full rounded-xl border border-black/10 bg-[#faf9f6] px-3 py-3 font-mono text-sm outline-none focus:border-[#1f4f45]/50" autoFocus />
              {error && <p role="alert" className="mt-3 rounded-xl bg-[#fff0e7] px-3 py-2.5 text-xs leading-5 text-[#8f4528]">{error}</p>}
              <button type="submit" disabled={submitting || apiKey.trim().length < 12} className="mt-4 w-full rounded-xl bg-[#1f4f45] px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">{submitting ? '正在安全验证…' : '验证并仅在本机启用'}</button>
            </form>
            <p className="mt-3 text-center text-[10px] leading-4 text-black/35">不会显示、回传或恢复已提交的 Key。</p>
          </section>
        </div>
      )}
    </>
  );
}
