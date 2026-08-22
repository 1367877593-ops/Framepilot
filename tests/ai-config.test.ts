import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearDeepSeekSessionKey,
  DEEPSEEK_MODEL,
  getAiRuntimeConfig,
  getPublicAiStatus,
  isLocalHostname,
  isUsableSecret,
  setDeepSeekSessionKey,
} from '../lib/ai-config';

test('rejects missing and placeholder API keys', () => {
  assert.equal(isUsableSecret(undefined), false);
  assert.equal(isUsableSecret(''), false);
  assert.equal(isUsableSecret(' your_api_key_here '), false);
  assert.equal(isUsableSecret('xxxxxxxxx'), false);
});

test('accepts a non-placeholder server secret', () => {
  assert.equal(isUsableSecret('gateway-secret-for-test'), true);
});

test('session key stays server-side and public status never exposes it', () => {
  const secret = 'sk-local-memory-only-test-key';
  setDeepSeekSessionKey(secret);
  const runtime = getAiRuntimeConfig();
  const publicStatus = getPublicAiStatus();

  assert.equal(runtime?.apiKey, secret);
  assert.equal(runtime?.model, DEEPSEEK_MODEL);
  assert.equal(runtime?.source, 'session');
  assert.equal(publicStatus.configured, true);
  assert.equal(JSON.stringify(publicStatus).includes(secret), false);

  clearDeepSeekSessionKey();
});

test('local secret setup only recognizes loopback hosts', () => {
  assert.equal(isLocalHostname('localhost'), true);
  assert.equal(isLocalHostname('127.0.0.1'), true);
  assert.equal(isLocalHostname('::1'), true);
  assert.equal(isLocalHostname('framepilot-smoky.vercel.app'), false);
});
