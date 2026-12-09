// 세특 화면들이 함께 쓰는 도우미
import { h } from '../../ui/dom.js';
import { newId } from '../../core/ids.js';
import { getSetting, setSetting } from '../../core/settings.js';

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
  const unitId = newId('u');
  const actId = newId('a');
  store.put('bank_units', { id: unitId, year, subject: '기술1', name: '(예시) 기술의 발달과 생활', order: 0 });
  store.put('bank_activities', { id: actId, year, unitId, name: '(예시) 생활 속 기술 제품 조사 발표', order: 0, semester: 0 });
  const S = [
    ['A', '생활 속 기술 제품을 조사하여 기술 발달이 생활 방식에 끼친 영향을 근거를 들어 논리적으로 발표함.'],
    ['A', '일상에서 쓰는 기술 제품의 변화 과정을 체계적으로 조사하고, 기술 발달이 삶에 준 영향을 구체적 사례로 설명함.'],
    ['B', '생활 속 기술 제품을 조사하여 기술 발달이 생활에 준 영향을 발표함.'],
    ['B', '주변의 기술 제품을 조사하고 기술 발달로 달라진 생활 모습을 정리하여 발표함.'],
    ['C', '생활 속 기술 제품을 조사하고 그 특징을 정리함.'],
  ];
  S.forEach(([level, text], i) => store.put('bank_sentences', { id: newId('s'), year, activityId: actId, level, text, order: i }));
  setSetting(store, 'exampleSeeded', true);
}

/** 화면 상태(학기·과목·반 등)를 탭을 옮겨도 기억 */
const VIEW_KEY = 'hanttam:setukView';
export function viewState() {
  try { return JSON.parse(sessionStorage.getItem(VIEW_KEY)) || {}; } catch { return {}; }
}
export function saveViewState(patch) {
  sessionStorage.setItem(VIEW_KEY, JSON.stringify({ ...viewState(), ...patch }));
}
