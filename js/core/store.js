// 앱 데이터 저장소: 메모리에 들고 있다가 바뀐 행만 모아 디바운스 후 저장한다.
//
//   store.load(year)
//   store.all(table) / store.get(table, id) / store.where(table, fn)
//   store.put(table, row)  — 새 행이거나 고친 행. updatedAt 자동 기록
//   store.del(table, id)
//   store.flush()          — 지금 바로 저장 (Ctrl+S)
//   store.on('change' | 'status', fn)
//
// 저장 상태: saved(저장됨) / pending(저장 대기) / saving(저장 중) / error(실패)

import { TABLES, GLOBAL_TABLES, SCHEMA_VERSION } from './schema.js';
import { migrateData } from './migrate.js';

const DEBOUNCE_MS = 1500;
const RETRY_DELAYS = [1000, 3000, 8000]; // 네트워크 오류 시 다시 시도 간격
const AUTO_RETRY_MS = 30000;              // 끝내 실패하면 30초 뒤 다시 시도

export function createStore(adapter) {
  const data = Object.fromEntries(TABLES.map((t) => [t, new Map()]));
  const dirty = Object.fromEntries(TABLES.map((t) => [t, new Map()])); // id → row
  const deleted = Object.fromEntries(TABLES.map((t) => [t, new Set()]));
  const listeners = { change: new Set(), status: new Set() };

  let year = null;
  let status = 'saved';
  let lastError = null;
  let timer = null;
  let retryTimer = null;
  let saving = null; // 진행 중인 저장 Promise

  const emit = (ev, payload) => listeners[ev].forEach((fn) => fn(payload));
  const setStatus = (s, err = null) => {
    status = s; lastError = err;
    emit('status', { status, error: err });
  };
  const hasDirty = () => TABLES.some((t) => dirty[t].size || deleted[t].size);

  function schedule() {
    clearTimeout(timer);
    clearTimeout(retryTimer);
    if (status !== 'saving') setStatus('pending');
    timer = setTimeout(() => { flush(); }, DEBOUNCE_MS);
  }

  async function withRetry(fn) {
    let err;
    for (let i = 0; i <= RETRY_DELAYS.length; i++) {
      try { return await fn(); }
      catch (e) {
        err = e;
        if (e && e.fatal) break; // 인증 실패처럼 다시 해도 소용없는 오류
        if (i < RETRY_DELAYS.length) await new Promise((r) => setTimeout(r, RETRY_DELAYS[i]));
      }
    }
    throw err;
  }

  async function flush() {
    clearTimeout(timer);
    if (saving) { await saving; if (!hasDirty()) return; }
    if (!hasDirty()) { if (status !== 'error') setStatus('saved'); return; }

    // 지금까지의 변경분을 떼어내서 보낸다. 보내는 동안 생긴 변경은 다음 차례로.
    const batch = TABLES.map((t) => ({
      table: t,
      rows: [...dirty[t].values()],
      ids: [...deleted[t]],
    })).filter((b) => b.rows.length || b.ids.length);
    TABLES.forEach((t) => { dirty[t].clear(); deleted[t].clear(); });

    setStatus('saving');
    saving = (async () => {
      try {
        for (const b of batch) {
          if (b.rows.length) await withRetry(() => adapter.upsert(b.table, b.rows));
          if (b.ids.length) await withRetry(() => adapter.remove(b.table, b.ids));
        }
        setStatus(hasDirty() ? 'pending' : 'saved');
        if (hasDirty()) schedule();
      } catch (e) {
        // 보내지 못한 변경을 되돌려 놓는다 (그 사이 더 새로 고친 행은 그대로 둠)
        for (const b of batch) {
          for (const r of b.rows) if (!dirty[b.table].has(r.id) && !deleted[b.table].has(r.id)) dirty[b.table].set(r.id, r);
          for (const id of b.ids) if (!dirty[b.table].has(id)) deleted[b.table].add(id);
        }
        setStatus('error', e);
        retryTimer = setTimeout(() => flush(), AUTO_RETRY_MS);
      } finally {
        saving = null;
      }
    })();
    return saving;
  }

  return {
    get year() { return year; },
    get status() { return status; },
    get lastError() { return lastError; },
    get adapter() { return adapter; },
    hasUnsaved: () => hasDirty() || status === 'saving',

    async load(y) {
      await flush();
      let loaded = await adapter.loadYear(y);
      const from = Number(loaded._schemaVersion || SCHEMA_VERSION);
      if (from > SCHEMA_VERSION) {
        throw new Error('저장된 데이터가 더 새 버전이에요. 페이지를 새로 고침(Ctrl+F5)해 주세요.');
      }
      const { data: migrated, changed } = migrateData(loaded, from, SCHEMA_VERSION);
      loaded = migrated;
      year = Number(y);
      for (const t of TABLES) {
        data[t] = new Map((loaded[t] || []).map((r) => [r.id, r]));
      }
      if (changed.length) {
        changed.forEach(({ table, row }) => dirty[table].set(row.id, row));
        await flush();
        await adapter.setMeta?.({ schemaVersion: SCHEMA_VERSION });
      }
      emit('change', { table: '*' });
      return this;
    },

    all(table) { return [...data[table].values()]; },
    get(table, id) { return data[table].get(id); },
    where(table, fn) { return this.all(table).filter(fn); },

    put(table, row) {
      if (!row.id) throw new Error('row.id 가 필요합니다');
      const next = { ...row, updatedAt: new Date().toISOString() };
      if (!GLOBAL_TABLES.includes(table) && next.year == null) next.year = year;
      data[table].set(next.id, next);
      dirty[table].set(next.id, next);
      deleted[table].delete(next.id);
      emit('change', { table, id: next.id });
      schedule();
      return next;
    },

    del(table, id) {
      data[table].delete(id);
      dirty[table].delete(id);
      deleted[table].add(id);
      emit('change', { table, id });
      schedule();
    },

    flush,
    retry() { clearTimeout(retryTimer); return flush(); },

    on(ev, fn) { listeners[ev].add(fn); return () => listeners[ev].delete(fn); },
  };
}
