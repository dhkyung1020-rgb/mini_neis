// 2단계 임시 화면들. 각 탭의 실제 기능은 다음 단계에서 이 자리를 채운다.
import { h } from '../ui/dom.js';
import { getSetting, setSetting } from '../core/settings.js';
import { applyTheme, getThemePref } from '../ui/chrome.js';
import { toast } from '../ui/toast.js';

function pageHead(title, sub) {
  return h('div.page-head', {}, h('div', {}, h('h2.page-title', {}, title), h('p.page-sub', {}, sub)));
}

function comingSoon(step, what) {
  return h('div.card', {},
    h('div.empty', {},
      h('p.hand', {}, '아직 바느질 중이에요'),
      h('p', {}, `${step}단계에서 ${what}을(를) 만들어요.`)));
}

export const renderClub = () => h('div', {}, pageHead('동아리', '활동 카드마다 문장 양식을 모아 두고 학생별로 조합해요.'), comingSoon(5, '동아리 작업대'));
export const renderHomeroom = () => h('div', {}, pageHead('담임(행발)', '키워드 칩과 관찰 메모로 행동특성 및 종합의견을 짜요.'), comingSoon(5, '행발 작업대'));
export const renderLibrary = () => h('div', {}, pageHead('문장 보관함', '내 보관함과 선생님들이 함께 쓰는 공용 보관함이에요.'), comingSoon(7, '문장 보관함'));

/* ---------- ⚙️ 설정 (테마 + 백업) ---------- */
export function renderSettings({ store }) {
  const pref = getThemePref();
  const themeRadios = [['system', '시스템 설정 따르기'], ['light', '리넨 (밝게)'], ['dark', '데님 (어둡게)']].map(([v, label]) =>
    h('label.chip', {},
      h('input', { type: 'radio', name: 'theme', value: v, checked: pref === v, onchange: () => applyTheme(v) }),
      label));

  const limits = getSetting(store, 'byteLimits');
  const share = getSetting(store, 'myShare');
  const limitInput = (key, label) => h('label.field', {},
    h('span.field-label', {}, label),
    h('input.input.num', {
      type: 'number', min: 0, step: 10, value: limits[key], 'aria-label': `${label} 바이트 한도`,
      oninput: (e) => { limits[key] = Number(e.target.value) || 0; setSetting(store, 'byteLimits', { ...limits }); },
    }));

  const fileInput = h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      if (backup.app !== 'hanttam') throw new Error('한땀 백업 파일이 아니에요');
      if (!confirm('지금 데이터를 백업 파일 내용으로 바꿀까요? 되돌릴 수 없어요.')) return;
      await store.flush();
      await store.adapter.importAll(backup);
      await store.load(store.year);
      toast('백업을 불러왔어요.', 'ok');
    } catch (err) { toast('불러오지 못했어요: ' + err.message, 'error'); }
    e.target.value = '';
  } });

  async function exportBackup() {
    await store.flush();
    const backup = await store.adapter.exportAll();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `hanttam-backup-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return h('div', {},
    pageHead('설정', '작업대를 내 손에 맞게 맞춰요.'),
    h('div.grid-2', {},
      h('section.card', { 'aria-labelledby': 'st-theme' },
        h('h3.card-title', { id: 'st-theme' }, h('span.hand', {}, '화면 테마')),
        h('div.row', { role: 'radiogroup', 'aria-label': '화면 테마' }, themeRadios)),
      h('section.card', { 'aria-labelledby': 'st-bytes' },
        h('h3.card-title', { id: 'st-bytes' }, h('span.hand', {}, '바이트 한도')),
        h('div.grid-2', {}, limitInput('setuk', '세특'), limitInput('club', '동아리'), limitInput('homeroom', '행발')),
        h('h4.field-label', { style: { margin: '16px 0 4px' } }, '세특 「내 몫」 한도 (한 칸을 나눠 쓸 때, 0이면 쓰지 않음)'),
        h('div.grid-2', {}, ['기술1', '가정1', '기술2', '가정2'].map((sub) => h('label.field', {},
          h('span.field-label', {}, sub),
          h('input.input.num', {
            type: 'number', min: 0, step: 10, value: share[sub] || 0, 'aria-label': `${sub} 내 몫 바이트 한도`,
            oninput: (e) => { share[sub] = Number(e.target.value) || 0; setSetting(store, 'myShare', { ...share }); },
          }))))),
      h('section.card', { 'aria-labelledby': 'st-backup' },
        h('h3.card-title', { id: 'st-backup' }, h('span.hand', {}, '백업')),
        h('p.muted.small', {}, '모든 학년도의 데이터를 JSON 파일 하나로 내보내고 다시 가져와요.'),
        h('div.row', {},
          h('button.btn', { type: 'button', onclick: exportBackup, 'aria-label': '전체 데이터를 JSON 파일로 내보내기' }, '⬇️ 내보내기'),
          h('button.btn', { type: 'button', onclick: () => fileInput.click(), 'aria-label': 'JSON 백업 파일 가져오기' }, '⬆️ 가져오기'),
          fileInput))));
}
