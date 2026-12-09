// 로그인·회원가입·세션
//
// 원격 모드: 주소록 스크립트(ADDRESSBOOK_URL)에서 공용 비밀번호와 계정을 확인한다.
// 체험 모드: 주소록이 아직 없을 때. 계정을 이 브라우저(localStorage)에만 만든다.
//           공용 비밀번호는 코드에 넣지 않으므로 체험 모드에서는 확인하지 않는다.

import { ADDRESSBOOK_URL, IDLE_LOGOUT_MINUTES } from '../config.js';
import { postJSON, ApiError } from './api.js';

export const authMode = () => (ADDRESSBOOK_URL ? 'remote' : 'demo');

const SESSION_KEY = 'ajunice:session';
const ACTIVE_KEY = 'ajunice:lastActive';
const NOTICE_KEY = 'ajunice:logoutNotice';
const DEMO_USERS_KEY = 'ajunice:demoUsers';

export const USER_ID_RULE = /^[A-Za-z0-9_]{3,20}$/;

export function validateCredentials(userId, password) {
  if (!USER_ID_RULE.test(userId || '')) return '아이디는 영문·숫자·밑줄(_)로 3~20자예요.';
  if (!password || password.length < 6) return '비밀번호는 6자 이상이에요.';
  return null;
}

/* ---------- 주소록과 통신 ---------- */
const call = (action, payload) => postJSON(ADDRESSBOOK_URL, { action, ...payload });

export async function checkShared(shared) {
  if (authMode() === 'demo') return true;
  await call('checkShared', { shared });
  return true;
}

export async function signup({ shared, userId, password, scriptUrl = '', linkKey = '' }) {
  const bad = validateCredentials(userId, password);
  if (bad) throw new ApiError(bad, { code: 'INVALID' });
  if (authMode() === 'remote') {
    await call('signup', { shared, userId, password, scriptUrl, linkKey });
    return;
  }
  const users = demoUsers();
  if (users[userId.toLowerCase()]) throw new ApiError('이미 있는 아이디예요.', { code: 'EXISTS' });
  const salt = randomHex(16);
  users[userId.toLowerCase()] = { userId, salt, hash: await sha256Hex(salt + password), scriptUrl, linkKey, createdAt: new Date().toISOString() };
  localStorage.setItem(DEMO_USERS_KEY, JSON.stringify(users));
}

export async function login({ shared, userId, password }) {
  const bad = validateCredentials(userId, password);
  if (bad) throw new ApiError('아이디 또는 비밀번호가 맞지 않아요.', { code: 'AUTH' });
  let session;
  if (authMode() === 'remote') {
    const d = await call('login', { shared, userId, password });
    session = { mode: 'remote', userId: d.userId, scriptUrl: d.scriptUrl, linkKey: d.linkKey, token: d.token, tokenExp: d.exp };
  } else {
    const u = demoUsers()[userId.toLowerCase()];
    if (!u || u.hash !== await sha256Hex(u.salt + password)) throw new ApiError('아이디 또는 비밀번호가 맞지 않아요.', { code: 'AUTH' });
    session = { mode: 'demo', userId: u.userId, scriptUrl: u.scriptUrl, linkKey: u.linkKey };
  }
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  touch();
  return session;
}

/* ---------- 세션 ---------- */
export function getSession() {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    if (!s) return null;
    if (isIdleExpired()) { clearSession('오래 쓰지 않아서 로그아웃했어요. 다시 로그인해 주세요.'); return null; }
    return s;
  } catch { return null; }
}

export function clearSession(notice) {
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(ACTIVE_KEY);
  if (notice) sessionStorage.setItem(NOTICE_KEY, notice);
}

/** 로그아웃 뒤 표지에 띄울 한 줄 안내 (한 번만) */
export function takeLogoutNotice() {
  const n = sessionStorage.getItem(NOTICE_KEY);
  sessionStorage.removeItem(NOTICE_KEY);
  return n;
}

function touch() { sessionStorage.setItem(ACTIVE_KEY, String(Date.now())); }
function isIdleExpired() {
  const last = Number(sessionStorage.getItem(ACTIVE_KEY) || 0);
  return last > 0 && Date.now() - last > IDLE_LOGOUT_MINUTES * 60000;
}

/**
 * 입력이 없으면 자동 로그아웃. onExpire 에서 저장을 마친 뒤 로그아웃한다.
 * 돌려주는 함수를 부르면 감시를 멈춘다.
 */
export function watchIdle(onExpire) {
  let last = 0;
  const mark = () => { const now = Date.now(); if (now - last > 5000) { last = now; touch(); } };
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
  events.forEach((ev) => window.addEventListener(ev, mark, { passive: true }));
  const timer = setInterval(() => { if (isIdleExpired()) { stop(); onExpire(); } }, 30000);
  function stop() { clearInterval(timer); events.forEach((ev) => window.removeEventListener(ev, mark)); }
  return stop;
}

/* ---------- 체험 모드 도우미 ---------- */
function demoUsers() {
  try { return JSON.parse(localStorage.getItem(DEMO_USERS_KEY)) || {}; } catch { return {}; }
}
function randomHex(n) {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
