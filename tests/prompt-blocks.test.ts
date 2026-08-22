import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NEXT_RUN_BLOCK,
  REFERENCE_BLOCK,
  appendBlock,
  stripBlock,
} from '../lib/prompt-blocks';

test('重复追加同一段落不会堆积', () => {
  let prompt = '中景，暖光，9:16竖屏';
  prompt = appendBlock(prompt, NEXT_RUN_BLOCK, '\n1. 保持主体一致');
  prompt = appendBlock(prompt, NEXT_RUN_BLOCK, '\n1. 拆短动作链');
  prompt = appendBlock(prompt, NEXT_RUN_BLOCK, '\n1. 降低时序波动');

  assert.equal(prompt.split(NEXT_RUN_BLOCK).length - 1, 1, '只应保留最后一次写入的段落');
  assert.ok(prompt.includes('降低时序波动'));
  assert.ok(!prompt.includes('保持主体一致'));
  assert.ok(prompt.startsWith('中景，暖光，9:16竖屏'));
});

test('摘除一个段落不会连带删掉后面的其他段落', () => {
  const prompt = appendBlock(
    appendBlock('中景，暖光', REFERENCE_BLOCK, '商品参考“红杯”：锁定杯身砖红色'),
    NEXT_RUN_BLOCK,
    '\n1. 保持主体一致',
  );

  const withoutReference = stripBlock(prompt, REFERENCE_BLOCK);
  assert.ok(!withoutReference.includes(REFERENCE_BLOCK));
  assert.ok(withoutReference.includes(NEXT_RUN_BLOCK), '下一轮约束必须保留');
  assert.ok(withoutReference.includes('保持主体一致'));

  const withoutNextRun = stripBlock(prompt, NEXT_RUN_BLOCK);
  assert.ok(withoutNextRun.includes(REFERENCE_BLOCK), '参考素材规则必须保留');
  assert.ok(!withoutNextRun.includes('保持主体一致'));
});

test('两个段落都摘掉后回到原始 Prompt', () => {
  const base = '中景，暖光，9:16竖屏';
  const prompt = appendBlock(
    appendBlock(base, REFERENCE_BLOCK, '商品参考“红杯”'),
    NEXT_RUN_BLOCK,
    '\n1. 保持主体一致',
  );

  assert.equal(stripBlock(stripBlock(prompt, REFERENCE_BLOCK), NEXT_RUN_BLOCK), base);
});
