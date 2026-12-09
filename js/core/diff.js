// 낱말 단위 비교 (AI 맞춤법·다듬기 결과를 하나씩 받아들이거나 되돌리기)
//   diffWords(a, b) → [{ type: 'same', text } | { type: 'change', from, to }]
//   applyChoices(parts, accepted: Set<index>) → 글

const tokenize = (s) => String(s || '').match(/\s+|[^\s]+/g) || [];

export function diffWords(a, b) {
  const A = tokenize(a);
  const B = tokenize(b);
  const n = A.length;
  const m = B.length;
  // 너무 길면 통째로 하나의 바뀜으로
  if (n * m > 4_000_000) return a === b ? [{ type: 'same', text: a }] : [{ type: 'change', from: a, to: b }];
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const parts = [];
  let from = '';
  let to = '';
  const flush = () => { if (from || to) parts.push({ type: 'change', from, to }); from = ''; to = ''; };
  const same = (t) => {
    flush();
    const last = parts[parts.length - 1];
    if (last && last.type === 'same') last.text += t; else parts.push({ type: 'same', text: t });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { same(A[i]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { from += A[i++]; }
    else { to += B[j++]; }
  }
  while (i < n) from += A[i++];
  while (j < m) to += B[j++];
  flush();
  // 빈칸만 같은 부분이 바뀜 사이에 끼면 하나로 합친다 (읽기 쉽게)
  const out = [];
  for (const p of parts) {
    const prev = out[out.length - 1];
    const prev2 = out[out.length - 2];
    if (p.type === 'change' && prev?.type === 'same' && !prev.text.trim() && prev2?.type === 'change') {
      out.pop();
      prev2.from += prev.text + p.from;
      prev2.to += prev.text + p.to;
    } else out.push({ ...p });
  }
  return out;
}

export function applyChoices(parts, accepted) {
  return parts.map((p, i) => (p.type === 'same' ? p.text : accepted.has(i) ? p.to : p.from)).join('');
}
