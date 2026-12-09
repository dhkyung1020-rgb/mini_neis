// 완전 중복 경고: 최종 내용 전체가 글자까지 같을 때만 (앞뒤 공백 무시)
// 비교 범위(같은 학년도·같은 과목 등)는 부르는 쪽에서 records 를 골라 넘긴다.

/** records: [{ id, finalText, unwritten, ... }] → 같은 내용끼리 묶은 배열들 (2명 이상만) */
export function findDuplicateGroups(records) {
  const map = new Map();
  for (const r of records) {
    if (r.unwritten || r.excluded) continue;
    const t = String(r.finalText || '').trim();
    if (!t) continue;
    if (!map.has(t)) map.set(t, []);
    map.get(t).push(r);
  }
  return [...map.values()].filter((g) => g.length > 1);
}

/** "1-3반 5번, 12번 · 1-4반 2번" */
export function describeGroup(group) {
  const byClass = new Map();
  for (const r of [...group].sort((a, b) => a.grade - b.grade || a.classNo - b.classNo || a.num - b.num)) {
    const k = `${r.grade}-${r.classNo}반`;
    if (!byClass.has(k)) byClass.set(k, []);
    byClass.get(k).push(`${r.num}번`);
  }
  return [...byClass].map(([k, nums]) => `${k} ${nums.join(', ')}`).join(' · ');
}
