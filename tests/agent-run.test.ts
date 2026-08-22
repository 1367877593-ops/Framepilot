import assert from 'node:assert/strict';
import test from 'node:test';
import { AGENT_MODEL, AgentRunSchema, createAiAgentRun, createOfflineAgentRun } from '../lib/agent-run';

const seed = {
  id: '86e1a702-78dd-4c38-bc73-e75d81649cf0',
  startedAt: '2026-08-22T01:00:00.000Z',
  durationMs: 420,
};

test('在线运行记录明确真实模型且没有降级原因', () => {
  const run = createAiAgentRun(seed);
  assert.equal(run.engine, 'ai');
  assert.equal(run.model, AGENT_MODEL);
  assert.equal(run.fallbackReason, null);
  assert.equal(run.stages.length, 5);
  assert.ok(run.stages.every((stage) => stage.status === 'completed'));
});

test('运行记录能够标记 DeepSeek V4-Pro 直连', () => {
  const run = createAiAgentRun(seed, 'deepseek-v4-pro', 'DeepSeek');
  assert.equal(run.model, 'deepseek-v4-pro');
  assert.match(run.stages.find((stage) => stage.id === 'routing')?.detail ?? '', /DeepSeek/);
});

test('未配置密钥时明确标记没有发起模型请求', () => {
  const run = createOfflineAgentRun(seed, 'missing-key');
  assert.equal(run.engine, 'offline');
  assert.match(run.fallbackReason ?? '', /没有发起外部模型请求/);
  assert.equal(run.stages.find((stage) => stage.id === 'routing')?.status, 'fallback');
});

test('运行记录拒绝泄露式超长错误信息', () => {
  const run = createOfflineAgentRun(seed, 'model-error');
  assert.equal(AgentRunSchema.safeParse({ ...run, fallbackReason: 'x'.repeat(300) }).success, false);
});
