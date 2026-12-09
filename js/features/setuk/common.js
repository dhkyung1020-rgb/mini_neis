// 세특 화면들이 함께 쓰는 도우미
import { h } from '../../ui/dom.js';
import { newId } from '../../core/ids.js';
import { getSetting, setSetting } from '../../core/settings.js';
import { getSubjects, addSubject } from '../../core/subjects.js';

export const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);

export function bankOf(store) {
  return {
    units: store.all('bank_units'),
    activities: store.all('bank_activities'),
    sentences: store.all('bank_sentences'),
  };
}

/** 세그먼트 버튼 (라디오 그룹). options: [{ value, label, style? }] */
export function segmented({ label, options, value, onChange, className = '' }) {
  const group = h('div.seg' + (className ? '.' + className : ''), { role: 'radiogroup', 'aria-label': label });
  const btns = options.map((o) => h('button', {
    type: 'button', role: 'radio',
    'aria-checked': String(o.value === value),
    'aria-label': o.ariaLabel || `${label}: ${o.label}`,
    tabIndex: o.value === value ? 0 : -1,
    dataset: o.dataset || {},
    onclick: () => onChange(o.value),
  }, o.label));
  group.addEventListener('keydown', (e) => {
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    let j = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % btns.length;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + btns.length) % btns.length;
    if (j != null) { e.preventDefault(); btns[j].focus(); btns[j].click(); }
  });
  group.append(...btns);
  return group;
}

/** 처음 쓰는 사람에게 예시 단원 하나를 넣어 준다 (한 번만) */
export function seedExampleOnce(store) {
  if (getSetting(store, 'exampleSeeded')) return;
  if (store.all('bank_units').length) { setSetting(store, 'exampleSeeded', true); return; }
  const year = store.year;
  // 과목이 하나도 없으면 지우거나 이름을 바꿔 쓸 수 있는 예시 과목을 하나 만든다
  const subject = getSubjects(store)[0] || addSubject(store, '예시 과목');
  const unitId = newId('u');
  const actId = newId('a');
  store.put('bank_units', { id: unitId, year, subject: subject.id, name: '(예시) 1단원', order: 0 });
  store.put('bank_activities', { id: actId, year, unitId, name: '(예시) 모둠 탐구 발표', order: 0, semester: 0 });
  const S = [
    ['A', '모둠 탐구에서 주제를 깊이 있게 조사하고, 근거를 들어 자신의 생각을 논리적으로 발표함.'],
    ['A', '탐구 주제와 관련된 자료를 체계적으로 정리하고, 구체적 사례를 들어 핵심 내용을 설명함.'],
    ['B', '모둠 탐구에 성실히 참여하여 조사한 내용을 정리해 발표함.'],
    ['B', '주어진 탐구 주제를 조사하고 핵심 내용을 정리하여 발표함.'],
    ['C', '모둠 탐구에 참여하여 조사한 내용을 정리함.'],
  ];
  S.forEach(([level, text], i) => store.put('bank_sentences', { id: newId('s'), year, activityId: actId, level, text, order: i }));
  setSetting(store, 'exampleSeeded', true);
}

/** 화면 상태(학기·과목·반 등)를 탭을 옮겨도 기억 */
const VIEW_KEY = 'ajunice:setukView';
export function viewState() {
  try { return JSON.parse(sessionStorage.getItem(VIEW_KEY)) || {}; } catch { return {}; }
}
export function saveViewState(patch) {
  sessionStorage.setItem(VIEW_KEY, JSON.stringify({ ...viewState(), ...patch }));
}
