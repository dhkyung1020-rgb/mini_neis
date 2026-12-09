// 상단바(학년도·저장 상태·사용자 메뉴)와 탭 동작
import { $, $$, h } from './dom.js';

const STATUS_TEXT = {
  saved: '저장됨',
  pending: '저장 대기',
  saving: '저장 중…',
  error: '저장 실패',
};

export function bindSaveStatus(store) {
  const box = $('#save-status');
  const label = $('.save-label', box);
  const retry = $('.save-retry', box);
  retry.addEventListener('click', () => store.retry());

  store.on('status', ({ status, error }) => {
    const prev = box.dataset.state;
    box.dataset.state = status;
    label.textContent = STATUS_TEXT[status];
    retry.hidden = status !== 'error';
    box.title = status === 'error' ? `저장하지 못했어요: ${error?.message || '네트워크 오류'} · 30초 뒤 다시 시도합니다` : '';
    if (prev === 'saving' && status === 'saved') {
      box.classList.remove('just-saved');
      void box.offsetWidth; // 애니메이션 다시 시작
      box.classList.add('just-saved');
    }
  });

  // 저장하지 않은 내용이 있으면 창을 닫기 전에 묻는다
  window.addEventListener('beforeunload', (e) => {
    if (store.hasUnsaved()) { e.preventDefault(); e.returnValue = ''; }
  });
}

/* ---------- 테마 ---------- */
const THEME_KEY = 'ajunice:theme';
const media = matchMedia('(prefers-color-scheme: dark)');

export function getThemePref() { return localStorage.getItem(THEME_KEY) || 'system'; }
export function applyTheme(pref = getThemePref()) {
  localStorage.setItem(THEME_KEY, pref);
  const dark = pref === 'dark' || (pref === 'system' && media.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $$('[data-theme-choice]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeChoice === pref)));
}
media.addEventListener('change', () => { if (getThemePref() === 'system') applyTheme('system'); });

/* ---------- 사용자 메뉴 (키보드: Enter/Space 열기, 위·아래 이동, Esc 닫기) ---------- */
export function bindUserMenu({ onLogout }) {
  const btn = $('#user-menu-btn');
  const list = $('#user-menu-list');
  const items = () => $$('button', list);

  const open = () => { list.hidden = false; btn.setAttribute('aria-expanded', 'true'); items()[0].focus(); };
  const close = (focusBtn = true) => { list.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (focusBtn) btn.focus(); };

  btn.addEventListener('click', () => (list.hidden ? open() : close()));
  btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); open(); } });
  list.addEventListener('keydown', (e) => {
    const all = items();
    const i = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); all[(i + 1) % all.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); all[(i - 1 + all.length) % all.length].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') close(false);
  });
  list.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.themeChoice) applyTheme(b.dataset.themeChoice);
    if (b.dataset.action === 'logout') onLogout();
    close();
  });
  document.addEventListener('click', (e) => {
    if (!list.hidden && !e.target.closest('.user-menu')) close(false);
  });
  applyTheme();
}

/* ---------- 학년도 선택 ---------- */
export function fillYearSelect(select, years, current) {
  select.replaceChildren(...years.map((y) => h('option', { value: y, selected: y === current }, `${y}학년도`)));
}

/* ---------- 탭 (왼쪽·오른쪽 화살표, Home/End) ---------- */
export function bindTabs(onSelect) {
  const tabs = $$('#tablist [role="tab"]');
  tabs.forEach((t) => {
    t.addEventListener('click', () => onSelect(t.dataset.route));
    t.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(t);
      let next = null;
      if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
      if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
      if (e.key === 'Home') next = tabs[0];
      if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); next.focus(); onSelect(next.dataset.route); }
    });
  });
}

export function markTab(route) {
  $$('#tablist [role="tab"]').forEach((t) => {
    const on = t.dataset.route === route;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    if (on) {
      $('#main').setAttribute('aria-labelledby', t.id);
      $('#main').style.setProperty('--thread', t.style.getPropertyValue('--thread'));
    }
  });
}
