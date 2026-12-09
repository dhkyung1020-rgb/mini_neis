// 🏠 담임(행발): 학생별 상태(재학·전출·전입), 키워드 칩, 관찰 메모, AI 초안, 최종 내용
import { h, debounce } from '../ui/dom.js';
import { getSetting, setSetting } from '../core/settings.js';
import { countBytes, byteLevel } from '../core/bytes.js';
import { writeClipboard } from '../core/copy.js';
import { toast } from '../ui/toast.js';
import { openDialog } from '../ui/modal.js';
import { textEditor } from './editor.js';
import { callAi, reviewChanges } from './ai.js';
import { openBulkCopy, STATUSES } from './copydialog.js';
import { openExcelDialog } from './excel.js';

const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
const SEL_KEY = 'ajunice:hrSelected';

export function renderHomeroom({ store, onCleanup }) {
  const root = h('div');
  const year = store.year;
  const hrId = `hr|${year}`;
  let selected = Number(sessionStorage.getItem(SEL_KEY)) || 1;

  const cls = () => store.get('homeroom', hrId);
  const recId = (n) => `${year}|${cls().grade}|${cls().classNo}|${n}`;
  const recOf = (n) => store.get('homeroom_records', recId(n)) ||
    { id: recId(n), year, grade: cls().grade, classNo: cls().classNo, num: n, status: '재학', chips: [], memo: '', finalText: '', copied: false };
  const save = (r) => store.put('homeroom_records', r);
  const limit = () => getSetting(store, 'byteLimits').homeroom;
  const rule = () => getSetting(store, 'byteRule');
  const nums = () => range(1, Number(cls().count));

  function classForm(cur) {
    const grade = h('input.input.num', { type: 'number', min: 1, max: 6, value: cur?.grade || 1, 'aria-label': '학년', required: true });
    const classNo = h('input.input.num', { type: 'number', min: 1, max: 30, value: cur?.classNo || 1, 'aria-label': '반', required: true });
    const count = h('input.input.num', { type: 'number', min: 1, max: 60, value: cur?.count || 25, 'aria-label': '학생 수', required: true });
    return h('form.card.stack', {
      onsubmit: (e) => {
        e.preventDefault();
        store.put('homeroom', { id: hrId, year, grade: Number(grade.value), classNo: Number(classNo.value), count: Number(count.value) });
        draw();
      },
    },
    h('h3.card-title', {}, `${year}학년도 담임 반`),
    h('div.row', {},
      h('label.field', {}, h('span.field-label', {}, '학년'), grade),
      h('label.field', {}, h('span.field-label', {}, '반'), classNo),
      h('label.field', {}, h('span.field-label', {}, '학생 수(마지막 번호)'), count)),
    h('p.small.muted', {}, '학생은 번호로만 구분해요. 이름은 넣지 않아요.'),
    h('div.row', {}, h('button.btn.btn-primary', { type: 'submit' }, '저장'), cur && h('button.btn', { type: 'button', onclick: draw }, '취소')));
  }

  const tableWrap = h('div.table-wrap');
  const progressBox = h('span.progress.small');
  function drawProgress() {
    const recs = nums().map(recOf);
    const done = recs.filter((r) => r.status === '전출' || r.finalText.trim()).length;
    progressBox.replaceChildren(h('span.progress-bar', { style: { '--p': `${Math.round(done / recs.length * 100)}%` } }), `${done}/${recs.length}`);
  }
  const refreshProgress = debounce(drawProgress, 400);
  const panel = h('aside.student-panel.card', { 'aria-label': '학생별 행발' });

  function draw() {
    if (!cls()) {
      root.replaceChildren(head(), classForm(null));
      return;
    }
    const c = cls();
    if (!nums().includes(selected)) selected = 1;
    drawProgress();
    const toolbar = h('div.toolbar', {},
      h('strong', {}, `${c.grade}학년 ${c.classNo}반 · ${c.count}명`),
      h('button.btn.btn-xs', { type: 'button', onclick: () => root.replaceChildren(head(), classForm(c)) }, '반 바꾸기'),
      progressBox,
      h('span.spacer'),
      h('button.btn', { type: 'button', onclick: excel }, '엑셀'),
      h('button.btn', { type: 'button', onclick: copyAll }, '반 전체 복사'));
    root.replaceChildren(head(), toolbar, h('div.write-split', {}, tableWrap, panel));
    drawTable();
    drawPanel();
  }

  function head() {
    return h('div.page-head', {}, h('div', {},
      h('h2.page-title', {}, '담임(행발)'),
      h('p.page-sub', {}, `${year}학년도 · 키워드와 관찰 메모로 행동특성 및 종합의견을 써요.`)));
  }

  function drawTable() {
    const rows = nums().map((n) => {
      const r = recOf(n);
      const b = countBytes(r.finalText, rule());
      return h('tr', {
        class: [n === selected && 'is-selected', r.status === '전출' && 'is-unwritten'].filter(Boolean).join(' '),
        onclick: () => select(n),
      },
      h('th.col-num', { scope: 'row' }, h('button.num-btn', { type: 'button', 'aria-label': `${n}번 학생 보기`, 'aria-current': n === selected ? 'true' : null, onclick: () => select(n) }, n)),
      h('td', {}, r.status !== '재학' ? h('span.flag', { dataset: { status: r.status } }, r.status) : ''),
      h('td.small.muted', {}, (r.chips || []).slice(0, 4).join(' · ')),
      h('td.col-status', {}, h('div.status-flags', {},
        r.status === '전출' ? h('span.flag.flag-muted', {}, '전출') : h('span.flag.num', { dataset: { level: byteLevel(b, limit()) } }, r.finalText.trim() ? `${b}B` : '—'),
        r.copied && h('span.flag.flag-ok', {}, '✔'))));
    });
    tableWrap.replaceChildren(h('table.write-table.plain', { 'aria-label': '담임 반 학생 목록' },
      h('thead', {}, h('tr', {}, h('th.col-num', { scope: 'col' }, '번호'), h('th', { scope: 'col' }, '상태'), h('th', { scope: 'col' }, '키워드'), h('th.col-status', { scope: 'col' }, '내용'))),
      h('tbody', {}, rows)));
  }

  function select(n) {
    selected = n;
    sessionStorage.setItem(SEL_KEY, String(n));
    drawTable();
    drawPanel();
  }

  function drawPanel() {
    const r = recOf(selected);
    const ns = nums();
    const i = ns.indexOf(selected);
    const refreshTable = debounce(drawTable, 400);
    const update = (patch) => { save({ ...recOf(selected), ...patch }); refreshTable(); refreshProgress(); };

    const status = h('div.seg', { role: 'radiogroup', 'aria-label': `${selected}번 상태` },
      STATUSES.map((s) => h('button', { type: 'button', role: 'radio', 'aria-checked': String((r.status || '재학') === s), onclick: () => { update({ status: s }); drawTable(); drawPanel(); } }, s)));

    const chips = getSetting(store, 'keywordChips');
    const chipBox = h('div.chip-box', { role: 'group', 'aria-label': '키워드' },
      chips.map((c) => {
        const on = (r.chips || []).includes(c);
        return h('button.chip.kw', {
          type: 'button', 'aria-pressed': String(on),
          onclick: () => {
            const cur = recOf(selected).chips || [];
            update({ chips: on ? cur.filter((x) => x !== c) : [...cur, c] });
            drawPanel();
          },
        }, c);
      }),
      h('form.inline-add', {
        onsubmit: (e) => {
          e.preventDefault();
          const v = e.target.kw.value.trim();
          if (!v) return;
          if (!chips.includes(v)) setSetting(store, 'keywordChips', [...chips, v]);
          update({ chips: [...new Set([...(recOf(selected).chips || []), v])] });
          drawPanel();
        },
      }, h('input.input.small', { name: 'kw', placeholder: '+ 키워드', 'aria-label': '새 키워드', size: 8 })));

    const memo = h('textarea.textarea.small', { rows: 3, 'aria-label': `${selected}번 관찰 메모`, placeholder: '관찰한 일, 일화 등을 적어 두세요. (NEIS로 가지 않는 메모예요. 이름은 쓰지 마세요)' });
    memo.value = r.memo || '';
    memo.addEventListener('input', () => update({ memo: memo.value }));

    const ed = textEditor({
      store, value: r.finalText, limit: limit(), label: `${selected}번 행동특성 및 종합의견`,
      disabled: r.status === '전출', category: '행발',
      placeholder: r.status === '전출' ? '전출 학생이에요.' : '직접 쓰거나 「AI 초안」을 눌러요.',
      onInput: (t) => update({ finalText: t }),
    });

    const draftBtn = h('button.btn.btn-sm', {
      type: 'button', disabled: r.status === '전출',
      onclick: async () => {
        const cur = recOf(selected);
        if (!(cur.chips || []).length && !cur.memo.trim()) { toast('키워드를 고르거나 관찰 메모를 먼저 써 주세요.', 'warn'); return; }
        draftBtn.disabled = true; draftBtn.textContent = 'AI가 쓰는 중…';
        try {
          const out = await callAi(store, 'draft', { keywords: cur.chips || [], memo: cur.memo, chars: Math.floor(limit() / 3 * 0.8) });
          if (out == null) return;
          const final = cur.finalText.trim() ? await reviewChanges('AI 초안과 비교', cur.finalText, out) : out;
          if (final != null) ed.setValue(final, true);
        } finally { draftBtn.disabled = false; draftBtn.textContent = '✨ AI 초안'; }
      },
    }, '✨ AI 초안');

    panel.replaceChildren(
      h('div.panel-head', {},
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': '이전 학생', disabled: i <= 0, onclick: () => select(ns[i - 1]) }, '◀'),
        h('h3', {}, h('span.hand', {}, `${cls().grade}-${cls().classNo}반 ${selected}번`)),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': '다음 학생', disabled: i >= ns.length - 1, onclick: () => select(ns[i + 1]) }, '▶'),
        h('span.spacer'), status),
      h('div.field-label', {}, '키워드'), chipBox,
      h('div.field-label', {}, '관찰 메모'), memo,
      h('div.row', {}, h('span.field-label', {}, '행동특성 및 종합의견'), h('span.spacer'), draftBtn),
      ed.el,
      h('div.row', {},
        h('span.spacer'),
        r.copied && h('span.copied-mark', {}, '✔ 복사함'),
        h('button.btn.btn-sm.btn-primary', {
          type: 'button', disabled: r.status === '전출',
          onclick: async () => {
            const t = recOf(selected).finalText.trim();
            if (!t) { toast('복사할 내용이 없어요.', 'warn'); return; }
            if (!await writeClipboard(t)) { toast('복사하지 못했어요.', 'error'); return; }
            save({ ...recOf(selected), copied: true });
            toast(`${selected}번 내용을 복사했어요.`, 'ok', 1500);
            drawTable(); drawPanel();
          },
        }, '복사')));
  }

  function items() {
    return nums().map((n) => {
      const r = recOf(n);
      return { num: n, grade: r.grade, classNo: r.classNo, text: r.finalText, status: r.status, skip: r.status === '전출' || !r.finalText.trim() };
    });
  }

  async function copyAll() {
    const its = items();
    if (await openBulkCopy({ store, title: `${cls().grade}-${cls().classNo}반 행발 전체 복사`, items: its })) {
      its.forEach((it) => { if (!it.skip) save({ ...recOf(it.num), copied: true }); });
      draw();
    }
  }

  function excel() {
    const c = cls();
    openExcelDialog({
      title: '행발 엑셀', records: items(), context: { grade: c.grade, classNo: c.classNo },
      fileBase: `행발_${year}_${c.grade}-${c.classNo}`, label: '행동특성 및 종합의견',
      onImport: async (rows) => {
        const mine = rows.filter((x) => Number(x.grade) === Number(c.grade) && Number(x.classNo) === Number(c.classNo) && nums().includes(x.num));
        if (!mine.length) { toast('이 반 학생의 내용이 없어요.', 'warn'); return null; }
        const over = mine.filter((x) => recOf(x.num).finalText.trim()).length;
        if (over && !await openDialog({ title: '덮어쓸까요?', body: h('p', {}, `${over}명은 이미 내용이 있어요. 엑셀 내용으로 바꿀까요?`), actions: [{ label: '취소', value: false }, { label: '바꾸기', value: true, primary: true }] })) return null;
        mine.forEach((x) => save({ ...recOf(x.num), finalText: x.text }));
        draw();
        return mine.length;
      },
    });
  }

  draw();
  return root;
}
