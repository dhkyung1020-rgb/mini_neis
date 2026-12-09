// 한땀 — 앱 시작점
import { $ } from './ui/dom.js';
import { createStore } from './core/store.js';
import { createMockAdapter } from './core/adapter-mock.js';
import { currentSchoolYear } from './core/schema.js';
import { bindSaveStatus, bindUserMenu, bindTabs, markTab, fillYearSelect } from './ui/chrome.js';
import { toast } from './ui/toast.js';
import * as pages from './features/pages.js';
import { renderSetuk } from './features/setuk/index.js';

const ROUTES = {
  setuk: renderSetuk,
  club: pages.renderClub,
  homeroom: pages.renderHomeroom,
  library: pages.renderLibrary,
  settings: pages.renderSettings,
};
const YEAR_KEY = 'hanttam:year';

// 2단계: 브라우저 저장소(mock)로 동작. 6·7단계에서 로그인 후 원격 저장소로 바뀐다.
const store = createStore(createMockAdapter());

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
  markTab(route);
  const main = $('#main');
  main.replaceChildren(ROUTES[route]({ store, year: store.year, sub, onCleanup: (fn) => cleanups.push(fn) }));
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

function bindShortcuts() {
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      store.flush().then(() => { if (store.status === 'saved') toast('저장했어요.', 'ok', 1500); });
    }
    // Ctrl+Enter(조합하기), 위·아래 화살표(학생 이동)는 각 작업 화면이 처리한다.
  });
}

async function start() {
  const thisYear = currentSchoolYear();
  const years = [];
  for (let y = 2025; y <= thisYear + 1; y++) years.push(y);
  const saved = Number(sessionStorage.getItem(YEAR_KEY));
  const year = years.includes(saved) ? saved : thisYear;

  const select = $('#year-select');
  fillYearSelect(select, years, year);
  select.addEventListener('change', () => changeYear(Number(select.value)));

  bindSaveStatus(store);
  bindUserMenu({ onLogout: async () => { await store.flush(); toast('체험 모드에서는 로그아웃이 없어요. (7단계에서 연결)', 'info'); } });
  bindTabs(go);
  bindShortcuts();
  window.addEventListener('hashchange', render);

  await store.load(year);
  render();
}

start().catch((err) => {
  console.error(err);
  toast('시작하지 못했어요: ' + err.message, 'error', 8000);
});
