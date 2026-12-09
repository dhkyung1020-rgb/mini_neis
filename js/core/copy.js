// NEIS로 옮기기: 여러 명 한꺼번에 복사할 글 만들기

export const hasNewline = (t) => /\r?\n/.test(String(t || ''));
export const newlineToSpace = (t) => String(t || '').replace(/[ \t]*\r?\n[ \t]*/g, ' ');

/**
 * items: [{ num, text, skip }]  — skip: 미작성·전출 학생
 * opts.mode: 'lines'(내용만 한 줄씩) | 'numbered'(번호 + 탭 + 내용)
 * opts.skipMode: 'omit'(빼기) | 'blank'(빈 줄로 두기)
 * opts.flatten: 줄바꿈을 공백으로
 */
export function buildBulkCopy(items, { mode = 'lines', skipMode = 'omit', flatten = false } = {}) {
  const lines = [];
  for (const it of items) {
    if (it.skip && skipMode === 'omit') continue;
    let text = it.skip ? '' : String(it.text || '').trim();
    if (flatten) text = newlineToSpace(text);
    lines.push(mode === 'numbered' ? `${it.num}\t${text}` : text);
  }
  return lines.join('\n');
}

/** 클립보드에 쓰기 (구형 브라우저 대비 대체 방법 포함) */
export async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
