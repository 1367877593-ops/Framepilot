import assert from 'node:assert/strict';
import test from 'node:test';
import { countVagueTerms, expandVagueTerms, findVagueTerms, lintPrompt } from '../lib/prompt-lint';

test('中英文的同一个泛化词都能命中同一条规则', () => {
  assert.equal(findVagueTerms('画面要有电影感')[0].term.code, 'cinematic');
  assert.equal(findVagueTerms('make it cinematic')[0].term.code, 'cinematic');
});

test('展开后原词消失，换成可执行描述', () => {
  const zh = expandVagueTerms('新中式咖啡店，电影感，高级感', 'zh');
  assert.ok(!zh.text.includes('电影感'));
  assert.ok(!zh.text.includes('高级感'));
  assert.match(zh.text, /35mm/);
  assert.match(zh.text, /哑光陶瓷/);
  assert.deepEqual(zh.expanded.sort(), ['cinematic', 'premium']);

  const en = expandVagueTerms('a cinematic shot of a cup', 'en');
  assert.ok(!/cinematic/i.test(en.text));
  assert.match(en.text, /35mm lens/);
});

test('无效的画质词直接删除而不是展开', () => {
  const result = expandVagueTerms('咖啡杯特写，4K，高清，best quality', 'zh');
  assert.ok(!result.text.includes('4K'));
  assert.ok(!result.text.includes('高清'));
  assert.ok(!/best quality/i.test(result.text));
  assert.match(result.text, /咖啡杯特写/);
  assert.deepEqual(result.expanded, ['resolution-noise']);
});

test('英文词加词边界，不会误伤包含它的长单词', () => {
  assert.equal(countVagueTerms('the premiership match'), 0);
  assert.equal(countVagueTerms('a premium finish'), 1);
});

test('干净的 Prompt 不产生任何 lint 命中', () => {
  assert.equal(
    countVagueTerms('Medium close-up of a ceramic cup, steam rising. Camera: slow push-in. 50mm, f/2.0.'),
    0,
  );
});

test('lint 返回结构化 Issue 并带可执行的一键展开', () => {
  const issues = lintPrompt('一杯咖啡，氛围感很强', { shotId: 'shot-1', field: 'prompts.video.zh', lang: 'zh' });

  assert.equal(issues.length, 1);
  assert.equal(issues[0].code, 'vague:atmospheric');
  assert.equal(issues[0].shotId, 'shot-1');
  assert.equal(issues[0].field, 'prompts.video.zh');
  assert.equal(issues[0].autoFix?.action, 'expand-vague-term');
  assert.match(String(issues[0].autoFix?.payload?.replacement), /体积光雾/);
});

test('英文语境下一键展开给的是英文替换文本', () => {
  const issues = lintPrompt('an atmospheric room', { shotId: null, field: 'prompts.video.en', lang: 'en' });
  assert.match(String(issues[0].autoFix?.payload?.replacement), /volumetric haze/);
});
