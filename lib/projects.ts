'use client';

import { z } from 'zod';

/**
 * 工作区此前是单例：localStorage 里只存一个 id，做第二条片子就会覆盖第一条。
 * 这里在它之上加一层项目索引；D1 的 workspaces 表本来就以 id 为主键，
 * 服务端无需改动，多项目只是客户端不再把 id 写死成一个。
 */
export const MAX_PROJECTS = 20;
export const DEFAULT_PROJECT_NAME = '未命名方案';

const INDEX_KEY = 'framepilot-projects';
const LEGACY_ID_KEY = 'framepilot-workspace-id';

export const ProjectMetaSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(60),
  updatedAt: z.number().int().nonnegative(),
});

export const ProjectIndexSchema = z.object({
  version: z.literal(1),
  activeId: z.string().uuid(),
  projects: z.array(ProjectMetaSchema).min(1).max(MAX_PROJECTS),
}).refine(
  (index) => index.projects.some((project) => project.id === index.activeId),
  { message: '当前项目必须存在于项目列表中。' },
);

export type ProjectMeta = z.infer<typeof ProjectMetaSchema>;
export type ProjectIndex = z.infer<typeof ProjectIndexSchema>;

/** 浏览器模式下每个项目各自一份存档，键名与单工作区时代保持兼容。 */
export function workspaceStorageKey(id: string) {
  return `framepilot-workspace-${id}`;
}

export function createProjectMeta(name = DEFAULT_PROJECT_NAME): ProjectMeta {
  return { id: crypto.randomUUID(), name, updatedAt: Date.now() };
}

export function readProjectIndex(): ProjectIndex | null {
  const raw = window.localStorage.getItem(INDEX_KEY);
  if (!raw) return null;
  try {
    const parsed = ProjectIndexSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeProjectIndex(index: ProjectIndex) {
  window.localStorage.setItem(INDEX_KEY, JSON.stringify(index));
}

/**
 * 首次进入建立索引；从单工作区版本升级时沿用原来的 id，
 * 这样老用户的存档会原样变成第一个项目，而不是凭空消失。
 */
export function ensureProjectIndex(): ProjectIndex {
  const existing = readProjectIndex();
  if (existing) return existing;

  const legacyId = window.localStorage.getItem(LEGACY_ID_KEY);
  const candidate: ProjectMeta = legacyId
    ? { id: legacyId, name: DEFAULT_PROJECT_NAME, updatedAt: Date.now() }
    : createProjectMeta();
  // 老 id 不是合法 uuid 时（理论上不会发生）重开一个，不让坏数据卡住启动。
  const first = ProjectMetaSchema.safeParse(candidate).success ? candidate : createProjectMeta();
  const index: ProjectIndex = { version: 1, activeId: first.id, projects: [first] };

  writeProjectIndex(index);
  return index;
}

export function touchProject(
  projects: ProjectMeta[],
  id: string,
  patch: Partial<Pick<ProjectMeta, 'name'>> = {},
): ProjectMeta[] {
  return projects.map((project) =>
    project.id === id ? { ...project, ...patch, updatedAt: Date.now() } : project,
  );
}

/**
 * 方案标题只在项目还叫默认名时自动带入，
 * 用户手动改过名之后就不再被生成结果覆盖。
 */
export function autoNameProjects(projects: ProjectMeta[], id: string, planTitle: string | null) {
  const title = planTitle?.trim();
  if (!title) return projects;
  return projects.map((project) =>
    project.id === id && project.name === DEFAULT_PROJECT_NAME
      ? { ...project, name: title.slice(0, 60) }
      : project,
  );
}

export function removeProject(projects: ProjectMeta[], id: string) {
  return projects.filter((project) => project.id !== id);
}
