// 동아리·행발·보관함 화면 연결과 ⚙️ 설정
import { h } from '../ui/dom.js';
import { getSetting, setSetting } from '../core/settings.js';
import { applyTheme, getThemePref } from '../ui/chrome.js';
import { toast } from '../ui/toast.js';
import { getSubjects } from '../core/subjects.js';
import { subjectManager } from './subjects.js';
import { accountCard } from './account.js';
import { DEFAULT_SETTINGS } from '../core/settings.js';
import { parsePairs, formatPairs } from '../core/lint.js';
import { countBytes } from '../core/bytes.js';
export { renderClub } from './club.js';
export { renderHomeroom } from './homeroom.js';
export { renderLibrary } from './library.js';

function pageHead(title, sub) {
  return h('div.page-head', {}, h('div', {}, h('h2.page-title', {}, title), h('p.page-sub', {}, sub)));
}

/* ---------- ⚙️ 설정 (테마 + 백업) ---------- */
export function renderSettings({ store, session }) {
  const pref = getThemePref();
  const themeRadios = [['system', '시스템 설정 따르기'], ['light', '밝게'], ['dark', '어둡게']].map(([v, label]) =>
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
      if (backup.app !== 'ajunice') throw new Error('아주 나이스 백업 파일이 아니에요');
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
    const a = h('a', { href: URL.createObjectURL(blob), download: `ajunice-backup-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // 「내 몫」 칸은 과목이 바뀌면 다시 그린다
  const shareBox = h('div.grid-2');
  const drawShare = () => {
    const subjects = getSubjects(store);
    shareBox.replaceChildren(...(subjects.length ? subjects.map((sub) => h('label.field', {},
      h('span.field-label', {}, sub.name),
      h('input.input.num', {
        type: 'number', min: 0, step: 10, value: share[sub.id] || 0, 'aria-label': `${sub.name} 내 몫 바이트 한도`,
        oninput: (e) => { share[sub.id] = Number(e.target.value) || 0; setSetting(store, 'myShare', { ...share }); },
      }))) : [h('p.muted.small', {}, '과목을 넣으면 여기서 과목별로 정할 수 있어요.')]));
  };
  drawShare();

  /* ---- 바이트 규칙 ---- */
  const rule = getSetting(store, 'byteRule');
  const ruleSample = h('span.small.muted');
  const drawSample = () => { ruleSample.textContent = `예: 「가나다 abc」 + 줄바꿈 = ${countBytes('가나다 abc\n', rule)}바이트`; };
  drawSample();
  const ruleInput = (key, label) => h('label.field', {},
    h('span.field-label', {}, label),
    h('input.input.num', { type: 'number', min: 0, max: 9, value: rule[key], 'aria-label': `${label} 바이트`,
      oninput: (e) => { rule[key] = Math.max(0, Number(e.target.value) || 0); setSetting(store, 'byteRule', { ...rule }); drawSample(); } }));

  /* ---- 자동 검사 목록 ---- */
  const typoTa = h('textarea.textarea.small', { rows: 8, 'aria-label': '맞춤법 목록 (틀린말 → 바른말)' });
  typoTa.value = formatPairs(getSetting(store, 'lintTypos'), ' → ');
  typoTa.addEventListener('change', () => setSetting(store, 'lintTypos', parsePairs(typoTa.value, '→')));
  const banTa = h('textarea.textarea.small', { rows: 8, 'aria-label': '기재 주의 낱말 목록 (낱말 | 안내)' });
  banTa.value = formatPairs(getSetting(store, 'lintBanned'), ' | ');
  banTa.addEventListener('change', () => setSetting(store, 'lintBanned', parsePairs(banTa.value, '|')));
  const resetLists = () => {
    if (!confirm('자동 검사 목록을 처음 상태로 되돌릴까요?')) return;
    setSetting(store, 'lintTypos', DEFAULT_SETTINGS.lintTypos);
    setSetting(store, 'lintBanned', DEFAULT_SETTINGS.lintBanned);
    typoTa.value = formatPairs(DEFAULT_SETTINGS.lintTypos, ' → ');
    banTa.value = formatPairs(DEFAULT_SETTINGS.lintBanned, ' | ');
  };

  const modelHint = (p) => p === 'gemini' ? '비워 두면 자동 (gemini-flash-latest)' : p === 'claude' ? '비워 두면 claude-opus-5-5' : '비워 두면 자동';
  const modelInput = h('input.input', { value: getSetting(store, 'aiModel') || '', placeholder: modelHint(getSetting(store, 'aiProvider') || 'auto'), 'aria-label': 'AI 모델 이름',
    onchange: (e) => setSetting(store, 'aiModel', e.target.value.trim()) });

  return h('div', {},
    pageHead('설정', '내 작업 환경을 맞춰요.'),
    h('div.grid-2', {},
      h('section.card', { 'aria-labelledby': 'st-subj', style: { gridColumn: '1 / -1' } },
        h('h3.card-title', { id: 'st-subj' }, h('span.hand', {}, '과목')),
        h('p.muted.small', {}, '가르치는 과목을 넣어요. 교과와 상관없이 쓸 수 있고, 한 과목을 학년·학기별로 나눠도 돼요(예: 국어1, 국어2).'),
        subjectManager(store, { onChange: drawShare })),
      session && accountCard(session, store),
      h('section.card', { 'aria-labelledby': 'st-theme' },
        h('h3.card-title', { id: 'st-theme' }, h('span.hand', {}, '화면 테마')),
        h('div.row', { role: 'radiogroup', 'aria-label': '화면 테마' }, themeRadios)),
      h('section.card', { 'aria-labelledby': 'st-bytes' },
        h('h3.card-title', { id: 'st-bytes' }, h('span.hand', {}, '바이트 한도')),
        h('div.grid-2', {}, limitInput('setuk', '세특'), limitInput('club', '동아리'), limitInput('homeroom', '행발')),
        h('h4.field-label', { style: { margin: '16px 0 4px' } }, '세특 「내 몫」 한도 (여러 선생님이 한 칸을 나눠 쓸 때, 0이면 쓰지 않음)'),
        shareBox),
      h('section.card', { 'aria-labelledby': 'st-rule' },
        h('h3.card-title', { id: 'st-rule' }, h('span.hand', {}, '바이트 계산 규칙')),
        h('p.muted.small', {}, 'NEIS 기준: 한글 3, 영문·숫자·빈칸 1, 줄바꿈 2. NEIS 규칙이 바뀌면 여기서 고쳐요.'),
        h('div.grid-2', {}, ruleInput('multi', '한글 등 한 글자'), ruleInput('ascii', '영문·숫자·빈칸'), ruleInput('newline', '줄바꿈')),
        ruleSample),
      h('section.card', { 'aria-labelledby': 'st-ai' },
        h('h3.card-title', { id: 'st-ai' }, h('span.hand', {}, 'AI')),
        h('p.muted.small', {}, 'API 키는 개인 스크립트의 스크립트 속성(Claude: ANTHROPIC_API_KEY, Gemini: GEMINI_API_KEY)에만 넣어요. 브라우저에는 저장하지 않아요.'),
        h('label.field', {}, h('span.field-label', {}, '어느 AI를 쓸까요?'),
          h('select.input', { 'aria-label': 'AI 종류',
            onchange: (e) => { setSetting(store, 'aiProvider', e.target.value); setSetting(store, 'aiModel', ''); modelInput.value = ''; modelInput.placeholder = modelHint(e.target.value); } },
            [['auto', '자동 (공용 AI가 있으면 공용, 없으면 내 개인 스크립트)'], ['shared', '공용 AI (관리자 제공 Claude)'], ['claude', '내 개인 스크립트의 Claude'], ['gemini', '내 개인 스크립트의 Gemini']]
              .map(([v, t]) => h('option', { value: v, selected: (getSetting(store, 'aiProvider') || 'auto') === v }, t)))),
        h('label.field', {}, h('span.field-label', {}, '모델 이름 (비우면 기본값)'), modelInput),
        h('p.muted.small', {}, 'Claude 기본: claude-opus-5-5 · 더 빠르고 싸게: claude-haiku-5-5 · 중간: claude-sonnet-5-5'),
        h('label.row.small', {}, h('input', { type: 'checkbox', checked: !getSetting(store, 'aiNoticeSeen'), onchange: (e) => setSetting(store, 'aiNoticeSeen', !e.target.checked) }), ' AI를 쓰기 전 개인정보 안내 다시 보기')),
      h('section.card', { 'aria-labelledby': 'st-lint', style: { gridColumn: '1 / -1' } },
        h('h3.card-title', { id: 'st-lint' }, h('span.hand', {}, '자동 검사')),
        h('p.muted.small', {}, '글을 쓰는 동안 밑줄로 알려 줘요. 목록은 한 줄에 하나씩 고칠 수 있어요. (칸을 벗어나면 저장)'),
        h('label.row.small', {}, h('input', { type: 'checkbox', checked: getSetting(store, 'lintStyle') !== false, onchange: (e) => setSetting(store, 'lintStyle', e.target.checked) }), ' 문체 검사 (「~했다.」 → 「~함.」 권장, 끝 마침표)'),
        h('div.grid-2', {},
          h('label.field', {}, h('span.field-label', {}, '맞춤법: 틀린말 → 바른말'), typoTa),
          h('label.field', {}, h('span.field-label', {}, '기재 주의 낱말: 낱말 | 안내'), banTa)),
        h('div.row', {}, h('button.btn.btn-xs', { type: 'button', onclick: resetLists }, '처음 목록으로 되돌리기'))),
      h('section.card', { 'aria-labelledby': 'st-backup' },
        h('h3.card-title', { id: 'st-backup' }, h('span.hand', {}, '백업')),
        h('p.muted.small', {}, '모든 학년도의 데이터를 JSON 파일 하나로 내보내고 다시 가져와요.'),
        h('div.row', {},
          h('button.btn', { type: 'button', onclick: exportBackup, 'aria-label': '전체 데이터를 JSON 파일로 내보내기' }, '내보내기'),
          h('button.btn', { type: 'button', onclick: () => fileInput.click(), 'aria-label': 'JSON 백업 파일 가져오기' }, '가져오기'),
          fileInput))));
}
