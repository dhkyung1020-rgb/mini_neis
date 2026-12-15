// NEIS 엑셀: ① 받은 양식에 내용 채우기(양식 구조 그대로) ② 새 엑셀로 내보내기 ③ 엑셀에서 내용 가져오기
// SheetJS 는 필요할 때만 CDN 에서 불러온다.
import { h } from '../ui/dom.js';
import { openDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

export const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
let xlsxLib = null;
async function loadXlsx() {
  if (!xlsxLib) {
    try { xlsxLib = await import(XLSX_URL); }
    catch { throw new Error('엑셀 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'); }
  }
  return xlsxLib;
}

const norm = (v) => String(v ?? '').replace(/\s+/g, '');
const TEXT_HEAD = /특기사항|종합의견|세부능력|활동내용|내용|기재/;

/** 머리글 줄과 열 위치 찾기
 *  번호 열은 「번호」 하나이거나, NEIS 양식처럼 「반/번호」(값 "1/12") 한 칸일 수 있다.
 *  「학생개인번호」·성명 같은 칸은 쓰지도 읽지도 않는다. */
export function findLayout(rows) {
  for (let r = 0; r < Math.min(rows.length, 30); r++) {
    const row = rows[r].map(norm);
    const numCol = row.findIndex((c) => c === '번호' || c === '번' || c === '학생번호' || c === '출석번호');
    const comboCol = row.findIndex((c) => /^반[\/·.\-]?번호?$/.test(c) || c === '학급/번호');
    if (numCol < 0 && comboCol < 0) continue;
    const used = numCol >= 0 ? numCol : comboCol;
    const textCol = row.findIndex((c, i) => i !== used && TEXT_HEAD.test(c) && !/바이트|글자/.test(c));
    if (textCol < 0) continue;
    return {
      headerRow: r, textCol,
      numCol: numCol >= 0 ? numCol : -1,
      comboCol: numCol >= 0 ? -1 : comboCol,
      gradeCol: row.findIndex((c) => c === '학년'),
      classCol: row.findIndex((c) => c === '반' || c === '학급'),
    };
  }
  return null;
}

/** 한 줄에서 학년·반·번호 읽기 (번호가 없으면 null) */
function rowPos(row, layout, context) {
  let num; let classNo;
  if (layout.comboCol >= 0) {
    const m = String(row[layout.comboCol] ?? '').match(/(\d+)\D+(\d+)/);
    if (!m) return null;
    classNo = Number(m[1]); num = Number(m[2]);
  } else {
    num = toNum(row[layout.numCol]);
    classNo = layout.classCol >= 0 ? toNum(row[layout.classCol]) : context.classNo;
  }
  if (!Number.isFinite(num)) return null;
  const grade = layout.gradeCol >= 0 ? toNum(row[layout.gradeCol]) : context.grade;
  return { grade, classNo, num };
}

/** 파일 내려받기 (파일 이름이 확실히 붙도록 직접) */
function download(X, wb, name) {
  const data = X.write(wb, { bookType: 'xlsx', type: 'array', cellStyles: true });
  const url = URL.createObjectURL(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const keyOf = (g, c, n) => `${Number(g)}-${Number(c)}-${Number(n)}`;
const toNum = (v) => { const m = String(v ?? '').match(/\d+/); return m ? Number(m[0]) : NaN; };

async function readBook(file) {
  const X = await loadXlsx();
  const wb = X.read(await file.arrayBuffer(), { type: 'array', cellStyles: true });
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const rows = X.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: true });
    const layout = findLayout(rows);
    if (layout) return { X, wb, ws, rows, layout, sheetName: name };
  }
  throw new Error('「번호」(또는 「반/번호」)와 「내용(특기사항·종합의견)」 머리글이 있는 시트를 찾지 못했어요.');
}

/** 양식 파일에 records 내용을 채워 새 파일로 내려받기 */
export async function fillTemplate(file, records, context = {}) {
  const { X, wb, ws, rows, layout } = await readBook(file);
  const map = new Map(records.filter((r) => !r.skip).map((r) => [keyOf(r.grade, r.classNo, r.num), r.text]));
  let filled = 0;
  let missing = 0;
  for (let r = layout.headerRow + 1; r < rows.length; r++) {
    const pos = rowPos(rows[r], layout, context);
    if (!pos) continue;
    const text = map.get(keyOf(pos.grade, pos.classNo, pos.num));
    if (text == null) { missing++; continue; }
    const addr = X.utils.encode_cell({ r, c: layout.textCol });
    ws[addr] = { ...(ws[addr] || {}), t: 's', v: text, w: undefined, h: undefined, r: undefined };
    filled++;
  }
  const out = file.name.replace(/\.(xlsx|xls|csv)$/i, '') + '_채움.xlsx';
  download(X, wb, out);
  return { filled, missing };
}

/** 엑셀에서 [{ grade, classNo, num, text }] 읽기 */
export async function readRecords(file, context = {}) {
  const { rows, layout } = await readBook(file);
  const out = [];
  for (let r = layout.headerRow + 1; r < rows.length; r++) {
    const pos = rowPos(rows[r], layout, context);
    if (!pos) continue;
    out.push({ ...pos, text: String(rows[r][layout.textCol] ?? '').trim() });
  }
  return out;
}

/** 새 엑셀로 내보내기: rows = [{ 학년, 반, 번호, ... }] */
export async function exportRows(rows, fileName, sheetName = '기록') {
  const X = await loadXlsx();
  const ws = X.utils.json_to_sheet(rows);
  ws['!cols'] = Object.keys(rows[0] || {}).map((k) => ({ wch: /내용/.test(k) ? 80 : 8 }));
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  download(X, wb, fileName);
}

/**
 * 엑셀 대화상자
 *  records: [{ grade, classNo, num, text, skip, status }]
 *  onImport(rows) → 바꾼 학생 수 (없으면 가져오기 버튼 숨김)
 */
export function openExcelDialog({ title, records, context = {}, fileBase, label = '내용', onImport }) {
  const pick = (accept, fn) => {
    const input = h('input', { type: 'file', accept, hidden: true });
    input.addEventListener('change', async () => {
      const f = input.files[0];
      if (f) { try { await fn(f); } catch (e) { toast(e.message, 'error', 7000); } }
      input.remove();
    });
    document.body.append(input);
    input.click();
  };
  const fillBtn = () => pick('.xlsx,.xls', async (f) => {
    const { filled, missing } = await fillTemplate(f, records, context);
    toast(`${filled}명을 채운 파일을 내려받았어요.${missing ? ` (내용 없는 학생 ${missing}명은 비워 둠)` : ''}`, filled ? 'ok' : 'warn', 6000);
  });
  const exportBtn = async () => {
    try {
      await exportRows(records.map((r) => ({
        학년: r.grade, 반: r.classNo, 번호: r.num, 상태: r.status || (r.skip ? '미작성' : ''),
        [label]: r.skip ? '' : r.text,
      })), `${fileBase}.xlsx`);
      toast('엑셀 파일을 내려받았어요.', 'ok');
    } catch (e) { toast(e.message, 'error'); }
  };
  const importBtn = () => pick('.xlsx,.xls,.csv', async (f) => {
    const rows = (await readRecords(f, context)).filter((r) => r.text);
    if (!rows.length) { toast('가져올 내용이 없어요.', 'warn'); return; }
    const n = await onImport(rows);
    if (n != null) toast(`${n}명의 내용을 가져왔어요.`, 'ok');
  });

  return openDialog({
    title,
    body: h('div.stack', {},
      h('div.excel-option', {},
        h('div', {}, h('strong', {}, '① NEIS 양식에 채우기'),
          h('p.small.muted', {}, 'NEIS에서 내려받은 업로드 양식을 고르면, 「학년」「반/번호」(또는 「번호」)를 맞춰 내용 칸만 채운 새 파일을 만들어요. 나머지 칸과 구조는 그대로예요.')),
        h('button.btn.btn-primary', { type: 'button', onclick: fillBtn }, '양식 파일 고르기')),
      h('div.excel-option', {},
        h('div', {}, h('strong', {}, '② 새 엑셀로 내보내기'), h('p.small.muted', {}, '학년·반·번호·내용을 표로 내려받아요.')),
        h('button.btn', { type: 'button', onclick: exportBtn }, '내려받기')),
      onImport && h('div.excel-option', {},
        h('div', {}, h('strong', {}, '③ 엑셀에서 가져오기'), h('p.small.muted', {}, '「번호」와 「내용」 열이 있는 엑셀(작년 NEIS 자료 등)의 내용을 학생별로 가져와요.')),
        h('button.btn', { type: 'button', onclick: importBtn }, '파일 고르기'))),
    actions: [{ label: '닫기', value: null }],
  });
}
