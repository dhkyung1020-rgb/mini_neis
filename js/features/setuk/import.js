// 「작년 문장 가져오기」: 이전 학년도의 단원·활동·문장을 통째로 또는 골라서 올해로 복사
// 같은 과목·같은 이름의 단원/활동이 이미 있으면 합치고, 이미 있는 문장은 다시 넣지 않는다.
import { h } from '../../ui/dom.js';
import { newId } from '../../core/ids.js';
import { subjectOrder, getSubjects, saveSubjects } from '../../core/subjects.js';
import { subjectBadge } from '../subjects.js';
import { openDialog } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { byOrder } from './common.js';

export async function openImportLastYear({ store }) {
  const years = [];
  for (let y = store.year - 1; y >= 2020; y--) years.push(y);

  const body = h('div.stack');
  const yearSel = h('select.select', { 'aria-label': '가져올 학년도' }, years.map((y) => h('option', { value: y }, `${y}학년도`)));
  const tree = h('div.import-tree', { role: 'group', 'aria-label': '가져올 단원과 수업활동' });
  let src = null;

  async function loadSource() {
    tree.replaceChildren(h('p.muted', {}, '불러오는 중…'));
    try {
      src = await store.adapter.loadYear(Number(yearSel.value));
    } catch (e) {
      tree.replaceChildren(h('p', {}, '불러오지 못했어요: ' + e.message));
      return;
    }
    const units = (src.bank_units || []).sort(byOrder);
    if (!units.length) { tree.replaceChildren(h('p.muted', {}, '이 학년도에는 문장 은행이 비어 있어요.')); return; }

    const nodes = [];
    const ord = subjectOrder(store);
    const subjectIds = [...new Set(units.map((u) => u.subject))].sort((a, b) => ord(a) - ord(b));
    for (const subject of subjectIds) {
      const us = units.filter((u) => u.subject === subject);
      if (!us.length) continue;
      nodes.push(h('h3.small', { style: { margin: '8px 0 2px' } }, subjectBadge(store, subject)));
      for (const u of us) {
        const acts = (src.bank_activities || []).filter((a) => a.unitId === u.id).sort(byOrder);
        const unitBox = h('input', { type: 'checkbox', checked: true, dataset: { unit: u.id }, 'aria-label': `단원 ${u.name} 전체` });
        const actBoxes = acts.map((a) => {
          const n = (src.bank_sentences || []).filter((s) => s.activityId === a.id).length;
          return h('label.import-act', {},
            h('input', { type: 'checkbox', checked: true, dataset: { act: a.id, unit: u.id }, 'aria-label': `활동 ${a.name}` }),
            ` ${a.name} `, h('span.muted.small', {}, `(문장 ${n})`));
        });
        unitBox.addEventListener('change', () => actBoxes.forEach((l) => { l.querySelector('input').checked = unitBox.checked; }));
        nodes.push(h('div.import-unit', {},
          h('label', {}, unitBox, h('strong', {}, ` ${u.name}`)),
          h('div.import-acts', {}, actBoxes)));
      }
    }
    tree.replaceChildren(...nodes);
  }

  const setAll = (v) => tree.querySelectorAll('input[type=checkbox]').forEach((c) => { c.checked = v; });

  body.append(
    h('p.muted.small', {}, `고른 단원·활동·문장을 ${store.year}학년도로 복사해요. 작년 기록은 그대로 남아요.`),
    h('div.row', {},
      h('label.field', {}, h('span.field-label', {}, '어느 학년도에서'), yearSel),
      h('span.spacer'),
      h('button.btn.btn-sm', { type: 'button', onclick: () => setAll(true), 'aria-label': '모두 고르기' }, '모두 고르기'),
      h('button.btn.btn-sm', { type: 'button', onclick: () => setAll(false), 'aria-label': '모두 풀기' }, '모두 풀기')),
    tree);

  yearSel.addEventListener('change', loadSource);
  if (!years.length) { body.replaceChildren(h('p', {}, '이전 학년도가 없어요.')); }
  else loadSource();

  return openDialog({
    title: '작년 문장 가져오기',
    body,
    wide: true,
    actions: [
      { label: '취소', value: null },
      {
        label: '가져오기', primary: true,
        value: () => {
          const picked = new Set([...tree.querySelectorAll('input[data-act]:checked')].map((c) => c.dataset.act));
          if (!src || !picked.size) { toast('가져올 활동을 골라 주세요.', 'warn'); return false; }
          const r = copyInto(store, src, picked);
          toast(`단원 ${r.units}개, 활동 ${r.acts}개, 문장 ${r.sentences}개를 가져왔어요.`, 'ok');
          return true;
        },
      },
    ],
  });
}

function copyInto(store, src, pickedActIds) {
  const year = store.year;
  ensureSubjects(store, src);
  const counts = { units: 0, acts: 0, sentences: 0 };
  const srcActs = (src.bank_activities || []).filter((a) => pickedActIds.has(a.id));
  const srcUnits = (src.bank_units || []).filter((u) => srcActs.some((a) => a.unitId === u.id)).sort(byOrder);

  for (const su of srcUnits) {
    let unit = store.all('bank_units').find((u) => u.subject === su.subject && u.name.trim() === su.name.trim());
    if (!unit) {
      const order = store.where('bank_units', (u) => u.subject === su.subject).length;
      unit = store.put('bank_units', { id: newId('u'), year, subject: su.subject, name: su.name, order });
      counts.units++;
    }
    for (const sa of srcActs.filter((a) => a.unitId === su.id).sort(byOrder)) {
      let act = store.all('bank_activities').find((a) => a.unitId === unit.id && a.name.trim() === sa.name.trim());
      if (!act) {
        const order = store.where('bank_activities', (a) => a.unitId === unit.id).length;
        act = store.put('bank_activities', { id: newId('a'), year, unitId: unit.id, name: sa.name, order, semester: sa.semester || 0 });
        counts.acts++;
      }
      const have = new Set(store.where('bank_sentences', (s) => s.activityId === act.id).map((s) => s.level + '|' + s.text.trim()));
      for (const ss of (src.bank_sentences || []).filter((s) => s.activityId === sa.id).sort(byOrder)) {
        if (!String(ss.text).trim() || have.has(ss.level + '|' + ss.text.trim())) continue;
        const order = store.where('bank_sentences', (s) => s.activityId === act.id && s.level === ss.level).length;
        store.put('bank_sentences', { id: newId('s'), year, activityId: act.id, level: ss.level, text: ss.text, order });
        counts.sentences++;
      }
    }
  }
  return counts;
}

/** 가져온 문장의 과목이 내 과목 목록에 없으면 (작년 설정 이름으로) 넣어 둔다 */
function ensureSubjects(store, src) {
  const mine = getSubjects(store);
  const srcList = (src.settings || []).find((r) => r.id === 'subjects')?.value || [];
  const missing = [...new Set((src.bank_units || []).map((u) => u.subject))].filter((id) => !mine.some((s) => s.id === id));
  if (!missing.length) return;
  saveSubjects(store, [...mine, ...missing.map((id, i) => srcList.find((s) => s.id === id) || { id, name: id, color: (mine.length + i) % 8 })]);
}
