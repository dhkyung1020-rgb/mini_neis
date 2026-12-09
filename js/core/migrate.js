// 데이터 구조 버전 올리기.
// SCHEMA_VERSION 을 올릴 때 여기에 「예전 버전 → 다음 버전」 바꾸는 함수를 넣는다.
//   MIGRATIONS[2] = (table, row) => ({ ...row, 새필드: 기본값 })
import { SCHEMA_VERSION } from './schema.js';

export const MIGRATIONS = {};

/** data: { table: rows[] } 를 from 버전에서 지금 버전으로. 바뀐 행 목록도 돌려준다. */
export function migrateData(data, from = SCHEMA_VERSION, to = SCHEMA_VERSION) {
  const changed = [];
  if (!(from < to)) return { data, changed };
  const out = {};
  for (const [table, rows] of Object.entries(data)) {
    if (!Array.isArray(rows)) { out[table] = rows; continue; }
    out[table] = rows.map((row) => {
      let r = row;
      for (let v = from + 1; v <= to; v++) if (MIGRATIONS[v]) r = MIGRATIONS[v](table, r);
      if (r !== row) changed.push({ table, row: r });
      return r;
    });
  }
  return { data: out, changed };
}
