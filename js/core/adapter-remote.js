// 개인 스크립트(선생님 구글 드라이브의 스프레드시트)에 저장하는 저장소.
// adapter-mock.js 와 같은 함수 모양을 갖는다.
import { postJSON, ApiError } from './api.js';

// 다시 시도하면 될 수 있는 오류 (store 가 자동으로 다시 저장)
const RETRYABLE = new Set(['NETWORK', 'BUSY', 'SERVER', 'BAD_RESPONSE']);

export function createRemoteAdapter({ url, key }) {
  async function call(action, payload = {}, opts) {
    try {
      return await postJSON(url, { action, key, ...payload }, opts);
    } catch (e) {
      if (e instanceof ApiError) e.fatal = !RETRYABLE.has(e.code);
      throw e;
    }
  }

  return {
    kind: 'remote',
    ping: () => call('ping', {}, { retries: 1 }),
    loadYear: (year) => call('loadYear', { year }),
    upsert: (table, rows) => call('upsert', { table, rows }),
    remove: (table, ids) => call('remove', { table, ids }),
    exportAll: () => call('exportAll'),
    importAll: (backup, { merge = false } = {}) => call('importAll', { backup, merge }),
    setMeta: (meta) => call('setMeta', meta),
    // AI는 오래 걸릴 수 있음 (Apps Script 바깥 요청 한도 약 60초 + 여유). 다시 시도하지 않음 (중복 과금 방지)
    ai: (task, payload) => call('ai', { task, ...payload }, { retries: 0, timeout: 100000 }),
  };
}
