// 규칙 기반 자동 검사. 결과: [{ start, end, kind, message, fix? }]
//   kind: typo(맞춤법) | banned(기재 금지) | style(문체) | space(띄어쓰기·부호) | repeat(반복)
// 틀린말·금지어 목록은 설정에서 고칠 수 있다.

export const DEFAULT_TYPOS = [
  ['됬', '됐'], ['몇일', '며칠'], ['금새', '금세'], ['왠만', '웬만'], ['희안', '희한'],
  ['일일히', '일일이'], ['깨끗히', '깨끗이'], ['오랫만', '오랜만'], ['역활', '역할'],
  ['할려고', '하려고'], ['되요', '돼요'], ['곰곰히', '곰곰이'], ['틈틈히', '틈틈이'],
  ['꼼꼼이', '꼼꼼히'], ['솔직이', '솔직히'], ['생각치', '생각지'], ['익숙치', '익숙지'],
  ['내노라', '내로라'], ['어떻해', '어떻게'], ['구지', '굳이'], ['문안하', '무난하'],
  ['설레임', '설렘'], ['들어나', '드러나'],
  ['어의없', '어이없'], ['댓가', '대가'], ['적극적이게', '적극적으로'],
  ['열심이', '열심히'], ['가르키', '가리키'], ['낳아지', '나아지'], ['뒤쳐', '뒤처'],
].filter(([a, b]) => a !== b);

// [단어, 안내]. 「학교생활기록부 기재요령」에서 쓰지 못하게 한 내용의 예
export const DEFAULT_BANNED = [
  ['학원', '사교육 관련 내용은 쓸 수 없어요.'],
  ['과외', '사교육 관련 내용은 쓸 수 없어요.'],
  ['사교육', '사교육 관련 내용은 쓸 수 없어요.'],
  ['토익', '공인어학시험 성적·참여 사실은 쓸 수 없어요.'],
  ['TOEIC', '공인어학시험 성적·참여 사실은 쓸 수 없어요.'],
  ['TOEFL', '공인어학시험 성적·참여 사실은 쓸 수 없어요.'],
  ['텝스', '공인어학시험 성적·참여 사실은 쓸 수 없어요.'],
  ['HSK', '공인어학시험 성적·참여 사실은 쓸 수 없어요.'],
  ['JLPT', '공인어학시험 성적·참여 사실은 쓸 수 없어요.'],
  ['올림피아드', '교외 대회 참가·수상 실적은 쓸 수 없어요.'],
  ['교외', '교외 수상·대회 실적은 쓸 수 없어요. 맞는지 확인하세요.'],
  ['어학연수', '해외 활동 실적은 쓸 수 없어요.'],
  ['논문', '논문 작성·등재 사실은 쓸 수 없어요.'],
  ['특허', '특허·실용신안 등 지식재산권 출원·등록은 쓸 수 없어요.'],
  ['도서출간', '도서 출간 사실은 쓸 수 없어요.'],
  ['대학교', '대학명·기관명은 쓸 수 없어요. 맞는지 확인하세요.'],
  ['부모님', '부모(친인척)의 사회·경제적 지위를 짐작하게 하는 내용은 쓸 수 없어요.'],
  ['아버지', '부모의 사회·경제적 지위를 짐작하게 하는 내용은 쓸 수 없어요.'],
  ['어머니', '부모의 사회·경제적 지위를 짐작하게 하는 내용은 쓸 수 없어요.'],
  ['장학금', '장학생·장학금 관련 내용은 쓸 수 없어요.'],
  ['자격증', '자격증 취득 사실은 「자격증 및 인증 취득상황」 외에 쓸 수 없어요.'],
];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pushAll(out, re, text, make) {
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m[0].length === 0) { re.lastIndex++; continue; }
    const it = make(m);
    if (it) out.push(it);
  }
}

/**
 * lint(text, { typos, banned, style })
 * style: 문체 검사 켜기(문장 끝 「~다.」 → 「~함.」 권장)
 */
export function lint(text, { typos = DEFAULT_TYPOS, banned = DEFAULT_BANNED, style = true } = {}) {
  const t = String(text || '');
  const out = [];
  if (!t.trim()) return out;

  for (const [wrong, right] of typos) {
    if (!wrong) continue;
    pushAll(out, new RegExp(esc(wrong), 'g'), t, (m) => ({
      start: m.index, end: m.index + wrong.length, kind: 'typo',
      message: `맞춤법: 「${wrong}」 → 「${right}」`, fix: right,
    }));
  }
  for (const [word, hint] of banned) {
    if (!word) continue;
    pushAll(out, new RegExp(esc(word), 'gi'), t, (m) => ({
      start: m.index, end: m.index + m[0].length, kind: 'banned',
      message: `기재 주의: 「${m[0]}」 ${hint || ''}`.trim(),
    }));
  }

  // 띄어쓰기·문장 부호
  pushAll(out, / {2,}/g, t, (m) => ({ start: m.index, end: m.index + m[0].length, kind: 'space', message: '빈칸이 두 번 이상 있어요.', fix: ' ' }));
  pushAll(out, / +([.,!?])/g, t, (m) => ({ start: m.index, end: m.index + m[0].length, kind: 'space', message: '문장 부호 앞에 빈칸이 있어요.', fix: m[1] }));
  pushAll(out, /([.,])(?=[가-힣A-Za-z])/g, t, (m) => {
    // 3.5 같은 숫자, 약어는 빼고
    if (/\d/.test(t[m.index - 1] || '') && /\d/.test(t[m.index + 1] || '')) return null;
    return { start: m.index, end: m.index + 1, kind: 'space', message: '문장 부호 뒤에 빈칸이 없어요.', fix: m[1] + ' ' };
  });
  pushAll(out, /\.{2,}|。/g, t, (m) => ({ start: m.index, end: m.index + m[0].length, kind: 'space', message: '마침표가 여러 개예요.', fix: '.' }));

  // 같은 낱말을 연달아 두 번 (예: 매우 매우)
  pushAll(out, /(^|[\s])([가-힣A-Za-z]{1,10})\s+\2(?=[\s.,]|$)/g, t, (m) => {
    const start = m.index + m[1].length;
    return { start, end: m.index + m[0].length, kind: 'repeat', message: `「${m[2]}」가 연달아 두 번 나와요.`, fix: m[2] };
  });

  // 한 글 안에서 똑같은 문장이 되풀이됨
  const seen = new Map();
  pushAll(out, /[^.!?\n]+[.!?]?/g, t, (m) => {
    const s = m[0].trim();
    if (s.length < 8) return null;
    const lead = m[0].length - m[0].trimStart().length;
    if (seen.has(s)) return { start: m.index + lead, end: m.index + lead + s.length, kind: 'repeat', message: '앞에 나온 문장과 똑같은 문장이에요.' };
    seen.set(s, m.index);
    return null;
  });

  if (style) {
    // 생활기록부는 명사형 종결(~함, ~임)을 주로 쓴다
    pushAll(out, /(했|였|었|았|한|이|하였|된|있|없)다\./g, t, (m) => ({
      start: m.index, end: m.index + m[0].length, kind: 'style',
      message: '문장 끝을 「~함.」「~임.」 같은 생활기록부 문체로 바꾸면 좋아요.',
    }));
    const end = t.trimEnd();
    if (end && !/[.!?)」』"']$/.test(end)) {
      out.push({ start: end.length - 1, end: end.length, kind: 'space', message: '글 끝에 마침표가 없어요.', fix: end[end.length - 1] + '.' });
    }
  }

  // 겹치는 표시는 앞선 것 하나만 (밑줄이 겹치지 않게)
  out.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const it of out) {
    const last = merged[merged.length - 1];
    if (last && it.start < last.end) continue;
    merged.push(it);
  }
  return merged;
}

/** 고침 하나 적용 */
export function applyFix(text, issue) {
  if (issue.fix == null) return text;
  return text.slice(0, issue.start) + issue.fix + text.slice(issue.end);
}

/** 설정 글 ↔ 목록: 틀린말은 「틀린말 → 바른말」, 금지어는 「단어 | 안내」 한 줄에 하나 */
export function parsePairs(text, sep) {
  return String(text || '').split('\n').map((line) => line.split(sep).map((s) => s.trim()))
    .filter((p) => p[0]).map((p) => [p[0], p.slice(1).join(sep.trim() === '|' ? ' | ' : ' ').trim()]);
}
export function formatPairs(pairs, sep) {
  return pairs.map(([a, b]) => (b ? `${a}${sep}${b}` : a)).join('\n');
}
