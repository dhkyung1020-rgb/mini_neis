// 로그인·회원가입·세션
//
// 연결 키는 선생님 비밀번호로 잠가서(vault.js) 주소록에 보관한다.
// 어느 컴퓨터에서든 아이디·비밀번호로 로그인하면 브라우저가 키를 풀어 개인 스크립트에 연결한다.
//
// 원격 모드: 주소록 스크립트(ADDRESSBOOK_URL)에서 계정을 확인한다.
// 체험 모드: 주소록이 아직 없을 때. 계정을 이 브라우저(localStorage)에만 만든다.

import { ADDRESSBOOK_URL, IDLE_LOGOUT_MINUTES } from '../config.js';
import { postJSON, ApiError } from './api.js';
import { sealLinkKey, openLinkKey, isSealed } from './vault.js';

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
// 주소록 주소가 개인 스크립트 코드로 답하면(관리자가 주소록 프로젝트에 개인 스크립트 코드를 붙여넣은 경우) 알아보기 쉽게 알린다
const PERSONAL_CODES = new Set(['NOT_READY', 'LOCKED', 'BAD_ACTION']);
const call = async (action, payload) => {
  try { return await postJSON(ADDRESSBOOK_URL, { action, ...payload }); }
  catch (e) {
    if (e instanceof ApiError && (PERSONAL_CODES.has(e.code) || /연결 키|setup 함수/.test(e.message))) {
      throw new ApiError('주소록 스크립트에 개인 스크립트 코드가 들어가 있어요. 관리자가 주소록 Apps Script에 주소록 코드(gas/addressbook/Code.gs)를 다시 붙여넣고 새 버전으로 배포해야 해요.', { code: 'WRONG_SCRIPT' });
    }
    throw e;
  }
};

export async function signup({ userId, password, scriptUrl = '', linkKey = '' }) {
  const bad = validateCredentials(userId, password);
  if (bad) throw new ApiError(bad, { code: 'INVALID' });
  // 연결 키는 비밀번호로 잠가서 보낸다 (주소록 관리자도 볼 수 없음)
  const sealed = await sealLinkKey(linkKey, password);
  if (authMode() === 'remote') {
    await call('signup', { userId, password, scriptUrl, linkKey: sealed });
    return;
  }
  const users = demoUsers();
  if (users[userId.toLowerCase()]) throw new ApiError('이미 있는 아이디예요.', { code: 'EXISTS' });
  const salt = randomHex(16);
  users[userId.toLowerCase()] = { userId, salt, hash: await sha256Hex(salt + password), scriptUrl, linkKey: sealed, createdAt: new Date().toISOString() };
  localStorage.setItem(DEMO_USERS_KEY, JSON.stringify(users));
}

export async function login({ userId, password }) {
  const bad = validateCredentials(userId, password);
  if (bad) throw new ApiError('아이디 또는 비밀번호가 맞지 않아요.', { code: 'AUTH' });
  let session;
  let storedKey;
  if (authMode() === 'remote') {
    const d = await call('login', { userId, password });
    storedKey = d.linkKey;
    session = { mode: 'remote', userId: d.userId, scriptUrl: d.scriptUrl, token: d.token, tokenExp: d.exp };
  } else {
    const u = demoUsers()[userId.toLowerCase()];
    if (!u || u.hash !== await sha256Hex(u.salt + password)) throw new ApiError('아이디 또는 비밀번호가 맞지 않아요.', { code: 'AUTH' });
    storedKey = u.linkKey;
    session = { mode: 'demo', userId: u.userId, scriptUrl: u.scriptUrl };
  }
  // 잠긴 연결 키를 방금 넣은 비밀번호로 푼다 (이 브라우저 안에서만)
  const linkKey = await openLinkKey(storedKey, password);
  session.linkKey = linkKey || '';
  // 관리자가 비밀번호를 초기화하면 예전 비밀번호로 잠긴 키는 풀 수 없다 → 다시 넣어야 함
  session.linkKeyMissing = Boolean(session.scriptUrl) && !linkKey;
  // 예전 방식(평문)으로 저장된 키는 이번에 잠가서 다시 저장
  if (linkKey && storedKey && !isSealed(storedKey)) {
    try { await saveLink({ session, scriptUrl: session.scriptUrl, linkKey, password }); } catch { /* 다음 로그인 때 다시 시도 */ }
  }
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  touch();
  return session;
}

/**
 * 개인 스크립트 주소·연결 키를 등록하거나 바꾼다. 연결 키를 잠가야 하므로 비밀번호가 필요하다.
 */
export async function saveLink({ session, scriptUrl, linkKey, password }) {
  const sealed = await sealLinkKey(linkKey, password);
  if (session.mode === 'remote') {
    await call('updateLink', { token: session.token, scriptUrl, linkKey: sealed });
  } else {
    const users = demoUsers();
    const u = users[session.userId.toLowerCase()];
    if (!u || u.hash !== await sha256Hex(u.salt + password)) throw new ApiError('비밀번호가 맞지 않아요.', { code: 'AUTH' });
    Object.assign(u, { scriptUrl, linkKey: sealed });
    localStorage.setItem(DEMO_USERS_KEY, JSON.stringify(users));
  }
  Object.assign(session, { scriptUrl, linkKey, linkKeyMissing: false });
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

/** 비밀번호 바꾸기: 연결 키도 새 비밀번호로 다시 잠가서 함께 저장 */
export async function changePassword({ session, password, newPassword }) {
  const bad = validateCredentials(session.userId, newPassword);
  if (bad) throw new ApiError(bad, { code: 'INVALID' });
  const sealed = await sealLinkKey(session.linkKey || '', newPassword);
  if (session.mode === 'remote') {
    await call('changePassword', { token: session.token, password, newPassword, linkKey: sealed });
  } else {
    const users = demoUsers();
    const u = users[session.userId.toLowerCase()];
    if (!u || u.hash !== await sha256Hex(u.salt + password)) throw new ApiError('지금 비밀번호가 맞지 않아요.', { code: 'AUTH' });
    u.salt = randomHex(16);
    u.hash = await sha256Hex(u.salt + newPassword);
    u.linkKey = sealed;
    localStorage.setItem(DEMO_USERS_KEY, JSON.stringify(users));
  }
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

/**
 * 공용 AI: 관리자 주소록 스크립트에 있는 Claude 키로 AI를 부른다. 키는 주소록 스크립트 안에만 있다.
 * 보내는 것은 사이트가 만든 지시문(문장 내용)뿐. 체험 모드에서는 쓸 수 없다.
 */
export async function sharedAi({ prompt, json }) {
  const s = getSession();
  if (!s || s.mode !== 'remote' || !s.token) throw new ApiError('공용 AI는 로그인해야 쓸 수 있어요.', { code: 'NO_SHARED_AI' });
  // 이 호출은 call() 을 거치지 않는다: 예전 주소록(ai 없음)의 BAD_ACTION 을 「잘못된 코드」로 보지 않게
  return postJSON(ADDRESSBOOK_URL, { action: 'ai', token: s.token, prompt, json }, { retries: 0, timeout: 100000 });
}
