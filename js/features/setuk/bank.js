// 문장 은행: 과목 → 단원 → 수업활동 → A/B/C → 변형 문장
import { h } from '../../ui/dom.js';
import { newId } from '../../core/ids.js';
import { LEVELS } from '../../core/schema.js';
import { getSubjects, findSubject } from '../../core/subjects.js';
import { subjectManager } from '../subjects.js';
import { countBytes } from '../../core/bytes.js';
import { getSetting } from '../../core/settings.js';
import { confirmBox } from '../../ui/modal.js';
import { byOrder, segmented, viewState, saveViewState } from './common.js';
import { openImportLastYear } from './import.js';
import { openBankAi } from './bank-ai.js';

const expanded = new Set(); // 문장 칸을 펼친 활동 id

export function renderBank(ctx) {
  const { store } = ctx;
  const root = h('div.bank');
  let subject = viewState().bankSubject;

  const rerender = () => {
    const y = window.scrollY;
    root.replaceChildren(...build());
    window.scrollTo(0, y);
  };

  // 순서 바꾸기: 같은 묶음 안에서 위·아래로
  function move(table, list, item, dir) {
    const i = list.indexOf(item);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    list.forEach((row, k) => { if (row.order !== k) store.put(table, { ...row, order: k }); });
    rerender();
  }

  function addUnit() {
    const units = store.where('bank_units', (u) => u.subject === subject);
    const id = newId('u');
    store.put('bank_units', { id, year: store.year, subject, name: '새 단원', order: units.length });
    rerender();
    root.querySelector(`[data-unit-name="${id}"]`)?.select();
  }

  function addActivity(unit) {
    const acts = store.where('bank_activities', (a) => a.unitId === unit.id);
    const id = newId('a');
    store.put('bank_activities', { id, year: store.year, unitId: unit.id, name: '새 수업활동', order: acts.length, semester: 0 });
    expanded.add(id);
    rerender();
    root.querySelector(`[data-act-name="${id}"]`)?.select();
  }

  function addSentence(act, level) {
    const list = store.where('bank_sentences', (s) => s.activityId === act.id && s.level === level);
    const id = newId('s');
    store.put('bank_sentences', { id, year: store.year, activityId: act.id, level, text: '', order: list.length });
    rerender();
    root.querySelector(`[data-sentence="${id}"]`)?.focus();
  }

  async function deleteUnit(unit) {
    const acts = store.where('bank_activities', (a) => a.unitId === unit.id);
    const nS = store.where('bank_sentences', (s) => acts.some((a) => a.id === s.activityId)).length;
    if (!await confirmBox('단원 삭제', `「${unit.name}」 단원과 그 안의 수업활동 ${acts.length}개, 문장 ${nS}개를 지울까요?`, '삭제')) return;
    for (const a of acts) deleteActivityRows(a);
    store.del('bank_units', unit.id);
    rerender();
  }
  function deleteActivityRows(act) {
    store.where('bank_sentences', (s) => s.activityId === act.id).forEach((s) => store.del('bank_sentences', s.id));
    store.del('bank_activities', act.id);
  }
  async function deleteActivity(act) {
    const n = store.where('bank_sentences', (s) => s.activityId === act.id).length;
    if (!await confirmBox('수업활동 삭제', `「${act.name}」 활동과 문장 ${n}개를 지울까요? 이미 조합한 학생 내용은 그대로 남아요.`, '삭제')) return;
    deleteActivityRows(act);
    rerender();
  }

  function sentenceRow(s, act, list) {
    const rule = getSetting(store, 'byteRule');
    const bytes = h('span.small.muted.num', {}, `${countBytes(s.text, rule)}B`);
    const ta = h('textarea.textarea.sentence-input', {
      rows: 2, value: s.text, dataset: { sentence: s.id },
      'aria-label': `${act.name} ${s.level}수준 변형 문장 ${list.indexOf(s) + 1}`,
      placeholder: '같은 뜻의 다른 표현을 적어요.',
      oninput: (e) => {
        store.put('bank_sentences', { ...store.get('bank_sentences', s.id), text: e.target.value });
        bytes.textContent = `${countBytes(e.target.value, rule)}B`;
      },
    });
    ta.value = s.text;
    return h('div.sentence-row', {},
      ta,
      h('div.sentence-tools', {},
        bytes,
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': '위로', onclick: () => move('bank_sentences', list, s, -1) }, '↑'),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': '아래로', onclick: () => move('bank_sentences', list, s, 1) }, '↓'),
        h('button.btn.btn-ghost.btn-xs', {
          type: 'button', 'aria-label': '이 변형 문장 삭제',
          onclick: () => { store.del('bank_sentences', s.id); rerender(); },
        }, '🗑')));
  }

  function activityBlock(act, acts) {
    const sentences = store.where('bank_sentences', (s) => s.activityId === act.id);
    const counts = LEVELS.map((lv) => `${lv} ${sentences.filter((s) => s.level === lv).length}`).join(' · ');
    const open = expanded.has(act.id);
    const nameInput = h('input.input.act-name', {
      value: act.name, dataset: { actName: act.id }, 'aria-label': '수업활동 이름',
      oninput: (e) => store.put('bank_activities', { ...store.get('bank_activities', act.id), name: e.target.value }),
      onchange: rerender, // 버튼 이름표(aria-label)도 새 이름으로
    });
    const sem = h('select.select.sem-select', {
      'aria-label': `${act.name} 학기`,
      onchange: (e) => store.put('bank_activities', { ...store.get('bank_activities', act.id), semester: Number(e.target.value) }),
    }, [[0, '1·2학기'], [1, '1학기'], [2, '2학기']].map(([v, l]) => h('option', { value: v, selected: Number(act.semester || 0) === v }, l)));

    return h('div.act-block', { dataset: { open: String(open) } },
      h('div.act-head', {},
        h('button.btn.btn-ghost.btn-sm.act-toggle', {
          type: 'button', 'aria-expanded': String(open), 'aria-label': `${act.name} 문장 ${open ? '접기' : '펼치기'}`,
          onclick: () => { open ? expanded.delete(act.id) : expanded.add(act.id); rerender(); },
        }, open ? '▾' : '▸'),
        nameInput, sem,
        h('span.small.muted.num.act-counts', {}, counts),
        h('button.btn.btn-sm.btn-ai', {
          type: 'button', title: '활동 내용을 보고 A·B·C 수준별 변형 문장을 AI가 만들어요',
          onclick: () => {
            const unit = store.get('bank_units', act.unitId);
            openBankAi({ store, act: store.get('bank_activities', act.id), unitName: unit?.name || '', subjectName: findSubject(store, subject)?.name || '',
              onDone: () => { expanded.add(act.id); rerender(); } });
          },
        }, '✨ AI 문장'),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': `${act.name} 위로`, onclick: () => move('bank_activities', acts, act, -1) }, '↑'),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': `${act.name} 아래로`, onclick: () => move('bank_activities', acts, act, 1) }, '↓'),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': `${act.name} 삭제`, onclick: () => deleteActivity(act) }, '🗑')),
      open && h('div.level-cols', {},
        LEVELS.map((lv) => {
          const list = sentences.filter((s) => s.level === lv).sort(byOrder);
          return h('div.level-col', {},
            h('div.level-col-head', {}, h('span.lv', { dataset: { lv }, 'aria-pressed': 'true', role: 'img', 'aria-label': `${lv} 수준` }, lv), h('span.small.muted', {}, `변형 ${list.length}개`)),
            list.map((s) => sentenceRow(s, act, list)),
            h('button.btn.btn-sm.add-sentence', { type: 'button', 'aria-label': `${act.name} ${lv}수준 변형 문장 추가`, onclick: () => addSentence(act, lv) }, '+ 변형 추가'));
        })));
  }

  function unitCard(unit, units) {
    const acts = store.where('bank_activities', (a) => a.unitId === unit.id).sort(byOrder);
    return h('section.card.unit-card', { 'aria-label': `단원 ${unit.name}` },
      h('div.unit-head', {},
        h('span.unit-no.hand', { 'aria-hidden': 'true' }, `${units.indexOf(unit) + 1}`),
        h('input.input.unit-name', {
          value: unit.name, dataset: { unitName: unit.id }, 'aria-label': '단원 이름',
          oninput: (e) => store.put('bank_units', { ...store.get('bank_units', unit.id), name: e.target.value }),
          onchange: rerender,
        }),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': `${unit.name} 단원 위로`, onclick: () => move('bank_units', units, unit, -1) }, '↑'),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': `${unit.name} 단원 아래로`, onclick: () => move('bank_units', units, unit, 1) }, '↓'),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': `${unit.name} 단원 삭제`, onclick: () => deleteUnit(unit) }, '🗑')),
      h('div.act-list', {}, acts.length ? acts.map((a) => activityBlock(a, acts)) : h('p.muted.small', {}, '아직 수업활동이 없어요.')),
      h('button.btn.btn-sm', { type: 'button', 'aria-label': `${unit.name} 단원에 수업활동 추가`, onclick: () => addActivity(unit) }, '+ 수업활동 추가'));
  }

  function build() {
    const subjects = getSubjects(store);
    if (!subjects.length) {
      return [h('section.card', { 'aria-labelledby': 'bk-subj' },
        h('h3.card-title', { id: 'bk-subj' }, '먼저 과목을 넣어 주세요'),
        h('p.muted.small', {}, '과목마다 단원 → 수업활동 → 성취수준별 문장을 쌓아 두고 해마다 다시 써요.'),
        subjectManager(store, { onChange: rerender }))];
    }
    if (!subjects.some((s) => s.id === subject)) subject = subjects[0].id;
    const subjName = findSubject(store, subject).name;
    const units = store.where('bank_units', (u) => u.subject === subject).sort(byOrder);
    return [
      h('div.toolbar', {},
        segmented({
          label: '과목', value: subject,
          options: subjects.map((s) => ({ value: s.id, label: s.name, dataset: { color: s.color } })),
          onChange: (v) => { subject = v; saveViewState({ bankSubject: v }); rerender(); },
          className: 'seg-subject',
        }),
        h('a.btn.btn-ghost.btn-sm', { href: '#/settings', 'aria-label': '과목 추가·편집 (설정으로 이동)' }, '과목 편집'),
        h('span.spacer'),
        h('button.btn', {
          type: 'button', 'aria-label': '이전 학년도 문장 가져오기',
          onclick: async () => { if (await openImportLastYear(ctx)) rerender(); },
        }, '작년 문장 가져오기'),
        h('button.btn.btn-primary', { type: 'button', 'aria-label': `${subjName}에 단원 추가`, onclick: addUnit }, '+ 단원 추가')),
      h('p.muted.small', {}, `${store.year}학년도 ${subjName} 문장 은행이에요. 단원과 수업활동은 ↑↓로 순서를 바꾸고, 조합할 때도 이 순서대로 문장이 이어져요.`),
      units.length
        ? h('div.stack', {}, units.map((u) => unitCard(u, units)))
        : h('div.card', {}, h('div.empty', {},
          h('p.hand', {}, '빈 실패예요'),
          h('p', {}, '「+ 단원 추가」로 시작하거나 작년 문장을 가져오세요.'))),
    ];
  }

  rerender();
  return root;
}

