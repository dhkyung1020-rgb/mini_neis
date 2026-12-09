// 세특 조합 로직 (화면과 무관한 순수 함수)
//
// picks 모양: { [activityId]: { level: 'A'|'B'|'C', sentenceId?: string } }

/** 세특 기록의 고유 아이디: 학년도|학기|과목|학년|반|번호 */
export function setukRecordId({ year, semester, subject, grade, classNo, num }) {
  return [year, semester, subject, grade, classNo, num].join('|');
}

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);

/** 과목·학기에 해당하는 수업활동을 단원 순서 → 활동 순서로 정렬해 돌려줌 */
export function activitiesFor({ units, activities }, subject, semester) {
  const out = [];
  for (const u of units.filter((u) => u.subject === subject).sort(byOrder)) {
    const acts = activities
      .filter((a) => a.unitId === u.id && (!a.semester || Number(a.semester) === Number(semester)))
      .sort(byOrder);
    for (const a of acts) out.push({ ...a, unitName: u.name });
  }
  return out;
}

/** 활동·수준에 해당하는 변형 문장 (빈 문장 제외, 순서대로) */
export function variantsOf(sentences, activityId, level) {
  return sentences
    .filter((s) => s.activityId === activityId && s.level === level && String(s.text || '').trim())
    .sort(byOrder);
}

/**
 * 고른 수준마다 변형 문장을 정한다.
 * 이미 정한 변형이 아직 유효하면 그대로 두고, 아니면 무작위로 고른다.
 */
export function fillPicks(picks, activities, sentences, rng = Math.random) {
  const next = {};
  for (const a of activities) {
    const p = picks?.[a.id];
    if (!p || !p.level) continue;
    const vs = variantsOf(sentences, a.id, p.level);
    const keep = vs.some((s) => s.id === p.sentenceId);
    next[a.id] = {
      level: p.level,
      sentenceId: keep ? p.sentenceId : (vs.length ? vs[Math.floor(rng() * vs.length)].id : null),
    };
  }
  // 이번 학기 목록에 없는 활동의 선택도 지우지 않고 보존
  for (const [id, p] of Object.entries(picks || {})) if (!(id in next) && !activities.some((a) => a.id === id)) next[id] = p;
  return next;
}

/** 활동 순서대로 고른 변형 문장을 이어 붙인 초안 */
export function composeText(picks, activities, sentences) {
  const byId = new Map(sentences.map((s) => [s.id, s]));
  const parts = [];
  for (const a of activities) {
    const p = picks?.[a.id];
    if (!p?.level || !p.sentenceId) continue;
    const s = byId.get(p.sentenceId);
    if (s && s.level === p.level && String(s.text).trim()) parts.push(String(s.text).trim());
  }
  return parts.join(' ');
}

/**
 * 문장 하나를 다른 변형으로 바꾼다 (중복 경고 해소용).
 * 변형이 2개 이상인 첫 활동에서 다음 변형으로 넘긴다. 바꿀 수 없으면 null.
 * skip 으로 이미 바꿔 본 활동 수를 넘겨 다른 활동을 바꾸게 할 수 있다.
 */
export function swapVariant(picks, activities, sentences, skip = 0) {
  const candidates = activities.filter((a) => {
    const p = picks?.[a.id];
    return p?.level && variantsOf(sentences, a.id, p.level).length > 1;
  });
  if (!candidates.length) return null;
  const a = candidates[skip % candidates.length];
  const vs = variantsOf(sentences, a.id, picks[a.id].level);
  const i = vs.findIndex((s) => s.id === picks[a.id].sentenceId);
  return { ...picks, [a.id]: { level: picks[a.id].level, sentenceId: vs[(i + 1) % vs.length].id } };
}
