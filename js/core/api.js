// Apps Script 통신
// - 미리 요청(preflight)이 생기지 않게 Content-Type: text/plain 으로 JSON 문자열을 보낸다.
// - 네트워크 오류·시간 초과일 때만 다시 시도한다. (비밀번호 틀림 같은 응답은 바로 돌려줌)
// - 응답 모양: { ok: true, data } 또는 { ok: false, error, code }

export class ApiError extends Error {
  constructor(message, { code = 'ERROR', fatal = true } = {}) {
    super(message);
    this.code = code;
    this.fatal = fatal; // true 면 store 가 다시 시도하지 않음
  }
}

const RETRY_DELAYS = [800, 2000, 5000];
const TIMEOUT_MS = 25000;

export async function postJSON(url, body, { retries = RETRY_DELAYS.length, timeout = TIMEOUT_MS } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        redirect: 'follow',
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); }
      catch { throw new ApiError('서버 응답을 읽지 못했어요. 스크립트 배포 주소와 접근 권한(모든 사용자)을 확인해 주세요.', { code: 'BAD_RESPONSE' }); }
      if (!json.ok) throw new ApiError(json.error || '요청이 거절됐어요.', { code: json.code || 'ERROR' });
      return json.data;
    } catch (e) {
      clearTimeout(timer);
      if (e instanceof ApiError) throw e;
      lastErr = new ApiError(e.name === 'AbortError' ? (timeout > TIMEOUT_MS ? 'AI 응답이 너무 늦어요. 글을 조금 짧게 하거나 잠시 뒤 다시 해 주세요.' : '응답이 너무 늦어요.') : '네트워크에 연결하지 못했어요.', { code: 'NETWORK', fatal: false });
      if (i < retries) await new Promise((r) => setTimeout(r, RETRY_DELAYS[i] ?? 5000));
    }
  }
  throw lastErr;
}
