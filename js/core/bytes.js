// NEIS 기준 바이트 계산 (규칙은 설정에서 바꿀 수 있음)
export const DEFAULT_BYTE_RULE = Object.freeze({
  multi: 3,   // 한글 등 다국어 글자
  ascii: 1,   // 영문·숫자·띄어쓰기·기본 기호
  newline: 2, // 줄바꿈
});

/** 문자열의 NEIS 바이트 수 */
export function countBytes(text, rule = DEFAULT_BYTE_RULE) {
  if (!text) return 0;
  let n = 0;
  // \r\n 은 줄바꿈 한 번으로 셈
  const s = String(text).replace(/\r\n?/g, '\n');
  for (const ch of s) {
    if (ch === '\n') n += rule.newline;
    else if (ch.codePointAt(0) <= 0x7f) n += rule.ascii;
    else n += rule.multi;
  }
  return n;
}

/** 게이지 단계: ok / warn(90% 초과) / over(한도 초과) */
export function byteLevel(bytes, limit) {
  if (!limit || limit <= 0) return 'ok';
  if (bytes > limit) return 'over';
  if (bytes > limit * 0.9) return 'warn';
  return 'ok';
}
