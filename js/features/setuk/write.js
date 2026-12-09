// 세특 작성 화면: 행 = 학생 번호, 열 = 그 학기의 수업활동
import { h, debounce } from '../../ui/dom.js';
import { LEVELS, SEMESTERS } from '../../core/schema.js';
import { getSubjects, findSubject } from '../../core/subjects.js';
import { getSetting, setSetting } from '../../core/settings.js';
import { countBytes, byteLevel } from '../../core/bytes.js';
import { activitiesFor, variantsOf, fillPicks, composeText, swapVariant, setukRecordId } from '../../core/compose.js';
import { findDuplicateGroups, describeGroup } from '../../core/dup.js';
import { buildBulkCopy, hasNewline, writeClipboard } from '../../core/copy.js';
import { openDialog, confirmBox } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { bankOf, segmented, viewState, saveViewState } from './common.js';
import { makeSortAssign } from './assign.js';
import { textEditor } from '../editor.js';
import { openExcelDialog } from '../excel.js';

const KEY_LEVEL = { a: 'A', b: 'B', c: 'C', 1: 'A', 2: 'B', 3: 'C' };
const NEXT_LEVEL = { '': 'A', A: 'B', B: 'C', C: '' };
const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
const isTyping = (el) => el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type !== 'checkbox'));

export function renderWrite(ctx) {
  const { store, onCleanup } = ctx;
  const vs = viewState();
  let semester = vs.semester || 1;
  let subject = vs.subject;
  let classKey = vs.classKey;
  let selected = vs.selectedNum ?? null;
  const checked = new Set();
  const swapCount = new Map();
  let C = null; // 현재 화면 맥락

  const root = h('div.setuk-write');
  const toolbarBox = h('div.toolbar');
  const bannerBox = h('div.dup-banner-box', { 'aria-live': 'polite' });
  const bulkBox = h('div');
  const tableWrap = h('div.table-wrap', { tabIndex: -1 });
  const panel = h('aside.student-panel.card', { 'aria-label': '학생별 내용' });
  root.append(toolbarBox, bannerBox, bulkBox, h('div.write-split', {}, tableWrap, panel));

  /* ---------- 맥락 계산 ---------- */
  function computeContext() {
    const assigns = store.where('assignments', (a) => Number(a.semester) === Number(semester)).sort(makeSortAssign(store));
    const subjects = getSubjects(store).map((s) => s.id).filter((id) => assigns.some((a) => a.subject === id));
    if (!subjects.includes(subject)) subject = subjects[0];
    const classes = assigns.filter((a) => a.subject === subject);
    const cls = classes.find((a) => a.id === classKey) || classes[0] || null;
    classKey = cls?.id;
    const bank = bankOf(store);
    const acts = subject ? activitiesFor(bank, subject, semester) : [];
    const nums = cls ? range(Number(cls.numFrom), Number(cls.numTo)) : [];
    if (cls && !nums.includes(selected)) selected = nums[0];
    saveViewState({ semester, subject, classKey, selectedNum: selected });

    const share = getSetting(store, 'myShare')?.[subject] || 0;
    const limit = share > 0 ? share : getSetting(store, 'byteLimits').setuk;
    const rule = getSetting(store, 'byteRule');

    // 중복 검사: 같은 학년도·같은 과목 전체
    const groups = subject ? findDuplicateGroups(store.where('setuk_records', (r) => r.subject === subject)) : [];
    const dupOf = new Map();
    groups.forEach((g) => g.forEach((r) => dupOf.set(r.id, g)));

    C = { assigns, subjects, classes, cls, acts, nums, sentences: bank.sentences, bank, limit, rule, share, groups, dupOf };
    return C;
  }

  function recOf(num, cls = C.cls) {
    const base = { year: store.year, semester: Number(semester), subject, grade: Number(cls.grade), classNo: Number(cls.classNo), num };
    const id = setukRecordId(base);
    return store.get('setuk_records', id) || { id, ...base, picks: {}, finalText: '', edited: false, unwritten: false, copied: false, stale: false };
  }
  const save = (rec) => store.put('setuk_records', rec);
  const actsForRec = (rec) => activitiesFor(C.bank, rec.subject, rec.semester);

  /* ---------- 그리기 ---------- */
  function renderAll() {
    computeContext();
    renderToolbar();
    if (!C.subjects.length) {
      bannerBox.replaceChildren(); bulkBox.replaceChildren();
      root.querySelector('.write-split').replaceChildren(h('div.card', { style: { gridColumn: '1 / -1' } }, h('div.empty', {},
        h('p.hand', {}, `${semester}학기에 맡은 반이 없어요`),
        h('p', {}, '담당 반을 넣으면 내 반이 모두 여기에 나타나요.'),
        h('a.btn.btn-primary', { href: '#/setuk/assign' }, '담당 반 설정하러 가기'))));
      return;
    }
    const split = root.querySelector('.write-split');
    if (!split.contains(tableWrap)) split.replaceChildren(tableWrap, panel);
    renderBanner();
    renderBulk();
    renderTable();
    renderPanel();
  }

  function renderToolbar() {
    const items = [
      segmented({ label: '학기', value: semester, options: SEMESTERS.map((s) => ({ value: s, label: `${s}학기` })),
        onChange: (v) => { semester = v; checked.clear(); renderAll(); } }),
    ];
    if (C.subjects.length) {
      items.push(
        segmented({ label: '과목', value: subject, className: 'seg-subject',
          options: C.subjects.map((id) => { const s = findSubject(store, id); return { value: id, label: s.name, dataset: { color: s.color } }; }),
          onChange: (v) => { subject = v; checked.clear(); renderAll(); } }),
        segmented({ label: '반', value: classKey, className: 'seg-class',
          options: C.classes.map((a) => ({ value: a.id, label: `${a.grade}-${a.classNo}`, ariaLabel: `${a.grade}학년 ${a.classNo}반` })),
          onChange: (v) => { classKey = v; checked.clear(); renderAll(); } }));
    }
    items.push(h('span.spacer'));
    if (C.cls) {
      const recs = C.nums.map((n) => recOf(n));
      const target = recs.filter((r) => !r.unwritten);
      const done = target.filter((r) => r.finalText.trim()).length;
      const unwritten = recs.length - target.length;
      const pct = target.length ? Math.round((done / target.length) * 100) : 0;
      items.push(
        h('div.progress', { role: 'progressbar', 'aria-label': '작성 진행률', 'aria-valuemin': 0, 'aria-valuemax': target.length, 'aria-valuenow': done },
          h('span.progress-bar', { style: { '--p': pct + '%' }, 'aria-hidden': 'true' }),
          h('span.small.num', {}, `작성 ${done}/${target.length}명${unwritten ? ` · 미작성 ${unwritten}명 제외` : ''}`)),
        h('button.btn.btn-primary', { type: 'button', onclick: composeClass, 'aria-label': '이 반 조합하기 (Ctrl+Enter)', title: 'Ctrl+Enter' }, '조합하기'),
        h('button.btn', { type: 'button', onclick: excelClass, 'aria-label': 'NEIS 엑셀 양식 채우기·내보내기·가져오기' }, '엑셀'),
        h('button.btn', { type: 'button', onclick: copyClass, 'aria-label': '반 전체 복사' }, '반 전체 복사'));
    }
    toolbarBox.replaceChildren(...items);
  }

  let bannerOpen = false;
  function renderBanner() {
    if (!C.groups.length) { bannerBox.replaceChildren(); return; }
    const people = C.groups.reduce((n, g) => n + g.length, 0);
    const details = h('details.note.dup-banner', { dataset: { kind: 'warn' }, open: bannerOpen,
      ontoggle: (e) => { bannerOpen = e.currentTarget.open; } },
      h('summary', {}, h('strong', {}, `⚠️ 내용이 완전히 같은 학생 ${people}명 (${C.groups.length}묶음)`),
        h('span.muted.small', {}, ` · ${store.year}학년도 ${findSubject(store, subject).name} 전체 기준 · 눌러서 보기`)),
      h('ul', {}, C.groups.map((g) => h('li', {}, `${describeGroup(g)} 내용이 완전히 같습니다`))));
    bannerBox.replaceChildren(details);
  }

  function renderBulk() {
    if (!checked.size) { bulkBox.replaceChildren(); return; }
    const actSel = h('select.select', { 'aria-label': '지정할 수업활동', style: { width: 'auto' } },
      h('option', { value: '*' }, '모든 활동'), C.acts.map((a) => h('option', { value: a.id }, a.name)));
    const apply = (level) => {
      const ids = actSel.value === '*' ? C.acts.map((a) => a.id) : [actSel.value];
      for (const n of checked) {
        const r = recOf(n);
        if (r.unwritten) continue;
        let picks = r.picks;
        for (const id of ids) picks = withLevel(picks, id, level);
        save({ ...r, picks, stale: true });
      }
      renderAll();
    };
    bulkBox.replaceChildren(h('div.bulkbar', { role: 'toolbar', 'aria-label': '선택한 학생 일괄 지정' },
      h('strong', {}, `선택 ${checked.size}명`), actSel,
      LEVELS.map((lv) => h('button.lv', { type: 'button', dataset: { lv }, 'aria-pressed': 'false', 'aria-label': `선택한 학생에게 ${lv} 지정`, onclick: () => apply(lv) }, lv)),
      h('button.btn.btn-sm', { type: 'button', onclick: () => apply(''), 'aria-label': '선택한 학생 수준 지우기' }, '지우기'),
      h('button.btn.btn-sm', { type: 'button', 'aria-label': '선택한 학생 미작성으로 표시', onclick: () => { for (const n of checked) save({ ...recOf(n), unwritten: true }); renderAll(); } }, '미작성으로'),
      h('button.btn.btn-sm', { type: 'button', 'aria-label': '선택한 학생 미작성 해제', onclick: () => { for (const n of checked) save({ ...recOf(n), unwritten: false }); renderAll(); } }, '미작성 해제'),
      h('span.spacer'),
      h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: () => { checked.clear(); renderAll(); }, 'aria-label': '선택 해제' }, '선택 해제')));
  }

  function withLevel(picks, actId, level) {
    const next = { ...picks };
    if (!level) delete next[actId];
    else next[actId] = { level, sentenceId: picks?.[actId]?.level === level ? picks[actId].sentenceId : undefined };
    return next;
  }

  function setLevel(num, actId, level) {
    const r = recOf(num);
    if (r.unwritten) return;
    save({ ...r, picks: withLevel(r.picks, actId, level), stale: true });
    selected = num;
    renderTable();
    renderPanel();
  }

  function renderTable() {
    const { acts, nums } = C;
    const scroll = [tableWrap.scrollTop, tableWrap.scrollLeft];
    const focusKey = document.activeElement?.dataset?.focusKey;

    const allBox = h('input', {
      type: 'checkbox', 'aria-label': '이 반 학생 모두 선택',
      checked: nums.length > 0 && nums.every((n) => checked.has(n)),
      onchange: (e) => { nums.forEach((n) => (e.target.checked ? checked.add(n) : checked.delete(n))); renderAll(); },
    });

    const head = h('tr', {},
      h('th.col-check', { scope: 'col' }, allBox),
      h('th.col-num', { scope: 'col' }, '번호'),
      acts.map((a) => h('th.col-act', { scope: 'col', title: `${a.unitName} › ${a.name}` },
        h('div.act-title', {}, a.name),
        h('div.act-unit', {}, a.unitName),
        h('div.col-bulk', { role: 'group', 'aria-label': `${a.name} 열 전체 지정` },
          LEVELS.map((lv) => h('button.mini-lv', { type: 'button', dataset: { lv }, 'aria-label': `${a.name} 열 전체 ${lv}`, onclick: () => setColumn(a.id, lv) }, lv)),
          h('button.mini-lv', { type: 'button', 'aria-label': `${a.name} 열 전체 지우기`, onclick: () => setColumn(a.id, '') }, '✕')))),
      h('th.col-status', { scope: 'col' }, '상태'));

    const rows = nums.map((n) => {
      const r = recOf(n);
      const dup = C.dupOf.has(r.id);
      const bytes = countBytes(r.finalText, C.rule);
      const lvl = byteLevel(bytes, C.limit);
      const tr = h('tr', {
        dataset: { num: n },
        class: [n === selected && 'is-selected', r.unwritten && 'is-unwritten', dup && 'is-dup'].filter(Boolean).join(' '),
        onclick: (e) => { if (!e.target.closest('button, input')) selectStudent(n); },
      },
        h('td.col-check', {}, h('input', {
          type: 'checkbox', checked: checked.has(n), 'aria-label': `${n}번 선택`,
          onchange: (e) => { e.target.checked ? checked.add(n) : checked.delete(n); renderToolbar(); renderBulk(); },
        })),
        h('th.col-num', { scope: 'row' }, h('button.num-btn', {
          type: 'button', 'aria-label': `${n}번 학생 내용 보기`, 'aria-current': n === selected ? 'true' : null,
          dataset: { focusKey: `n:${n}` }, onclick: () => selectStudent(n),
        }, n)),
        acts.map((a, ai) => {
          const lv = r.picks?.[a.id]?.level || '';
          return h('td.col-act', {}, h('button.cell', {
            type: 'button', disabled: r.unwritten,
            dataset: { focusKey: `c:${n}:${a.id}`, num: n, ai },
            'aria-label': `${n}번 ${a.name}: ${lv ? lv + '수준' : '비어 있음'}. A, B, C 키로 지정, Delete로 지우기`,
            onclick: () => setLevel(n, a.id, NEXT_LEVEL[lv]),
            onkeydown: (e) => cellKey(e, n, ai, a.id),
          }, lv ? h('span.lv', { dataset: { lv }, 'aria-pressed': 'true' }, lv) : h('span.cell-empty', { 'aria-hidden': 'true' })));
        }),
        h('td.col-status', {}, h('div.status-flags', {},
          r.unwritten
            ? h('span.flag.flag-muted', {}, '미작성')
            : [
              h('span.flag.num', { dataset: { level: lvl }, title: `${bytes} / ${C.limit} 바이트` }, r.finalText.trim() ? `${bytes}B` : '—'),
              r.stale && h('span.flag', { title: '수준을 바꿨어요. 조합하기를 누르면 반영돼요.' }, '↻'),
              r.edited && h('span.flag', { title: '직접 고친 내용' }, '✎'),
              r.copied && h('span.flag.flag-ok', { title: '복사함' }, '✔'),
              dup && h('button.btn.btn-xs.flag-dup', { type: 'button', 'aria-label': `${n}번 변형 문장으로 바꾸기`, onclick: () => swapFor(r) }, '중복 · 바꾸기'),
            ])));
      return tr;
    });

    const table = h('table.write-table', { 'aria-label': `${C.cls.grade}-${C.cls.classNo}반 ${findSubject(store, subject).name} ${semester}학기 작성 표` },
      h('thead', {}, head), h('tbody', {}, rows));
    if (!acts.length) {
      tableWrap.replaceChildren(h('div.empty', {},
        h('p.hand', {}, '이 학기 수업활동이 없어요'),
        h('p', {}, `${findSubject(store, subject).name} 문장 은행에 ${semester}학기(또는 1·2학기) 활동을 넣어 주세요.`),
        h('a.btn', { href: '#/setuk/bank' }, '문장 은행으로')));
    } else tableWrap.replaceChildren(table);
    tableWrap.scrollTop = scroll[0]; tableWrap.scrollLeft = scroll[1];
    if (focusKey) tableWrap.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: false });
  }

  function cellKey(e, n, ai, actId) {
    const k = e.key.toLowerCase();
    const i = C.nums.indexOf(n);
    const focusCell = (num, col) => {
      const a = C.acts[col];
      if (!a || num == null) return;
      selectStudent(num, false);
      tableWrap.querySelector(`[data-focus-key="${CSS.escape(`c:${num}:${a.id}`)}"]`)?.focus();
    };
    if (KEY_LEVEL[k] && !e.ctrlKey && !e.metaKey) { e.preventDefault(); setLevel(n, actId, KEY_LEVEL[k]); }
    else if (['delete', 'backspace', '0', '-'].includes(k)) { e.preventDefault(); setLevel(n, actId, ''); }
    else if (k === 'arrowdown') { e.preventDefault(); focusCell(C.nums[i + 1], ai); }
    else if (k === 'arrowup') { e.preventDefault(); focusCell(C.nums[i - 1], ai); }
    else if (k === 'arrowright') { e.preventDefault(); focusCell(n, ai + 1); }
    else if (k === 'arrowleft') { e.preventDefault(); focusCell(n, ai - 1); }
  }

  function setColumn(actId, level) {
    for (const n of C.nums) {
      const r = recOf(n);
      if (r.unwritten) continue;
      save({ ...r, picks: withLevel(r.picks, actId, level), stale: true });
    }
    renderAll();
  }

  function selectStudent(n, rerenderTable = true) {
    if (n == null) return;
    selected = n;
    saveViewState({ selectedNum: n });
    if (rerenderTable) renderTable();
    else tableWrap.querySelectorAll('tbody tr').forEach((tr) => tr.classList.toggle('is-selected', Number(tr.dataset.num) === n));
    renderPanel();
  }

  /* ---------- 학생 패널 ---------- */
  function renderPanel() {
    if (!C.cls || selected == null) { panel.replaceChildren(h('p.muted', {}, '학생을 고르세요.')); return; }
    const r = recOf(selected);
    const i = C.nums.indexOf(selected);
    const group = C.dupOf.get(r.id);
    const refreshLater = debounce(() => { computeContext(); renderBanner(); renderTable(); renderToolbar(); }, 400);
    const ed = textEditor({
      store, value: r.finalText, limit: C.limit, label: `${selected}번 최종 내용`, disabled: r.unwritten, category: '세특',
      placeholder: r.unwritten ? '미작성 학생이에요.' : '수준을 고르고 「조합하기」를 누르거나 직접 써요.',
      onInput: (text) => {
        const cur = recOf(selected);
        const composed = composeText(cur.picks, C.acts, C.sentences).trim();
        save({ ...cur, finalText: text, edited: text.trim() !== composed && text.trim() !== '' });
        refreshLater();
      },
    });
    const ta = ed.ta;
    ta.classList.add('final-text');

    const pickRows = C.acts.filter((a) => r.picks?.[a.id]?.level).map((a) => {
      const p = r.picks[a.id];
      const vs = variantsOf(C.sentences, a.id, p.level);
      return h('div.pick-row', {},
        h('span.lv', { dataset: { lv: p.level }, 'aria-pressed': 'true', role: 'img', 'aria-label': `${p.level}수준` }, p.level),
        h('div.pick-main', {},
          h('div.small', {}, h('strong', {}, a.name)),
          vs.length
            ? h('select.select.small', {
              'aria-label': `${a.name} 변형 문장 고르기`, disabled: r.unwritten,
              onchange: (e) => changeVariant(a.id, e.target.value),
            }, !p.sentenceId && h('option', { value: '' }, '(조합하면 무작위로 골라요)'),
            vs.map((s, k) => h('option', { value: s.id, selected: s.id === p.sentenceId }, `${k + 1}. ${s.text}`)))
            : h('div.small.muted', {}, `${p.level}수준 문장이 은행에 없어요.`)));
    });

    panel.replaceChildren(...[
      h('div.panel-head', {},
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': '이전 학생', disabled: i <= 0, onclick: () => selectStudent(C.nums[i - 1]) }, '◀'),
        h('h3', {}, h('span.hand', {}, `${C.cls.grade}-${C.cls.classNo}반 ${selected}번`)),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': '다음 학생', disabled: i >= C.nums.length - 1, onclick: () => selectStudent(C.nums[i + 1]) }, '▶'),
        h('span.spacer'),
        h('label.switch', {},
          h('input', { type: 'checkbox', checked: !!r.unwritten, 'aria-label': `${selected}번 미작성`,
            onchange: (e) => { save({ ...recOf(selected), unwritten: e.target.checked }); renderAll(); } }),
          ' 미작성')),
      group && h('div.note.small', { dataset: { kind: 'warn' } },
        h('p', {}, `⚠️ ${describeGroup(group)} 내용이 완전히 같습니다`),
        h('button.btn.btn-sm', { type: 'button', onclick: () => swapFor(r), 'aria-label': `${selected}번 문장 하나를 다른 변형으로 바꾸기` }, '변형 문장으로 바꾸기')),
      r.stale && !r.unwritten && h('p.note.small', {}, '↻ 수준을 바꿨어요. 「조합하기」를 누르면 내용에 반영돼요.'),
      pickRows.length ? h('div.pick-list', {}, pickRows) : h('p.muted.small', {}, '표에서 활동별 수준(A/B/C)을 골라 주세요.'),
      ed.el,
      C.share > 0 && h('p.small.muted', {}, '바이트 한도는 「내 몫」 기준이에요.'),
      h('div.row', {},
        h('button.btn.btn-sm', { type: 'button', disabled: r.unwritten, onclick: () => composeStudent(selected), 'aria-label': `${selected}번만 다시 조합` }, '이 학생만 조합'),
        h('span.spacer'),
        r.copied && h('span.copied-mark', {}, '✔ 복사함',
          h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': '복사함 표시 지우기', onclick: () => { save({ ...recOf(selected), copied: false }); renderTable(); renderPanel(); } }, '지우기')),
        h('button.btn.btn-sm.btn-primary', { type: 'button', disabled: r.unwritten, onclick: () => copyStudent(selected), 'aria-label': `${selected}번 내용 복사` }, '복사')),
    ].filter((x) => x != null && x !== false));
  }

  async function changeVariant(actId, sentenceId) {
    const r = recOf(selected);
    const picks = { ...r.picks, [actId]: { ...r.picks[actId], sentenceId } };
    let rebuild = true;
    if (r.edited && r.finalText.trim()) {
      const v = await openDialog({
        title: '직접 고친 내용이 있어요',
        body: h('p', {}, '새 변형 문장으로 내용을 다시 만들까요? 다시 만들면 직접 고친 부분은 사라져요.'),
        actions: [{ label: '변형만 바꾸고 내용은 그대로', value: 'keep' }, { label: '다시 만들기', value: 'rebuild', primary: true }],
      });
      if (!v) { renderPanel(); return; }
      rebuild = v === 'rebuild';
    }
    save(rebuild
      ? { ...r, picks, finalText: composeText(picks, C.acts, C.sentences), edited: false, stale: false }
      : { ...r, picks });
    renderAll();
  }

  /* ---------- 조합 ---------- */
  function composed(r) {
    const picks = fillPicks(r.picks, C.acts, C.sentences);
    return { ...r, picks, finalText: composeText(picks, C.acts, C.sentences), edited: false, stale: false };
  }

  async function composeClass() {
    if (!C.cls || !C.acts.length) return;
    const recs = C.nums.map((n) => recOf(n)).filter((r) => !r.unwritten && (Object.keys(r.picks || {}).length || r.finalText));
    const edited = recs.filter((r) => r.edited && r.finalText.trim());
    let skipEdited = false;
    if (edited.length) {
      const v = await openDialog({
        title: '직접 고친 학생이 있어요',
        body: h('p', {}, `${edited.map((r) => r.num + '번').join(', ')} 학생은 내용을 직접 고쳤어요. 다시 조합하면서 덮어쓸까요?`),
        actions: [
          { label: '취소', value: null },
          { label: '고친 학생은 건너뛰기', value: 'skip', primary: true },
          { label: '모두 덮어쓰기', value: 'all' },
        ],
      });
      if (!v) return;
      skipEdited = v === 'skip';
    }
    let n = 0;
    for (const r of recs) {
      if (skipEdited && r.edited && r.finalText.trim()) continue;
      save(composed(r));
      n++;
    }
    toast(`${C.cls.grade}-${C.cls.classNo}반 ${n}명을 조합했어요.`, 'ok');
    renderAll();
  }

  async function composeStudent(num) {
    const r = recOf(num);
    if (r.edited && r.finalText.trim() && !await confirmBox('다시 조합', `${num}번은 직접 고친 내용이 있어요. 덮어쓸까요?`, '덮어쓰기')) return;
    save(composed(r));
    renderAll();
  }

  async function swapFor(rec) {
    const cur = store.get('setuk_records', rec.id) || rec;
    const acts = actsForRec(cur);
    const count = swapCount.get(cur.id) || 0;
    const picks = swapVariant(fillPicks(cur.picks, acts, C.sentences), acts, C.sentences, count);
    if (!picks) { toast('바꿀 변형 문장이 없어요. 문장 은행에 같은 뜻의 문장을 하나 더 넣어 주세요.', 'warn', 5000); return; }
    if (cur.edited && !await confirmBox('변형 문장으로 바꾸기', `${cur.num}번은 직접 고친 내용이 있어요. 문장을 바꾸면 고친 부분이 사라져요.`, '바꾸기')) return;
    swapCount.set(cur.id, count + 1);
    save({ ...cur, picks, finalText: composeText(picks, acts, C.sentences), edited: false, stale: false });
    toast(`${cur.grade}-${cur.classNo}반 ${cur.num}번 문장 하나를 다른 변형으로 바꿨어요.`, 'ok');
    renderAll();
  }

  /* ---------- 복사 ---------- */
  async function copyStudent(num) {
    const r = recOf(num);
    if (!r.finalText.trim()) { toast('복사할 내용이 없어요.', 'warn'); return; }
    if (!await writeClipboard(r.finalText.trim())) { toast('복사하지 못했어요. 내용을 직접 선택해 복사해 주세요.', 'error'); return; }
    save({ ...r, copied: true });
    toast(`${num}번 내용을 복사했어요.`, 'ok', 1800);
    renderTable(); renderPanel();
  }

  async function copyClass() {
    const recs = C.nums.map((n) => recOf(n));
    const items = recs.map((r) => ({ num: r.num, text: r.finalText, skip: r.unwritten || !r.finalText.trim() }));
    const withNl = items.filter((it) => !it.skip && hasNewline(it.text)).map((it) => it.num + '번');
    let mode = getSetting(store, 'copyMode') || 'lines';
    let skipMode = 'omit';
    let flatten = withNl.length > 0;

    const preview = h('textarea.textarea.small', { readOnly: true, rows: 8, 'aria-label': '복사될 내용 미리보기' });
    const update = () => { preview.value = buildBulkCopy(items, { mode, skipMode, flatten }); };
    const radio = (name, value, label, cur, set) => h('label.chip', {},
      h('input', { type: 'radio', name, value, checked: cur === value, onchange: () => { set(value); update(); } }), label);

    const body = h('div.stack', {},
      h('fieldset.fieldset', {}, h('legend.field-label', {}, '복사 방식'),
        h('div.row', {},
          radio('cm', 'lines', '① 내용만, 한 줄에 한 명', mode, (v) => { mode = v; }),
          radio('cm', 'numbered', '② 번호 + 탭 + 내용', mode, (v) => { mode = v; }))),
      h('fieldset.fieldset', {}, h('legend.field-label', {}, '미작성·빈 학생'),
        h('div.row', {},
          radio('sk', 'omit', '빼기', skipMode, (v) => { skipMode = v; }),
          radio('sk', 'blank', '빈 줄로 두기', skipMode, (v) => { skipMode = v; }))),
      withNl.length && h('div.note.small', { dataset: { kind: 'warn' } },
        h('p', {}, `⚠️ ${withNl.join(', ')} 내용에 줄바꿈이 있어요. 여러 명을 한 번에 붙여넣으면 NEIS 표가 깨질 수 있어요.`),
        h('label', {}, h('input', { type: 'checkbox', checked: flatten, onchange: (e) => { flatten = e.target.checked; update(); } }), ' 줄바꿈을 공백으로 바꿔서 복사')),
      preview);
    update();

    await openDialog({
      title: `${C.cls.grade}-${C.cls.classNo}반 전체 복사`,
      body,
      actions: [
        { label: '취소', value: null },
        {
          label: '복사', primary: true,
          value: async () => {
            if (!preview.value.trim()) { toast('복사할 내용이 없어요.', 'warn'); return false; }
            if (!await writeClipboard(preview.value)) { toast('복사하지 못했어요.', 'error'); return false; }
            setSetting(store, 'copyMode', mode);
            recs.forEach((r, k) => { if (!items[k].skip) save({ ...r, copied: true }); });
            toast('반 전체를 복사했어요. NEIS 표 첫 칸에 붙여넣으세요.', 'ok');
            renderAll();
            return true;
          },
        },
      ],
    });
  }

  /* ---------- 엑셀 ---------- */
  function excelClass() {
    const recs = C.nums.map((n) => recOf(n));
    openExcelDialog({
      title: `${C.cls.grade}-${C.cls.classNo}반 ${findSubject(store, subject).name} 엑셀`,
      records: recs.map((r) => ({ grade: r.grade, classNo: r.classNo, num: r.num, text: r.finalText, skip: r.unwritten || !r.finalText.trim(), status: r.unwritten ? '미작성' : '' })),
      context: { grade: Number(C.cls.grade), classNo: Number(C.cls.classNo) },
      fileBase: `세특_${store.year}_${findSubject(store, subject).name}_${semester}학기_${C.cls.grade}-${C.cls.classNo}`,
      label: '세부능력 및 특기사항',
      onImport: async (rows) => {
        const mine = rows.filter((x) => Number(x.grade) === Number(C.cls.grade) && Number(x.classNo) === Number(C.cls.classNo) && C.nums.includes(x.num));
        if (!mine.length) { toast('이 반 학생의 내용이 없어요.', 'warn'); return null; }
        const over = mine.filter((x) => recOf(x.num).finalText.trim()).length;
        if (over && !await confirmBox('덮어쓸까요?', `${over}명은 이미 내용이 있어요. 엑셀 내용으로 바꿀까요?`, '바꾸기')) return null;
        mine.forEach((x) => save({ ...recOf(x.num), finalText: x.text, edited: true }));
        renderAll();
        return mine.length;
      },
    });
  }

  /* ---------- 단축키 ---------- */
  const onKey = (e) => {
    if (!root.isConnected || document.querySelector('dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); composeClass(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !isTyping(e.target) && !e.target.closest?.('.cell, [role=radiogroup], [role=tablist], .menu')) {
      const i = C?.nums.indexOf(selected) ?? -1;
      const next = C?.nums[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next != null) {
        e.preventDefault();
        selectStudent(next);
        tableWrap.querySelector(`[data-focus-key="n:${next}"]`)?.focus();
      }
    }
  };
  document.addEventListener('keydown', onKey);
  onCleanup(() => document.removeEventListener('keydown', onKey));

  renderAll();
  return root;
}
