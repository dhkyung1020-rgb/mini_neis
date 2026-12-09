// 브라우저 저장소(localStorage)로 동작하는 체험용 저장소.
// 나중에 adapter-remote.js(Apps Script)와 똑같은 함수 모양을 갖는다.
//
//   loadYear(year)            → { [table]: rows[] }  (학년도 무관 표는 전체)
//   upsert(table, rows)       → { ok: true }
//   remove(table, ids)        → { ok: true }
//   exportAll() / importAll(data)

import { GLOBAL_TABLES, TABLES, SCHEMA_VERSION } from './schema.js';

const PREFIX = 'hanttam:mock:';
const key = (t) => PREFIX + t;

function read(table) {
  try { return JSON.parse(localStorage.getItem(key(table)) || '[]'); }
  catch { return []; }
}
function write(table, rows) {
  localStorage.setItem(key(table), JSON.stringify(rows));
}

// 실제 네트워크처럼 아주 짧게 기다리게 해서 저장 상태 표시를 확인할 수 있게 함
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

export function createMockAdapter() {
  if (!localStorage.getItem(PREFIX + '_meta')) {
    localStorage.setItem(PREFIX + '_meta', JSON.stringify({ schemaVersion: SCHEMA_VERSION }));
  }

  return {
    kind: 'mock',

    async loadYear(year) {
      await delay(120);
      const out = {};
      for (const t of TABLES) {
        const rows = read(t);
        out[t] = GLOBAL_TABLES.includes(t) ? rows : rows.filter((r) => Number(r.year) === Number(year));
      }
      return out;
    },

    async upsert(table, rows) {
      await delay(120);
      const all = read(table);
      const index = new Map(all.map((r, i) => [r.id, i]));
      for (const row of rows) {
        if (index.has(row.id)) all[index.get(row.id)] = row;
        else { index.set(row.id, all.length); all.push(row); }
      }
      write(table, all);
      return { ok: true };
    },

    async remove(table, ids) {
      await delay(150);
      const drop = new Set(ids);
      write(table, read(table).filter((r) => !drop.has(r.id)));
      return { ok: true };
    },

    async exportAll() {
      const data = {};
      for (const t of TABLES) data[t] = read(t);
      return { app: 'hanttam', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data };
    },

    async importAll(backup) {
      for (const t of TABLES) write(t, backup.data?.[t] || []);
      return { ok: true };
    },
  };
}
