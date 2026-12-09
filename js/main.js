// 아주 나이스 — 앱 시작점
// 세션이 없으면 표지(로그인)를, 있으면 작업 화면을 띄운다.
import { $ } from './ui/dom.js';
import { createStore } from './core/store.js';
import { createMockAdapter } from './core/adapter-mock.js';
import { createRemoteAdapter } from './core/adapter-remote.js';
import { h } from './ui/dom.js';
import { accountCard } from './features/account.js';
import { renderGuide } from './features/guide.js';
import { currentSchoolYear } from './core/schema.js';
import { getSession, clearSession, watchIdle } from './core/auth.js';
import { bindSaveStatus, bindUserMenu, bindTabs, markTab, fillYearSelect, applyTheme } from './ui/chrome.js';
import { logo } from './ui/logo.js';
import { toast } from './ui/toast.js';
import * as pages from './features/pages.js';
import { renderSetuk } from './features/setuk/index.js';
import { renderCover } from './features/cover.js';

const ROUTES = {
  setuk: renderSetuk,
  club: pages.renderClub,
  homeroom: pages.renderHomeroom,
  library: pages.renderLibrary,
  settings: pages.renderSettings,
  guide: renderGuide,
};
const YEAR_KEY = 'ajunice:year';

let store = null;
let session = null;

function parseHash() {
  const [r, sub] = location.hash.replace(/^#\/?/, '').split('/');
  return { route: ROUTES[r] ? r : 'setuk', sub: sub || '' };
}
const currentRoute = () => parseHash().route;

// 화면을 바꿀 때 이전 화면이 붙인 이벤트 등을 정리
let cleanups = [];
function render() {
  const { route, sub } = parseHash();
  cleanups.forEach((fn) => fn());
  cleanups = [];
  if (store.year == null && route !== 'guide') return; // 아직 불러오지 못함
  markTab(route);
  $('#main').replaceChildren(ROUTES[route]({ store, session, year: store.year, sub, onCleanup: (fn) => cleanups.push(fn) }));
}

function go(route) {
  if (currentRoute() === route) return;
  location.hash = '#/' + route;
}

async function changeYear(year) {
  const main = $('#main');
  const select = $('#year-select');
  // 남은 저장을 마치고 새 학년도를 불러오는 동안 화면을 잠근다
  main.setAttribute('aria-busy', 'true');
  main.inert = true;
  select.disabled = true;
  try {
    await store.load(year);
    sessionStorage.setItem(YEAR_KEY, String(year));
    render();
  } catch (err) {
    toast('학년도를 불러오지 못했어요: ' + err.message, 'error', 6000);
    select.value = String(store.year);
  } finally {
    main.removeAttribute('aria-busy');
    main.inert = false;
    select.disabled = false;
  }
}

/** 저장을 마치고 로그아웃 → 표지로 (새로 불러와 상태를 깨끗이) */
async function logout(notice) {
  try { await store?.flush(); } catch { /* 저장 실패해도 로그아웃은 진행 */ }
  clearSession(notice);
  history.replaceState(null, '', location.pathname);
  location.reload();
}

function bindShortcuts() {
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      store.flush().then(() => { if (store.status === 'saved') toast('저장했어요.', 'ok', 1500); });
    }
    // Ctrl+Enter(조합하기), 위·아래 화살표(학생 이동)는 각 작업 화면이 처리한다.
  });
}

/* ---------- 표지 ---------- */
function showCover() {
  document.title = '아주 나이스 · 로그인';
  $('#app').hidden = true;
  const cover = $('#cover');
  cover.replaceChildren(renderCover({
    onLogin: (session) => {
      cover.hidden = true;
      cover.replaceChildren();
      enterApp(session);
    },
  }));
  cover.hidden = false;
}

/* ---------- 작업 화면 ---------- */
async function enterApp(s) {
  session = s;
  document.title = '아주 나이스 · 생활기록부 작성·보관';
  // 개인 스크립트가 연결되어 있으면 내 구글 드라이브에, 아니면 이 브라우저에 저장
  const remote = Boolean(session.scriptUrl && session.linkKey);
  store = createStore(remote
    ? createRemoteAdapter({ url: session.scriptUrl, key: session.linkKey })
    : createMockAdapter(session.userId));

  $('#brand').prepend(logo({ size: 'sm' }));
  $('#user-name').textContent = session.userId + (session.mode === 'demo' ? ' (체험)' : '');

  const thisYear = currentSchoolYear();
  const years = [];
  for (let y = 2025; y <= thisYear + 1; y++) years.push(y);
  const saved = Number(sessionStorage.getItem(YEAR_KEY));
  const year = years.includes(saved) ? saved : thisYear;

  const select = $('#year-select');
  fillYearSelect(select, years, year);
  select.addEventListener('change', () => changeYear(Number(select.value)));

  bindSaveStatus(store);
  bindUserMenu({ onLogout: () => logout('로그아웃했어요.') });
  bindTabs(go);
  bindShortcuts();
  window.addEventListener('hashchange', render);
  watchIdle(() => logout('오래 쓰지 않아서 로그아웃했어요. 다시 로그인해 주세요.'));

  $('#app').hidden = false;
  $('#storage-where').textContent = remote ? '내 드라이브에 저장' : '이 브라우저에만 저장';
  $('#storage-where').dataset.kind = remote ? 'remote' : 'local';
  await loadFirst(year);
  if (session.linkKeyMissing) {
    toast('연결 키를 다시 넣어 주세요. (설정 → 계정과 연결)', 'warn', 8000);
  } else if (!remote) {
    toast('아직 개인 스크립트가 연결되지 않아 이 브라우저에만 저장돼요. 「사용 안내」를 보고 연결해 주세요.', 'warn', 7000);
  }
}

/** 처음 불러오기. 개인 스크립트에 닿지 못하면 다시 시도·연결 고치기 화면을 띄운다. */
async function loadFirst(year) {
  const main = $('#main');
  main.setAttribute('aria-busy', 'true');
  main.replaceChildren(h('div.card', {}, h('div.empty', {}, h('p', {}, '기록을 불러오는 중이에요…'))));
  try {
    await store.load(year);
    main.removeAttribute('aria-busy');
    render();
    main.focus();
  } catch (err) {
    main.removeAttribute('aria-busy');
    main.replaceChildren(h('div.stack', {},
      h('div.card', {}, h('div.empty', {},
        h('p.hand', {}, '개인 스크립트에서 기록을 불러오지 못했어요'),
        h('p', {}, err.message),
        h('div.row', { style: { justifyContent: 'center' } },
          h('button.btn.btn-primary', { type: 'button', onclick: () => loadFirst(year) }, '다시 시도'),
          h('a.btn', { href: '#/guide' }, '사용 안내 보기')))),
      accountCard(session)));
  }
}

function boot() {
  applyTheme();
  const session = getSession();
  if (session) enterApp(session).catch(fail);
  else showCover();
}

function fail(err) {
  console.error(err);
  toast('시작하지 못했어요: ' + err.message, 'error', 8000);
}

try { boot(); } catch (err) { fail(err); }
