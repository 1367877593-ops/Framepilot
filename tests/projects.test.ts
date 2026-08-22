import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';

/** 项目索引依赖 localStorage，这里用最小实现替身跑纯逻辑。 */
class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string) { return this.store.get(key) ?? null; }
  setItem(key: string, value: string) { this.store.set(key, value); }
  removeItem(key: string) { this.store.delete(key); }
  clear() { this.store.clear(); }
}

const storage = new MemoryStorage();
Object.defineProperty(globalThis, 'window', {
  value: { localStorage: storage },
  configurable: true,
  writable: true,
});

const {
  DEFAULT_PROJECT_NAME,
  MAX_PROJECTS,
  ProjectIndexSchema,
  autoNameProjects,
  createProjectMeta,
  ensureProjectIndex,
  readProjectIndex,
  removeProject,
  touchProject,
  workspaceStorageKey,
  writeProjectIndex,
} = await import('../lib/projects');

beforeEach(() => storage.clear());

test('首次进入会建立一个项目索引', () => {
  const index = ensureProjectIndex();

  assert.equal(index.projects.length, 1);
  assert.equal(index.activeId, index.projects[0].id);
  assert.equal(index.projects[0].name, DEFAULT_PROJECT_NAME);
  assert.deepEqual(readProjectIndex(), index, '索引必须落盘');
});

test('从单工作区版本升级时沿用原有 id，老存档不会丢', () => {
  const legacyId = '86e1a702-78dd-4c38-bc73-e75d81649cf0';
  storage.setItem('framepilot-workspace-id', legacyId);
  storage.setItem(workspaceStorageKey(legacyId), '{"schemaVersion":4}');

  const index = ensureProjectIndex();

  assert.equal(index.projects[0].id, legacyId, '第一个项目应当就是原来的工作区');
  assert.equal(index.activeId, legacyId);
  assert.ok(storage.getItem(workspaceStorageKey(legacyId)), '原存档必须原样保留');
});

test('已有索引不会被重复初始化覆盖', () => {
  const first = ensureProjectIndex();
  const renamed = { ...first, projects: touchProject(first.projects, first.activeId, { name: '探店片' }) };
  writeProjectIndex(renamed);

  assert.equal(ensureProjectIndex().projects[0].name, '探店片');
});

test('索引拒绝当前项目不在列表中的坏数据', () => {
  const orphan = createProjectMeta();
  const result = ProjectIndexSchema.safeParse({
    version: 1,
    activeId: createProjectMeta().id,
    projects: [orphan],
  });

  assert.equal(result.success, false);
});

test('方案标题只在项目仍是默认名时自动带入', () => {
  const meta = createProjectMeta();
  const named = autoNameProjects([meta], meta.id, '把时间还给一杯咖啡');
  assert.equal(named[0].name, '把时间还给一杯咖啡');

  const manual = touchProject(named, meta.id, { name: '我自己起的名字' });
  const again = autoNameProjects(manual, meta.id, '另一个方案标题');
  assert.equal(again[0].name, '我自己起的名字', '手动改过名之后不应被生成结果覆盖');
});

test('空标题不会把项目名清掉', () => {
  const meta = createProjectMeta();
  assert.equal(autoNameProjects([meta], meta.id, null)[0].name, DEFAULT_PROJECT_NAME);
  assert.equal(autoNameProjects([meta], meta.id, '   ')[0].name, DEFAULT_PROJECT_NAME);
});

test('删除项目只影响目标项目，且索引有数量上限', () => {
  const a = createProjectMeta('A');
  const b = createProjectMeta('B');

  assert.deepEqual(removeProject([a, b], a.id), [b]);
  assert.equal(
    ProjectIndexSchema.safeParse({
      version: 1,
      activeId: a.id,
      projects: Array.from({ length: MAX_PROJECTS + 1 }, () => createProjectMeta()).concat(a),
    }).success,
    false,
  );
});

test('每个项目的存档键互不相同', () => {
  const a = createProjectMeta();
  const b = createProjectMeta();
  assert.notEqual(workspaceStorageKey(a.id), workspaceStorageKey(b.id));
});
