// 연결 키 잠그기: 선생님 비밀번호로만 풀 수 있게 암호화해서 주소록에 보관한다.
// PBKDF2-SHA256(비밀번호, 무작위 솔트) → AES-GCM 256.
// 저장 모양: "v1.<솔트>.<IV>.<암호문>" (모두 base64url)
// 주소록 관리자는 비밀번호를 모르므로 연결 키를 볼 수 없다.

const ITERATIONS = 210000;
const PREFIX = 'v1';

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64u(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** 잠긴 값인지 (예전 방식의 평문 연결 키와 구분) */
export const isSealed = (value) => typeof value === 'string' && value.startsWith(PREFIX + '.');

export async function sealLinkKey(linkKey, password) {
  if (!linkKey) return '';
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(linkKey));
  return [PREFIX, b64u(salt), b64u(iv), b64u(ct)].join('.');
}

/** 비밀번호가 다르거나 값이 망가졌으면 null */
export async function openLinkKey(sealed, password) {
  if (!sealed) return '';
  if (!isSealed(sealed)) return sealed; // 예전 평문 값
  try {
    const [, salt, iv, ct] = sealed.split('.');
    const key = await deriveKey(password, unb64u(salt));
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv) }, key, unb64u(ct));
    return dec.decode(pt);
  } catch {
    return null;
  }
}
