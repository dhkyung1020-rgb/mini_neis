// 🎨 동아리: 활동 카드(문장 양식) → 부원별 참여 활동 체크 → 조합 → 다듬어 복사
import { h, debounce } from '../ui/dom.js';
import { newId } from '../core/ids.js';
import { getSetting } from '../core/settings.js';
import { countBytes, byteLevel } from '../core/bytes.js';
import { writeClipboard } from '../core/copy.js';
import { toast } from '../ui/toast.js';
import { openDialog, confirmBox } from '../ui/modal.js';
import { textEditor } from './editor.js';
import { openBulkCopy, STATUSES } from './copydialog.js';
import { openExcelDialog } from './excel.js';

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
const VIEW_KEY = 'ajunice:clubView';
const view = () => { try { return JSON.parse(sessionStorage.getItem(VIEW_KEY)) || {}; } catch { return {}; } };
const saveView = (p) => sessionStorage.setItem(VIEW_KEY, JSON.stringify({ ...view(), ...p }));
const sKey = (r) => `${r.grade}-${r.classNo}-${r.num}`;
const sortMembers = (a, b) => a.grade - b.grade || a.classNo - b.classNo || a.num - b.num;

/** 「1-3-5」, 「1-3-1~5」, 「1 3 5」 한 줄에 하나 → [{grade,classNo,num}] */
export function parseMembers(text) {
  const out = [];
  for (const line of String(text || '').split(/[\n,]+/)) {
    const m = line.trim().match(/^(\d+)\s*[-\s]\s*(\d+)\s*[-\s]\s*(\d+)(?:\s*[~∼-]\s*(\d+))?$/);
    if (!m) continue;
    const [g, c, a, b] = [m[1], m[2], m[3], m[4] ?? m[3]].map(Number);
    for (let n = Math.min(a, b); n <= Math.max(a, b); n++) out.push({ grade: g, classNo: c, num: n });
  }
  return out;
}

export function renderClub({ store }) {
  const year = store.year;
  const root = h('div');
  let sub = view().sub || 'write';
  let clubId = view().clubId;
  let selected = view().selected;

  const clubs = () => store.all('clubs').sort(byOrder);
  const acts = () => store.where('club_activities', (a) => a.clubId === clubId).sort(byOrder);
  const temps = (actId) => store.where('club_templates', (t) => t.activityId === actId).sort(byOrder);
  const members = () => store.where('club_records', (r) => r.clubId === clubId).sort(sortMembers);
  const limit = () => getSetting(store, 'byteLimits').club;
  const rule = () => getSetting(store, 'byteRule');
  const save = (r) => store.put('club_records', r);

  function head() {
    return h('div.page-head', {},
      h('div', {}, h('h2.page-title', {}, '동아리'), h('p.page-sub', {}, `${year}학년도 · 활동 카드마다 문장 양식을 모아 두고 부원별로 조합해요.`)),
      clubId && h('nav.subnav', { 'aria-label': '동아리 하위 메뉴' },
        [['write', '작성하기'], ['acts', '활동 카드'], ['members', '부원']].map(([id, label]) =>
          h('a', { href: '#/club', 'aria-current': sub === id ? 'page' : null, onclick: (e) => { e.preventDefault(); sub = id; saveView({ sub }); draw(); } }, label))));
  }

  function clubBar() {
    const list = clubs();
    return h('div.toolbar', {},
      list.length > 0 && h('div.seg', { role: 'radiogroup', 'aria-label': '동아리 고르기' },
        list.map((c) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(c.id === clubId), onclick: () => { clubId = c.id; selected = null; saveView({ clubId, selected }); draw(); } }, c.name))),
      h('button.btn.btn-xs', {
        type: 'button',
        onclick: async () => {
          const name = prompt('동아리 이름');
          if (!name?.trim()) return;
          const c = store.put('clubs', { id: newId('club'), year, name: name.trim(), order: list.length });
          clubId = c.id; sub = list.length ? sub : 'acts'; saveView({ clubId, sub }); draw();
        },
      }, '+ 동아리'),
      clubId && h('button.btn.btn-xs.btn-ghost', {
        type: 'button',
        onclick: () => {
          const c = store.get('clubs', clubId);
          const name = prompt('동아리 이름 바꾸기', c.name);
          if (name?.trim()) { store.put('clubs', { ...c, name: name.trim() }); draw(); }
        },
      }, '이름 바꾸기'),
      clubId && h('button.btn.btn-xs.btn-ghost', {
        type: 'button',
        onclick: async () => {
          if (!await confirmBox('동아리 지우기', '이 동아리의 활동 카드와 부원 기록을 모두 지울까요? 되돌릴 수 없어요.', '지우기')) return;
          acts().forEach((a) => { temps(a.id).forEach((t) => store.del('club_templates', t.id)); store.del('club_activities', a.id); });
          members().forEach((m) => store.del('club_records', m.id));
          store.del('clubs', clubId);
          clubId = clubs()[0]?.id; saveView({ clubId }); draw();
        },
      }, '지우기'));
  }

  function draw() {
    if (!clubs().some((c) => c.id === clubId)) clubId = clubs()[0]?.id;
    if (!clubId) {
      root.replaceChildren(head(), clubBar(), h('div.card', {}, h('div.empty', {},
        h('p.hand', {}, '아직 동아리가 없어요'), h('p', {}, '「+ 동아리」로 맡은 동아리를 넣어 주세요.'))));
      return;
    }
    const body = sub === 'acts' ? drawActs() : sub === 'members' ? drawMembers() : drawWrite();
    root.replaceChildren(head(), clubBar(), body);
  }

  /* ---------- 활동 카드 ---------- */
  function drawActs() {
    const list = acts();
    return h('div.stack', {},
      list.map((a, i) => h('section.card.unit-card', {},
        h('div.row', {},
          h('input.input', { value: a.name, 'aria-label': '활동 이름', style: { flex: '1' }, onchange: (e) => store.put('club_activities', { ...a, name: e.target.value.trim() || a.name }) }),
          h('button.btn.btn-xs.btn-ghost', { type: 'button', 'aria-label': '위로', disabled: i === 0, onclick: () => { swap(list, i, i - 1); } }, '↑'),
          h('button.btn.btn-xs.btn-ghost', { type: 'button', 'aria-label': '아래로', disabled: i === list.length - 1, onclick: () => { swap(list, i, i + 1); } }, '↓'),
          h('button.btn.btn-xs.btn-ghost', {
            type: 'button', 'aria-label': `${a.name} 지우기`,
            onclick: async () => { if (await confirmBox('활동 지우기', `「${a.name}」과 문장 양식을 지울까요?`, '지우기')) { temps(a.id).forEach((t) => store.del('club_templates', t.id)); store.del('club_activities', a.id); draw(); } },
          }, '지우기')),
        h('p.small.muted', {}, '문장 양식(변형)을 여러 개 넣으면 부원마다 골고루 나눠 써요.'),
        temps(a.id).map((t, k) => {
          const ta = h('textarea.textarea.small', { rows: 2, 'aria-label': `${a.name} 문장 ${k + 1}` });
          ta.value = t.text;
          ta.addEventListener('input', debounce(() => store.put('club_templates', { ...store.get('club_templates', t.id), text: ta.value }), 300));
          return h('div.sentence-row', {}, h('span.small.muted', {}, `${k + 1}.`), ta,
            h('span.small.muted.num', {}, `${countBytes(t.text, rule())}B`),
            h('button.btn.btn-xs.btn-ghost', { type: 'button', 'aria-label': `문장 ${k + 1} 지우기`, onclick: () => { store.del('club_templates', t.id); draw(); } }, '✕'));
        }),
        h('button.btn.btn-xs', { type: 'button', onclick: () => { store.put('club_templates', { id: newId('ct'), year, activityId: a.id, text: '', order: temps(a.id).length }); draw(); } }, '+ 문장 양식'))),
      h('form.card.row', {
        onsubmit: (e) => {
          e.preventDefault();
          const name = e.target.an.value.trim();
          if (!name) return;
          store.put('club_activities', { id: newId('ca'), year, clubId, name, order: list.length });
          draw();
        },
      }, h('input.input', { name: 'an', placeholder: '새 활동 이름 (예: 3월 오리엔테이션, 작품 전시회)', 'aria-label': '새 활동 이름', style: { flex: '1' } }),
      h('button.btn.btn-primary', { type: 'submit' }, '활동 넣기')));
  }
  function swap(list, i, j) {
    store.put('club_activities', { ...list[i], order: j });
    store.put('club_activities', { ...list[j], order: i });
    draw();
  }

  /* ---------- 부원 ---------- */
  function drawMembers() {
    const ms = members();
    const input = h('textarea.textarea', { rows: 4, placeholder: '한 줄에 한 명: 1-3-5 (학년-반-번호)\n같은 반 여러 명: 1-3-1~4', 'aria-label': '부원 넣기' });
    return h('div.grid-2', {},
      h('form.card.stack', {
        onsubmit: (e) => {
          e.preventDefault();
          const add = parseMembers(input.value);
          if (!add.length) { toast('「1-3-5」 모양으로 넣어 주세요.', 'warn'); return; }
          let n = 0;
          for (const m of add) {
            const id = `${year}|${clubId}|${sKey(m)}`;
            if (store.get('club_records', id)) continue;
            save({ id, year, clubId, ...m, status: '재학', picks: {}, memo: '', finalText: '', edited: false, copied: false });
            n++;
          }
          toast(`${n}명을 넣었어요.`, 'ok');
          draw();
        },
      }, h('h3.card-title', {}, '부원 넣기'), input, h('p.small.muted', {}, '학생은 학년-반-번호로만 구분해요. 이름은 넣지 않아요.'),
      h('div.row', {}, h('button.btn.btn-primary', { type: 'submit' }, '넣기'))),
      h('section.card', {}, h('h3.card-title', {}, `부원 ${ms.length}명`),
        ms.length ? h('ul.member-list', {}, ms.map((m) => h('li', {},
          h('span.num', {}, sKey(m)), m.status !== '재학' && h('span.flag', {}, m.status),
          h('button.btn.btn-xs.btn-ghost', {
            type: 'button', 'aria-label': `${sKey(m)} 빼기`,
            onclick: async () => { if (!m.finalText.trim() || await confirmBox('부원 빼기', `${sKey(m)} 학생과 쓴 내용을 지울까요?`, '빼기')) { store.del('club_records', m.id); draw(); } },
          }, '빼기')))) : h('p.muted', {}, '아직 부원이 없어요.')));
  }

  /* ---------- 작성하기 ---------- */
  const tableWrap = h('div.table-wrap');
  const panel = h('aside.student-panel.card', { 'aria-label': '부원별 내용' });

  function composeOf(m, picks) {
    return acts().filter((a) => a.id in picks).map((a) => {
      const ts = temps(a.id).filter((t) => t.text.trim());
      return (ts.find((t) => t.id === picks[a.id]) || ts[0])?.text.trim() || '';
    }).filter(Boolean).join(' ');
  }
  function fill(picks, index) {
    const out = { ...picks };
    for (const a of acts()) {
      if (!(a.id in out)) continue;
      const ts = temps(a.id).filter((t) => t.text.trim());
      if (!ts.some((t) => t.id === out[a.id])) out[a.id] = ts.length ? ts[index % ts.length].id : '';
    }
    return out;
  }

  function drawWrite() {
    const ms = members();
    const as = acts();
    if (!ms.length || !as.length) {
      return h('div.card', {}, h('div.empty', {},
        h('p.hand', {}, !as.length ? '활동 카드를 먼저 만들어 주세요' : '부원을 먼저 넣어 주세요'),
        h('button.btn.btn-primary', { type: 'button', onclick: () => { sub = !as.length ? 'acts' : 'members'; saveView({ sub }); draw(); } }, !as.length ? '활동 카드로' : '부원 넣으러 가기')));
    }
    if (!ms.some((m) => m.id === selected)) selected = ms[0].id;
    const done = ms.filter((m) => m.status === '전출' || m.finalText.trim()).length;
    const toolbar = h('div.toolbar', {},
      h('span.progress.small', {}, h('span.progress-bar', { style: { '--p': `${Math.round(done / ms.length * 100)}%` } }), `${done}/${ms.length}`),
      h('span.spacer'),
      h('button.btn.btn-primary', { type: 'button', onclick: composeAll, title: '체크한 활동의 문장을 이어 붙여요' }, '조합하기'),
      h('button.btn', { type: 'button', onclick: excel }, '엑셀'),
      h('button.btn', { type: 'button', onclick: copyAll }, '전체 복사'));
    const box = h('div', {}, toolbar, h('div.write-split', {}, tableWrap, panel));
    drawTable();
    drawPanel();
    return box;
  }

  function drawTable() {
    const ms = members();
    const as = acts();
    const head = h('tr', {},
      h('th.col-num', { scope: 'col' }, '학생'),
      as.map((a) => h('th.col-act', { scope: 'col' },
        h('div.act-title', {}, a.name),
        h('div.col-bulk', {},
          h('button.mini-lv.wide', { type: 'button', 'aria-label': `${a.name} 모두 참여`, onclick: () => setCol(a.id, true) }, '모두'),
          h('button.mini-lv', { type: 'button', 'aria-label': `${a.name} 모두 빼기`, onclick: () => setCol(a.id, false) }, '✕')))),
      h('th.col-status', { scope: 'col' }, '상태'));
    const rows = ms.map((m) => {
      const b = countBytes(m.finalText, rule());
      return h('tr', { class: [m.id === selected && 'is-selected', m.status === '전출' && 'is-unwritten'].filter(Boolean).join(' '), onclick: (e) => { if (!e.target.closest('input,button')) select(m.id); } },
        h('th.col-num', { scope: 'row' }, h('button.num-btn', { type: 'button', 'aria-label': `${sKey(m)} 내용 보기`, onclick: () => select(m.id) }, sKey(m))),
        as.map((a) => h('td.col-act', {}, h('input', {
          type: 'checkbox', checked: a.id in (m.picks || {}), disabled: m.status === '전출', 'aria-label': `${sKey(m)} ${a.name} 참여`,
          onchange: (e) => { toggle(m.id, a.id, e.target.checked); },
        }))),
        h('td.col-status', {}, h('div.status-flags', {},
          m.status !== '재학' && h('span.flag.flag-muted', {}, m.status),
          m.status !== '전출' && h('span.flag.num', { dataset: { level: byteLevel(b, limit()) } }, m.finalText.trim() ? `${b}B` : '—'),
          m.stale && h('span.flag', { title: '활동을 바꿨어요. 조합하기를 누르면 반영돼요.' }, '↻'),
          m.edited && h('span.flag', { title: '직접 고침' }, '✎'),
          m.copied && h('span.flag.flag-ok', {}, '✔'))));
    });
    tableWrap.replaceChildren(h('table.write-table.plain', { 'aria-label': '동아리 부원 작성 표' }, h('thead', {}, head), h('tbody', {}, rows)));
  }

  function toggle(id, actId, on) {
    const m = store.get('club_records', id);
    const picks = { ...m.picks };
    if (on) picks[actId] = ''; else delete picks[actId];
    save({ ...m, picks, stale: true });
    drawTable(); if (id === selected) drawPanel();
  }
  function setCol(actId, on) {
    members().filter((m) => m.status !== '전출').forEach((m) => {
      const picks = { ...m.picks };
      if (on) picks[actId] = picks[actId] ?? ''; else delete picks[actId];
      save({ ...m, picks, stale: true });
    });
    drawTable(); drawPanel();
  }
  function select(id) { selected = id; saveView({ selected }); drawTable(); drawPanel(); }

  async function composeAll() {
    const ms = members().filter((m) => m.status !== '전출' && Object.keys(m.picks || {}).length);
    if (!ms.length) { toast('부원별로 참여한 활동을 체크해 주세요.', 'warn'); return; }
    const edited = ms.filter((m) => m.edited && m.finalText.trim());
    let skipEdited = false;
    if (edited.length) {
      const v = await openDialog({
        title: '직접 고친 학생이 있어요',
        body: h('p', {}, `${edited.map(sKey).join(', ')} 학생은 내용을 직접 고쳤어요.`),
        actions: [{ label: '취소', value: null }, { label: '고친 학생은 건너뛰기', value: 'skip', primary: true }, { label: '모두 덮어쓰기', value: 'all' }],
      });
      if (!v) return;
      skipEdited = v === 'skip';
    }
    ms.forEach((m, i) => {
      if (skipEdited && m.edited && m.finalText.trim()) return;
      const picks = fill(m.picks, i);
      save({ ...m, picks, finalText: composeOf(m, picks), edited: false, stale: false });
    });
    toast('조합했어요.', 'ok', 1500);
    draw();
  }

  function drawPanel() {
    const m = store.get('club_records', selected);
    if (!m) { panel.replaceChildren(h('p.muted', {}, '학생을 고르세요.')); return; }
    const ms = members();
    const i = ms.findIndex((x) => x.id === m.id);
    const status = h('div.seg', { role: 'radiogroup', 'aria-label': '상태' },
      STATUSES.map((s) => h('button', { type: 'button', role: 'radio', 'aria-checked': String((m.status || '재학') === s), onclick: () => { save({ ...store.get('club_records', m.id), status: s }); drawTable(); drawPanel(); } }, s)));
    const pickRows = acts().filter((a) => a.id in (m.picks || {})).map((a) => {
      const ts = temps(a.id).filter((t) => t.text.trim());
      return h('div.pick-row', {}, h('div.pick-main', {},
        h('div.small', {}, h('strong', {}, a.name)),
        ts.length ? h('select.select.small', {
          'aria-label': `${a.name} 문장 고르기`,
          onchange: (e) => {
            const cur = store.get('club_records', m.id);
            const picks = { ...cur.picks, [a.id]: e.target.value };
            save({ ...cur, picks, ...(cur.edited ? { stale: true } : { finalText: composeOf(cur, picks), stale: false }) });
            drawTable(); drawPanel();
          },
        }, !m.picks[a.id] && h('option', { value: '' }, '(조합하면 골라요)'), ts.map((t, k) => h('option', { value: t.id, selected: t.id === m.picks[a.id] }, `${k + 1}. ${t.text}`)))
          : h('div.small.muted', {}, '문장 양식이 없어요.')));
    });
    const refresh = debounce(drawTable, 400);
    const ed = textEditor({
      store, value: m.finalText, limit: limit(), label: `${sKey(m)} 동아리 활동 내용`, disabled: m.status === '전출', category: '동아리',
      onInput: (t) => {
        const cur = store.get('club_records', m.id);
        save({ ...cur, finalText: t, edited: t.trim() !== composeOf(cur, cur.picks).trim() && t.trim() !== '' });
        refresh();
      },
    });
    const memo = h('textarea.textarea.small', { rows: 2, 'aria-label': '메모', placeholder: '메모 (NEIS로 가지 않아요)' });
    memo.value = m.memo || '';
    memo.addEventListener('input', () => save({ ...store.get('club_records', m.id), memo: memo.value }));

    panel.replaceChildren(...[
      h('div.panel-head', {},
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': '이전 학생', disabled: i <= 0, onclick: () => select(ms[i - 1].id) }, '◀'),
        h('h3', {}, h('span.hand', {}, sKey(m))),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': '다음 학생', disabled: i >= ms.length - 1, onclick: () => select(ms[i + 1].id) }, '▶'),
        h('span.spacer'), status),
      m.stale && h('p.note.small', {}, '↻ 활동을 바꿨어요. 「조합하기」를 누르면 반영돼요.'),
      pickRows.length ? h('div.pick-list', {}, pickRows) : h('p.muted.small', {}, '표에서 참여한 활동을 체크해 주세요.'),
      ed.el,
      memo,
      h('div.row', {},
        h('button.btn.btn-sm', {
          type: 'button', disabled: m.status === '전출',
          onclick: () => { const cur = store.get('club_records', m.id); const picks = fill(cur.picks, i); save({ ...cur, picks, finalText: composeOf(cur, picks), edited: false, stale: false }); drawTable(); drawPanel(); },
        }, '이 학생만 조합'),
        h('span.spacer'),
        m.copied && h('span.copied-mark', {}, '✔ 복사함'),
        h('button.btn.btn-sm.btn-primary', {
          type: 'button', disabled: m.status === '전출',
          onclick: async () => {
            const cur = store.get('club_records', m.id);
            if (!cur.finalText.trim()) { toast('복사할 내용이 없어요.', 'warn'); return; }
            if (!await writeClipboard(cur.finalText.trim())) { toast('복사하지 못했어요.', 'error'); return; }
            save({ ...cur, copied: true }); toast('복사했어요.', 'ok', 1500); drawTable(); drawPanel();
          },
        }, '복사')),
    ].filter(Boolean));
  }

  function items() {
    return members().map((m) => ({ num: m.num, grade: m.grade, classNo: m.classNo, label: sKey(m), status: m.status, text: m.finalText, skip: m.status === '전출' || !m.finalText.trim() }));
  }
  async function copyAll() {
    if (await openBulkCopy({ store, title: `${store.get('clubs', clubId).name} 전체 복사`, items: items() })) {
      members().forEach((m) => { if (m.status !== '전출' && m.finalText.trim()) save({ ...m, copied: true }); });
      draw();
    }
  }
  function excel() {
    openExcelDialog({
      title: '동아리 엑셀', records: items(), fileBase: `동아리_${year}_${store.get('clubs', clubId).name}`, label: '특기사항',
      onImport: async (rows) => {
        const byKey = new Map(members().map((m) => [sKey(m), m]));
        const hit = rows.filter((r) => byKey.has(`${r.grade}-${r.classNo}-${r.num}`));
        if (!hit.length) { toast('부원과 맞는 학생이 없어요. 엑셀에 학년·반·번호 열이 있어야 해요.', 'warn'); return null; }
        if (!await confirmBox('가져오기', `${hit.length}명의 내용을 엑셀 내용으로 바꿀까요?`, '바꾸기')) return null;
        hit.forEach((r) => { const m = byKey.get(`${r.grade}-${r.classNo}-${r.num}`); save({ ...m, finalText: r.text, edited: true }); });
        draw();
        return hit.length;
      },
    });
  }

  draw();
  return root;
}
