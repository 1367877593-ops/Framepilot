import assert from 'node:assert/strict';
import test from 'node:test';
import { createFallbackPlan } from '../lib/fallback-director';
import type { DirectorInput } from '../lib/storyboard';
import {
  MAX_WORKSPACE_VERSIONS,
  WorkspacePayloadSchema,
  WorkspaceSaveSchema,
} from '../lib/workspace';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作清晨氛围短片，用一杯咖啡表达慢下来',
  platform: '小红书',
  duration: 20,
  goal: '品牌展示',
  audience: '22到30岁的都市女性',
  style: '温暖治愈的新中式电影感',
};

test('工作区存档能够校验完整方案和版本', () => {
  const plan = createFallbackPlan(input);
  const payload = {
    schemaVersion: 1,
    form: input,
    plan,
    evaluationInput: input,
    versions: [
      {
        id: 'version-12345678',
        number: 1,
        createdAt: '23:30:00',
        trigger: 'initial',
        editedShots: 0,
        plan,
      },
    ],
    activeVersionId: 'version-12345678',
    mode: 'offline',
    note: '离线导演引擎',
  } as const;

  const parsedPayload = WorkspacePayloadSchema.safeParse(payload);
  assert.equal(parsedPayload.success, true);
  assert.equal(parsedPayload.success && parsedPayload.data.schemaVersion, 4);
  assert.deepEqual(parsedPayload.success && parsedPayload.data.generationReviews, []);
  assert.deepEqual(parsedPayload.success && parsedPayload.data.referenceAssets, []);
  assert.equal(parsedPayload.success && parsedPayload.data.lastAgentRun, null);
  assert.equal(parsedPayload.success && parsedPayload.data.lastCompileReport, null);
  assert.equal(
    WorkspaceSaveSchema.safeParse({ id: '86e1a702-78dd-4c38-bc73-e75d81649cf0', payload }).success,
    true,
  );
});

test('工作区拒绝无效标识和超过上限的版本记录', () => {
  const plan = createFallbackPlan(input);
  const versions = Array.from({ length: MAX_WORKSPACE_VERSIONS + 1 }, (_, index) => ({
    id: `version-${index + 10000000}`,
    number: index + 1,
    createdAt: '23:30:00',
    trigger: 'reevaluation' as const,
    editedShots: 1,
    plan,
  }));
  const payload = {
    schemaVersion: 1,
    form: input,
    plan,
    evaluationInput: input,
    versions,
    activeVersionId: versions.at(-1)?.id ?? null,
    mode: 'offline',
    note: '',
  };

  assert.equal(WorkspacePayloadSchema.safeParse(payload).success, false);
  assert.equal(WorkspaceSaveSchema.safeParse({ id: 'not-a-uuid', payload }).success, false);
});
