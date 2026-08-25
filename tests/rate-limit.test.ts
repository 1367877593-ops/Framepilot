import assert from 'node:assert/strict';
import test from 'node:test';
import { clientKey, resetAiQuota, takeAiQuota } from '../lib/rate-limit';

const requestFrom = (ip: string) =>
  new Request('https://framepilot.example/api/director', {
    method: 'POST',
    headers: { 'x-forwarded-for': ip },
  });

test('同一个 IP 超过窗口上限后被挡下', () => {
  resetAiQuota();
  const request = requestFrom('203.0.113.7');

  for (let index = 0; index < 6; index += 1) {
    assert.equal(takeAiQuota(request).allowed, true, `第 ${index + 1} 次应放行`);
  }

  const blocked = takeAiQuota(request);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.allowed === false && blocked.scope, 'ip');
});

test('窗口过期后额度恢复', () => {
  resetAiQuota();
  const request = requestFrom('203.0.113.8');
  const start = Date.now();

  for (let index = 0; index < 6; index += 1) takeAiQuota(request, start);
  assert.equal(takeAiQuota(request, start).allowed, false);

  const later = start + 11 * 60 * 1000;
  assert.equal(takeAiQuota(request, later).allowed, true);
});

test('被单 IP 限流挡下时不扣全站配额', () => {
  resetAiQuota();
  const noisy = requestFrom('203.0.113.9');
  const start = Date.now();

  // 用光这个 IP 的额度，再多打 40 次都应该被挡在 ip 级
  for (let index = 0; index < 6; index += 1) takeAiQuota(noisy, start);
  for (let index = 0; index < 40; index += 1) {
    const verdict = takeAiQuota(noisy, start);
    assert.equal(verdict.allowed === false && verdict.scope, 'ip');
  }

  // 全站配额没有被这 40 次白白烧掉，别人仍然打得动
  const other = requestFrom('198.51.100.4');
  assert.equal(takeAiQuota(other, start).allowed, true);
});

test('不同 IP 各自独立计数', () => {
  resetAiQuota();
  const start = Date.now();
  const first = requestFrom('198.51.100.1');
  for (let index = 0; index < 6; index += 1) takeAiQuota(first, start);

  assert.equal(takeAiQuota(first, start).allowed, false);
  assert.equal(takeAiQuota(requestFrom('198.51.100.2'), start).allowed, true);
});

test('取不到 IP 时归入同一个匿名桶而不是全部放行', () => {
  resetAiQuota();
  const anonymous = new Request('https://framepilot.example/api/director', { method: 'POST' });
  assert.equal(clientKey(anonymous), 'unknown');

  const start = Date.now();
  for (let index = 0; index < 6; index += 1) takeAiQuota(anonymous, start);
  assert.equal(takeAiQuota(anonymous, start).allowed, false);
});
