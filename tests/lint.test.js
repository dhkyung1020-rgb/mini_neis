import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lint, applyFix, parsePairs, formatPairs } from '../js/core/lint.js';
import { diffWords, applyChoices } from '../js/core/diff.js';
import { migrateData, MIGRATIONS } from '../js/core/migrate.js';

test('맞춤법·금지어·띄어쓰기', () => {
  const t = '발표를 잘 했다. 학원에서  배운 내용을 몇일 동안 정리함 .';
  const kinds = lint(t).map((i) => i.kind);
  assert.ok(kinds.includes('typo'));
  assert.ok(kinds.includes('banned'));
  assert.ok(kinds.includes('space'));
  assert.ok(kinds.includes('style'));
  const typo = lint(t).find((i) => i.kind === 'typo');
  assert.equal(applyFix(t, typo).includes('며칠'), true);
});

test('반복 문장과 낱말', () => {
  const t = '수업에 성실히 참여함. 매우 매우 열심히 함. 수업에 성실히 참여함.';
  const rep = lint(t).filter((i) => i.kind === 'repeat');
  assert.equal(rep.length, 2);
});

test('깨끗한 글은 문제 없음', () => {
  assert.deepEqual(lint('수업에 성실히 참여하여 3.5배 향상된 결과를 보임.'), []);
});

test('목록 글 변환', () => {
  const p = parsePairs('됬 → 됐\n몇일→며칠\n', '→');
  assert.deepEqual(p, [['됬', '됐'], ['몇일', '며칠']]);
  assert.equal(formatPairs(p, ' → '), '됬 → 됐\n몇일 → 며칠');
});

test('낱말 비교와 골라 받아들이기', () => {
  const a = '수업에 성실히 참여 하였고 발표를 잘함.';
  const b = '수업에 성실히 참여하였고 발표를 잘함.';
  const parts = diffWords(a, b);
  const changes = parts.map((p, i) => [p, i]).filter(([p]) => p.type === 'change');
  assert.equal(changes.length, 1);
  assert.equal(applyChoices(parts, new Set()), a);
  assert.equal(applyChoices(parts, new Set([changes[0][1]])), b);
});

test('구조 버전 올리기', () => {
  MIGRATIONS[99] = (t, r) => ({ ...r, v: 99 });
  const { data, changed } = migrateData({ x: [{ id: 1 }] }, 98, 99);
  assert.equal(data.x[0].v, 99);
  assert.equal(changed.length, 1);
  delete MIGRATIONS[99];
});
