import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activitiesFor, fillPicks, composeText, swapVariant, setukRecordId } from '../js/core/compose.js';
import { findDuplicateGroups, describeGroup } from '../js/core/dup.js';
import { buildBulkCopy, hasNewline } from '../js/core/copy.js';

const units = [
  { id: 'u2', subject: '기술1', name: '둘째', order: 1 },
  { id: 'u1', subject: '기술1', name: '첫째', order: 0 },
  { id: 'ux', subject: '가정1', name: '다른 과목', order: 0 },
];
const activities = [
  { id: 'a3', unitId: 'u2', name: '활동3', order: 0, semester: 0 },
  { id: 'a2', unitId: 'u1', name: '활동2', order: 1, semester: 2 },
  { id: 'a1', unitId: 'u1', name: '활동1', order: 0, semester: 1 },
];
const sentences = [
  { id: 's1', activityId: 'a1', level: 'A', text: '하나A.', order: 0 },
  { id: 's1b', activityId: 'a1', level: 'A', text: '하나A변형.', order: 1 },
  { id: 's3', activityId: 'a3', level: 'B', text: '셋B.', order: 0 },
  { id: 'empty', activityId: 'a3', level: 'C', text: '  ', order: 0 },
];

test('학기에 맞는 활동을 단원·활동 순서로', () => {
  const acts = activitiesFor({ units, activities }, '기술1', 1);
  assert.deepEqual(acts.map((a) => a.id), ['a1', 'a3']);
  assert.equal(acts[0].unitName, '첫째');
});

test('조합: 활동 순서대로 잇고, 정한 변형은 유지', () => {
  const acts = activitiesFor({ units, activities }, '기술1', 1);
  const picks = fillPicks({ a3: { level: 'B' }, a1: { level: 'A', sentenceId: 's1b' } }, acts, sentences, () => 0);
  assert.equal(picks.a1.sentenceId, 's1b');
  assert.equal(picks.a3.sentenceId, 's3');
  assert.equal(composeText(picks, acts, sentences), '하나A변형. 셋B.');
});

test('변형이 없는 수준은 건너뜀', () => {
  const acts = activitiesFor({ units, activities }, '기술1', 1);
  const picks = fillPicks({ a3: { level: 'C' } }, acts, sentences);
  assert.equal(picks.a3.sentenceId, null);
  assert.equal(composeText(picks, acts, sentences), '');
});

test('변형 문장으로 바꾸기', () => {
  const acts = activitiesFor({ units, activities }, '기술1', 1);
  const swapped = swapVariant({ a1: { level: 'A', sentenceId: 's1' }, a3: { level: 'B', sentenceId: 's3' } }, acts, sentences);
  assert.equal(swapped.a1.sentenceId, 's1b');
  assert.equal(swapVariant({ a3: { level: 'B', sentenceId: 's3' } }, acts, sentences), null);
});

test('완전 중복만 경고 (앞뒤 공백 무시, 미작성 제외)', () => {
  const r = (num, finalText, extra = {}) => ({ id: String(num), grade: 1, classNo: 3, num, finalText, ...extra });
  const groups = findDuplicateGroups([r(5, '같음.'), r(12, ' 같음.  '), r(7, '같음!'), r(9, '같음.', { unwritten: true }), r(1, '')]);
  assert.equal(groups.length, 1);
  assert.equal(describeGroup(groups[0]), '1-3반 5번, 12번');
});

test('반 전체 복사 두 방식', () => {
  const items = [{ num: 1, text: '가\n나' }, { num: 2, text: '', skip: true }, { num: 3, text: '다' }];
  assert.equal(buildBulkCopy(items), '가\n나\n다');
  assert.equal(buildBulkCopy(items, { mode: 'numbered', skipMode: 'blank', flatten: true }), '1\t가 나\n2\t\n3\t다');
  assert.ok(hasNewline(items[0].text));
});

test('기록 아이디', () => {
  assert.equal(setukRecordId({ year: 2026, semester: 1, subject: '기술1', grade: 1, classNo: 3, num: 5 }), '2026|1|기술1|1|3|5');
});
