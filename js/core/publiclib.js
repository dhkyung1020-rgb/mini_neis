// 공용 문장 보관함 (주소록 스크립트). 학생 정보 없이 양식 문장만 오간다.
import { ADDRESSBOOK_URL } from '../config.js';
import { postJSON, ApiError } from './api.js';

export const publicAvailable = (session) => Boolean(ADDRESSBOOK_URL && session?.mode === 'remote' && session.token);

async function call(session, action, payload = {}) {
  if (!publicAvailable(session)) throw new ApiError('공용 보관함은 주소록 스크립트에 로그인했을 때 쓸 수 있어요.', { code: 'NO_ADDRESSBOOK' });
  if (session.tokenExp && Date.now() > Number(session.tokenExp)) throw new ApiError('로그인한 지 오래되었어요. 다시 로그인해 주세요.', { code: 'TOKEN' });
  return postJSON(ADDRESSBOOK_URL, { action, token: session.token, ...payload });
}

export const publicList = (session) => call(session, 'publicList');
export const publicAdd = (session, item) => call(session, 'publicAdd', { item });
export const publicDelete = (session, id) => call(session, 'publicDelete', { id });
