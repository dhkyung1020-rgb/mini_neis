// 과목: 선생님이 직접 정한다 (교과와 상관없이 사용).
// settings 표의 'subjects' 에 [{ id, name, color }] 로 저장. 기록에는 과목 id 가 들어간다.
import { getSetting, setSetting } from './settings.js';
import { newId } from './ids.js';

export const SUBJECT_COLOR_COUNT = 8;

/** 과목 목록 (순서대로). 설정이 비어 있으면 기존 기록에서 찾아 만든다. */
export function getSubjects(store) {
  const list = getSetting(store, 'subjects');
  if (Array.isArray(list) && list.length) return list;
  // 이전 버전 데이터 호환: 과목 이름을 그대로 id 로 쓰던 기록
  const ids = new Set();
  ['bank_units', 'assignments', 'setuk_records'].forEach((t) => store.all(t).forEach((r) => r.subject && ids.add(r.subject)));
  return [...ids].map((id, i) => ({ id, name: id, color: i % SUBJECT_COLOR_COUNT }));
}

export function saveSubjects(store, list) {
  setSetting(store, 'subjects', list.map((s) => ({ id: s.id, name: s.name, color: s.color })));
}

export function addSubject(store, name) {
  const list = getSubjects(store);
  const used = new Set(list.map((s) => s.color));
  let color = 0;
  while (used.has(color) && color < SUBJECT_COLOR_COUNT - 1) color++;
  const subject = { id: newId('subj_'), name: name.trim(), color };
  saveSubjects(store, [...list, subject]);
  return subject;
}

export function findSubject(store, id) {
  return getSubjects(store).find((s) => s.id === id) || { id, name: id, color: SUBJECT_COLOR_COUNT - 1 };
}

/** 과목 id 의 정렬 순서 (목록에 없는 과목은 뒤로) */
export function subjectOrder(store) {
  const order = new Map(getSubjects(store).map((s, i) => [s.id, i]));
  return (id) => (order.has(id) ? order.get(id) : 999);
}
