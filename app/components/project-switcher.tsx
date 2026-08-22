'use client';

import { useState } from 'react';
import { MAX_PROJECTS, type ProjectMeta } from '../../lib/projects';

function formatUpdatedAt(timestamp: number) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(timestamp));
}

export function ProjectSwitcher({
  projects,
  activeId,
  busy,
  onSwitch,
  onCreate,
  onRename,
  onDelete,
}: {
  projects: ProjectMeta[];
  activeId: string | null;
  busy: boolean;
  onSwitch: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const active = projects.find((project) => project.id === activeId);
  const ordered = [...projects].sort((left, right) => right.updatedAt - left.updatedAt);

  const submitRename = (id: string) => {
    const name = draftName.trim().slice(0, 60);
    if (name) onRename(id, name);
    setRenamingId(null);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((current) => !current)}
        disabled={busy}
        aria-expanded={open}
        aria-label="切换方案"
        className="flex max-w-56 items-center gap-2 rounded-xl border border-black/10 bg-white px-3 py-2 text-left text-xs transition hover:border-black/20 disabled:cursor-not-allowed disabled:opacity-45"
      >
        <span className="min-w-0 flex-1 truncate font-semibold">{active?.name ?? '方案'}</span>
        <span className="shrink-0 text-[10px] text-black/35">{projects.length}/{MAX_PROJECTS}</span>
        <span className="shrink-0 text-black/30">▾</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="absolute left-0 top-11 z-50 w-80 overflow-hidden rounded-2xl border border-black/10 bg-white p-2 shadow-2xl">
            <p className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-black/35">
              我的方案
            </p>
            <div className="max-h-72 overflow-y-auto">
              {ordered.map((project) => {
                const isActive = project.id === activeId;
                if (renamingId === project.id) {
                  return (
                    <div key={project.id} className="flex items-center gap-1.5 px-2 py-1.5">
                      <input
                        autoFocus
                        value={draftName}
                        maxLength={60}
                        onChange={(event) => setDraftName(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') submitRename(project.id);
                          if (event.key === 'Escape') setRenamingId(null);
                        }}
                        className="min-w-0 flex-1 rounded-lg border border-[#1f4f45]/40 px-2 py-1.5 text-xs outline-none"
                      />
                      <button onClick={() => submitRename(project.id)} className="shrink-0 rounded-lg bg-[#1f4f45] px-2 py-1.5 text-[10px] font-semibold text-white">保存</button>
                      <button onClick={() => setRenamingId(null)} className="shrink-0 px-1 text-[10px] text-black/40">取消</button>
                    </div>
                  );
                }
                return (
                  <div
                    key={project.id}
                    className={`group flex items-center gap-1 rounded-xl px-2 ${isActive ? 'bg-[#edf3ef]' : 'hover:bg-[#faf9f6]'}`}
                  >
                    <button
                      onClick={() => {
                        if (!isActive) onSwitch(project.id);
                        setOpen(false);
                      }}
                      className="min-w-0 flex-1 py-2 text-left"
                    >
                      <span className={`block truncate text-xs font-semibold ${isActive ? 'text-[#1f4f45]' : 'text-black/65'}`}>
                        {project.name}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-black/35">
                        {isActive ? '当前方案 · ' : ''}{formatUpdatedAt(project.updatedAt)}
                      </span>
                    </button>
                    <button
                      onClick={() => {
                        setRenamingId(project.id);
                        setDraftName(project.name);
                      }}
                      title="重命名"
                      className="shrink-0 px-1.5 py-1 text-[10px] text-black/35 hover:text-black/70"
                    >
                      改名
                    </button>
                    <button
                      onClick={() => onDelete(project.id)}
                      disabled={projects.length <= 1}
                      title={projects.length <= 1 ? '至少保留一个方案' : '删除方案'}
                      className="shrink-0 px-1.5 py-1 text-[10px] text-[#a44d28] hover:text-[#8c2929] disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      删除
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              onClick={() => {
                onCreate();
                setOpen(false);
              }}
              disabled={projects.length >= MAX_PROJECTS}
              className="mt-1 w-full rounded-xl border border-dashed border-black/15 px-3 py-2.5 text-xs font-semibold text-[#1f4f45] transition hover:border-[#1f4f45]/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {projects.length >= MAX_PROJECTS ? `最多保存 ${MAX_PROJECTS} 个方案` : '+ 新建方案'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
