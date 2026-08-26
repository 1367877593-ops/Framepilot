import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDirectorPlan } from '../lib/compile-director-plan';
import { FAILURE_SYMPTOMS, diagnoseFailure } from '../lib/failure-diagnosis';
import { createFallbackPlan } from '../lib/fallback-director';
import { applyShotFix } from '../lib/shot-fixes';
import type { DirectorInput } from '../lib/storyboard';

const input: DirectorInput = {
  idea: '为一家新中式咖啡店制作一条 20 秒短片，希望安静克制。',
  platform: '小红书', duration: 20, goal: '品牌展示',
  audience: '22到32岁关注生活方式的城市女性', style: '安静克制',
};

const shot = () => compileDirectorPlan(input, createFallbackPlan(input)).plan.shots[0];

test('口语化的描述也能命中：用户不会说「主体形变」', () => {
  for (const text of ['手指怪怪的', '像张照片，几乎不动', '画面一直在闪', '背景一直在变', '文字全是乱码']) {
    assert.ok(diagnoseFailure(text, shot()).length > 0, `没命中：${text}`);
  }
});

test('一段描述可以同时命中多个症状', () => {
  const issues = diagnoseFailure('手指糊成一团，而且背景一直在变', shot());
  const codes = issues.map((issue) => issue.code);
  assert.ok(codes.includes('failure:hands'));
  assert.ok(codes.includes('failure:background-drift'));
});

test('命中不了时明说，不假装看懂了', () => {
  const issues = diagnoseFailure('总之就是不太行', shot());
  assert.equal(issues.length, 1);
  assert.equal(issues[0].code, 'failure:unrecognized');
  assert.equal(issues[0].autoFix, undefined);
  assert.match(issues[0].message, /没有匹配到已知的失败模式/);
});

test('空描述不产生任何诊断', () => {
  assert.deepEqual(diagnoseFailure('   ', shot()), []);
});

test('每条诊断都指向具体字段并给出可执行动作', () => {
  for (const symptom of FAILURE_SYMPTOMS) {
    assert.ok(symptom.field.length > 0, `${symptom.code} 没指到字段`);
    assert.ok(symptom.why.length > 8, `${symptom.code} 没说为什么`);
    assert.ok(symptom.fix, `${symptom.code} 只给了描述没给动作`);
  }
});

test('诊断给出的修复动作真的能执行并改变镜头', () => {
  const target = shot();
  const issues = diagnoseFailure('手指怪怪的', target);
  const fix = issues[0].autoFix!;

  const outcome = applyShotFix(target, fix.action as 'reframe-hands', fix.payload);
  assert.equal(outcome.kind, 'shot');
  assert.notEqual(outcome.kind === 'shot' ? outcome.shot.framing : '', target.framing);
});

test('主体漂移这类问题指向一致性 Bible 而不是硬改镜头', () => {
  const target = shot();
  const issues = diagnoseFailure('前后不是同一个杯子', target);
  const outcome = applyShotFix(target, issues[0].autoFix!.action as 'strengthen-anchor');
  assert.equal(outcome.kind, 'open-bible');
});
