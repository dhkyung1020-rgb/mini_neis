/**
 * 아주 나이스 — 주소록 스크립트 (관리자 1명만 소유)
 *
 * 저장하는 것: ① 사용자 목록(아이디, 비밀번호 해시, 개인 스크립트 주소, 잠긴 연결 키, 가입일)
 *               연결 키는 선생님 브라우저에서 본인 비밀번호로 암호화된 채로 온다. 관리자도 풀 수 없다.
 *             ② 공용 문장 보관함(양식 문장만. 학생 정보 없음)
 * 학생 기록은 절대 저장하지 않는다.
 *
 * (선택) 공용 AI: 관리자의 Claude API 키로 로그인한 선생님 모두가 AI를 쓴다.
 *   [프로젝트 설정 → 스크립트 속성]
 *     ANTHROPIC_API_KEY  관리자의 Claude API 키 (필수, 브라우저로 나가지 않음)
 *     AI_DAILY_LIMIT     한 사람이 하루에 쓸 수 있는 횟수 (기본 100)
 *     AI_MODEL           모델 (기본 claude-sonnet-5-5)
 *     AI_USERS           (선택) 쉼표로 적은 아이디만 허용. 비우면 가입한 모두
 *   키를 넣은 뒤 편집기에서 testAi 함수를 한 번 실행해 권한을 허용하고 결과를 확인한다.
 *   문장은 Claude에 전달만 하고 여기에 저장하지 않는다. 사용 횟수(아이디별 숫자)만 오늘 날짜로 센다.
 *
 * 처음 한 번: 편집기에서 setup 함수를 실행 → 웹 앱으로 배포(실행: 나, 액세스: 모든 사용자)
 * 선생님 비밀번호 초기화: resetPassword 함수 안의 아이디를 고쳐 실행 → 실행 로그에 임시 비밀번호
 */

var SHEET_USERS = 'users';
var SHEET_PUBLIC = 'public_library';
var USER_HEADERS = ['userId', 'salt', 'pwHash', 'scriptUrl', 'linkKey', 'createdAt'];
var PUBLIC_HEADERS = ['id', 'category', 'subject', 'unit', 'activity', 'level', 'text', 'authorId', 'createdAt'];
var HASH_ROUNDS = 300;
var TOKEN_HOURS = 6;
var MAX_FAILS = 5;            // 아이디별 비밀번호 연속 실패 허용 횟수
var LOCK_SECONDS = 600;       // 넘으면 10분 잠금
var AI_DEFAULT_MODEL = 'claude-sonnet-5-5';
var AI_DEFAULT_LIMIT = 100;
var ANTHROPIC_VERSION = '2026-10-21';
var MAX_SIGNUPS = 30;         // 10분 동안 새로 만들 수 있는 계정 수 (전체)

/* ======================= 관리자가 편집기에서 실행하는 함수 ======================= */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEET_USERS, USER_HEADERS);
  ensureSheet_(ss, SHEET_PUBLIC, PUBLIC_HEADERS);
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN_SECRET')) props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  Logger.log('준비 완료. 이제 [배포] → [새 배포] → 웹 앱(액세스: 모든 사용자)으로 배포하세요.');
}

/** 공용 AI 점검: 편집기에서 한 번 실행 → 「외부 서비스 연결」 권한을 허용하고, Claude가 답하는지 실행 로그로 확인 */
function testAi() {
  var key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!key) { Logger.log('❌ 스크립트 속성에 ANTHROPIC_API_KEY 가 없어요.'); return; }
  var model = String(PropertiesService.getScriptProperties().getProperty('AI_MODEL') || AI_DEFAULT_MODEL);
  var t = Date.now();
  try {
    var r = callClaude_(key, model, '다음 문장의 띄어쓰기만 고쳐라: 학생은 수업에 성실하게 참여 하였음.', false);
    Logger.log('✅ 공용 AI 정상 (' + r.model + ', ' + Math.round((Date.now() - t) / 1000) + '초): ' + r.text);
  } catch (e) {
    Logger.log('❌ ' + (e.userMessage || e.message || e));
  }
}

function resetPassword() {
  var USER_ID = 'teacher_id'; // ← 초기화할 아이디로 고친 뒤 실행
  var temp = Utilities.getUuid().slice(0, 8);
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var found = findUser_(USER_ID);
    if (!found) { Logger.log('그런 아이디가 없습니다: ' + USER_ID); return; }
    var salt = Utilities.getUuid();
    // 연결 키는 예전 비밀번호로 잠겨 있어 더는 풀 수 없으므로 비운다 (선생님이 로그인 후 다시 입력)
    found.sheet.getRange(found.row, 2, 1, 4).setValues([[salt, hashPassword_(salt, temp), found.data.scriptUrl, '']]);
    CacheService.getScriptCache().remove('fail:' + USER_ID.toLowerCase());
    Logger.log(USER_ID + ' 임시 비밀번호: ' + temp + '  (선생님께 전달하세요. 로그인 후 설정에서 연결 키를 다시 넣어야 해요)');
  } finally { lock.releaseLock(); }
}

/* ======================= 웹 앱 ======================= */

function doGet() {
  return json_({ ok: true, data: { app: 'ajunice-addressbook', sharedAi: !!PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY') } });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var handler = ACTIONS[body.action];
    if (!handler) return fail_('알 수 없는 요청이에요.', 'BAD_ACTION');
    return json_({ ok: true, data: handler(body) });
  } catch (err) {
    if (err && err.userMessage) return fail_(err.userMessage, err.code);
    console.error(err);
    return fail_('서버에서 문제가 생겼어요. 잠시 뒤 다시 해 주세요.', 'SERVER');
  }
}

var ACTIONS = {
  signup: function (b) {
    limitSignups_();
    var userId = String(b.userId || '').trim();
    var password = String(b.password || '');
    if (!/^[A-Za-z0-9_]{3,20}$/.test(userId)) throw userError_('아이디는 영문·숫자·밑줄(_)로 3~20자예요.', 'INVALID');
    if (password.length < 6) throw userError_('비밀번호는 6자 이상이에요.', 'INVALID');
    var scriptUrl = String(b.scriptUrl || '').trim();
    if (scriptUrl && !/^https:\/\/script\.google\.com\/macros\/s\/[^\/]+\/exec$/.test(scriptUrl)) throw userError_('개인 스크립트 주소 모양이 맞지 않아요.', 'INVALID');
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      if (findUser_(userId)) throw userError_('이미 있는 아이디예요.', 'EXISTS');
      var salt = Utilities.getUuid();
      sheet_(SHEET_USERS).appendRow([userId, salt, hashPassword_(salt, password), scriptUrl, String(b.linkKey || '').trim(), new Date().toISOString()]);
    } finally { lock.releaseLock(); }
    return true;
  },

  login: function (b) {
    var userId = String(b.userId || '').trim();
    var cache = CacheService.getScriptCache();
    var failKey = 'fail:' + userId.toLowerCase();
    var fails = Number(cache.get(failKey) || 0);
    if (fails >= MAX_FAILS) throw userError_('비밀번호를 여러 번 틀려서 10분 동안 잠겼어요.', 'LOCKED');
    var found = findUser_(userId);
    if (!found || hashPassword_(found.data.salt, String(b.password || '')) !== found.data.pwHash) {
      cache.put(failKey, String(fails + 1), LOCK_SECONDS);
      throw userError_('아이디 또는 비밀번호가 맞지 않아요.', 'AUTH');
    }
    cache.remove(failKey);
    var exp = Date.now() + TOKEN_HOURS * 3600 * 1000;
    return {
      userId: found.data.userId,
      scriptUrl: found.data.scriptUrl,
      linkKey: found.data.linkKey,
      token: makeToken_(found.data.userId, exp),
      exp: exp,
    };
  },

  /** 개인 스크립트 주소·연결 키를 나중에 등록하거나 바꿀 때 */
  updateLink: function (b) {
    var userId = verifyToken_(b.token);
    var scriptUrl = String(b.scriptUrl || '').trim();
    if (scriptUrl && !/^https:\/\/script\.google\.com\/macros\/s\/[^\/]+\/exec$/.test(scriptUrl)) throw userError_('개인 스크립트 주소 모양이 맞지 않아요.', 'INVALID');
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var found = findUser_(userId);
      if (!found) throw userError_('계정을 찾지 못했어요.', 'AUTH');
      found.sheet.getRange(found.row, 4, 1, 2).setValues([[scriptUrl, String(b.linkKey || '').trim()]]);
    } finally { lock.releaseLock(); }
    return true;
  },

  changePassword: function (b) {
    var userId = verifyToken_(b.token);
    var next = String(b.newPassword || '');
    if (next.length < 6) throw userError_('비밀번호는 6자 이상이에요.', 'INVALID');
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var found = findUser_(userId);
      if (!found || hashPassword_(found.data.salt, String(b.password || '')) !== found.data.pwHash) throw userError_('지금 비밀번호가 맞지 않아요.', 'AUTH');
      var salt = Utilities.getUuid();
      // 연결 키는 브라우저가 새 비밀번호로 다시 잠가서 보낸다
      found.sheet.getRange(found.row, 2, 1, 4).setValues([[salt, hashPassword_(salt, next), found.data.scriptUrl, String(b.linkKey || '')]]);
    } finally { lock.releaseLock(); }
    return true;
  },

  /* ---------- 공용 문장 보관함 ---------- */
  publicList: function (b) {
    verifyToken_(b.token);
    var values = sheet_(SHEET_PUBLIC).getDataRange().getValues();
    var out = [];
    for (var i = 1; i < values.length; i++) out.push(rowToObj_(PUBLIC_HEADERS, values[i]));
    return out;
  },

  publicAdd: function (b) {
    var userId = verifyToken_(b.token);
    var item = b.item || {};
    var text = String(item.text || '').trim();
    if (!text) throw userError_('빈 문장은 올릴 수 없어요.', 'INVALID');
    if (text.length > 1000) throw userError_('문장이 너무 길어요.', 'INVALID');
    var row = {
      id: Utilities.getUuid(),
      category: String(item.category || ''), subject: String(item.subject || ''),
      unit: String(item.unit || ''), activity: String(item.activity || ''), level: String(item.level || ''),
      text: text, authorId: userId, createdAt: new Date().toISOString(),
    };
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try { sheet_(SHEET_PUBLIC).appendRow(PUBLIC_HEADERS.map(function (k) { return row[k]; })); }
    finally { lock.releaseLock(); }
    return row;
  },

  publicDelete: function (b) {
    var userId = verifyToken_(b.token);
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var sh = sheet_(SHEET_PUBLIC);
      var values = sh.getDataRange().getValues();
      for (var i = 1; i < values.length; i++) {
        if (values[i][0] === b.id) {
          if (String(values[i][7]).toLowerCase() !== userId.toLowerCase()) throw userError_('내가 올린 문장만 지울 수 있어요.', 'FORBIDDEN');
          sh.deleteRow(i + 1);
          return true;
        }
      }
    } finally { lock.releaseLock(); }
    return true;
  },

  /* ---------- 공용 AI (관리자의 Claude 키) ----------
   * 사이트는 문장 내용과 지시문만 보낸다. 학년·반·번호·학교 정보는 오지 않는다. 아무것도 저장하지 않는다.
   */
  ai: function (b) {
    var userId = verifyToken_(b.token);
    var p = PropertiesService.getScriptProperties();
    var key = p.getProperty('ANTHROPIC_API_KEY');
    if (!key) throw userError_('공용 AI가 꺼져 있어요.', 'NO_SHARED_AI');
    var allow = String(p.getProperty('AI_USERS') || '').split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(String);
    if (allow.length && allow.indexOf(String(userId).toLowerCase()) < 0) throw userError_('공용 AI를 쓸 수 있는 아이디가 아니에요. 관리자에게 물어보세요.', 'NO_SHARED_AI');
    var prompt = String(b.prompt || '').slice(0, 12000);
    if (!prompt) throw userError_('보낼 내용이 없어요.', 'INVALID');
    var limit = Number(p.getProperty('AI_DAILY_LIMIT')) || AI_DEFAULT_LIMIT;
    countAiUse_(userId, limit, false); // 한도만 먼저 확인
    var model = String(p.getProperty('AI_MODEL') || AI_DEFAULT_MODEL).replace(/[^A-Za-z0-9._-]/g, '');
    var r = callClaude_(key, model, prompt, !!b.json);
    r.usedToday = countAiUse_(userId, limit, true); // 성공한 것만 센다
    r.dailyLimit = limit;
    return r;
  },
};

/* ======================= 도우미 ======================= */

/** 오늘 이 아이디가 쓴 횟수: add 가 false 면 한도만 확인, true 면 하나 올린다. (숫자만 저장) */
function countAiUse_(userId, limit, add) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw userError_('지금 요청이 많아요. 잠시 뒤 다시 해 주세요.', 'AI_BUSY');
  try {
    var p = PropertiesService.getScriptProperties();
    var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
    var usage = {};
    try { usage = JSON.parse(p.getProperty('AI_USAGE') || '{}'); } catch (e) {}
    if (usage.date !== today) usage = { date: today, counts: {} };
    var id = String(userId).toLowerCase();
    var n = Number(usage.counts[id] || 0);
    if (!add) {
      if (n >= limit) throw userError_('오늘 AI를 ' + limit + '번 모두 썼어요. 내일 다시 쓸 수 있어요.', 'QUOTA');
      return n;
    }
    usage.counts[id] = n + 1;
    p.setProperty('AI_USAGE', JSON.stringify(usage));
    return n + 1;
  } finally { lock.releaseLock(); }
}

/** Claude (Anthropic Messages API) */
function callClaude_(key, model, prompt, json) {
  var body = {
    model: model,
    max_tokens: 8000,
    // 짧은 생활기록부 문장이라 깊게 생각할 필요가 없다: 낮은 노력 = 빠르고 싼 응답
    output_config: { effort: json ? 'medium' : 'low' },
    system: '너는 한국 중·고등학교 학교생활기록부 문장을 다루는 도우미다. 요청한 결과만 출력한다.' +
      (json ? ' 출력은 JSON 하나뿐이며 코드 블록이나 설명을 붙이지 않는다.' : ''),
    messages: [{ role: 'user', content: prompt }],
  };
  var headers = { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION };
  // 안전 분류기가 거절하면 서버가 알맞은 다른 모델로 이어서 답하게 한다 (Opus·Sonnet·Fable 만 지원)
  if (/^claude-(opus|sonnet|fable)/.test(model)) {
    body.fallbacks = 'default';
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
  }
  var res;
  try {
    res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', headers: headers,
      muteHttpExceptions: true, payload: JSON.stringify(body),
    });
  } catch (e) {
    var why = String(e && e.message || e);
    console.error('Claude 요청 실패', why);
    if (/permission|권한|authoriz|script\.external_request/i.test(why)) {
      throw userError_('공용 AI 권한이 아직 허용되지 않았어요. 관리자가 주소록 Apps Script에서 testAi 함수를 한 번 실행해 권한을 허용해야 해요.', 'AI_ADMIN');
    }
    if (/timeout|timed out|시간/i.test(why)) throw userError_('AI가 너무 오래 답하지 않아요. 잠시 뒤 다시 해 주세요.', 'AI_SLOW');
    throw userError_('AI에 연결하지 못했어요: ' + why.slice(0, 120), 'AI_ERROR');
  }
  var code = res.getResponseCode();
  var data = {};
  try { data = JSON.parse(res.getContentText()); } catch (e) {}
  var msg = (data.error && data.error.message) || '';
  if (code === 401 || code === 403) { console.error('Claude 키 오류', code, msg); throw userError_('공용 AI 설정에 문제가 있어요. 관리자에게 알려 주세요. (키)', 'AI_ADMIN'); }
  if (code === 400 && /credit|balance|billing/i.test(msg)) throw userError_('공용 AI 크레딧이 다 떨어졌어요. 관리자에게 알려 주세요.', 'AI_ADMIN');
  if (code === 404) throw userError_('공용 AI 모델 이름(' + model + ')이 맞지 않아요. 관리자에게 알려 주세요.', 'AI_ADMIN');
  if (code === 429) throw userError_('AI 요청이 몰렸어요. 잠시 뒤 다시 해 주세요.', 'AI_BUSY');
  if (code === 500 || code === 503 || code === 529) throw userError_('AI 서버가 지금 붐벼요. 잠시 뒤 다시 해 주세요.', 'AI_BUSY');
  if (code >= 300) throw userError_('AI 응답 오류 (' + code + ') ' + msg, 'AI_ERROR');
  if (data.stop_reason === 'refusal') throw userError_('AI가 이 문장은 처리할 수 없다고 했어요. 표현을 바꿔 다시 해 주세요.', 'AI_EMPTY');
  var text = (data.content || []).filter(function (c) { return c.type === 'text'; })
    .map(function (c) { return c.text; }).join('').trim().replace(/^```[a-z]*\n?|```$/g, '').trim();
  if (!text) throw userError_('AI가 답을 주지 않았어요. 문장을 조금 바꿔 다시 해 주세요.', 'AI_EMPTY');
  return { text: text, model: data.model || model, provider: 'shared' };
}

function limitSignups_() {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get('signups') || 0);
  if (n >= MAX_SIGNUPS) throw userError_('지금 가입 요청이 많아요. 잠시 뒤에 다시 해 주세요.', 'LOCKED');
  cache.put('signups', String(n + 1), LOCK_SECONDS);
}

function hashPassword_(salt, password) {
  var h = salt + ':' + password;
  for (var i = 0; i < HASH_ROUNDS; i++) {
    h = toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + h, Utilities.Charset.UTF_8));
  }
  return h;
}

function makeToken_(userId, exp) {
  var payload = Utilities.base64EncodeWebSafe(userId + '|' + exp, Utilities.Charset.UTF_8);
  return payload + '.' + sign_(payload);
}

function verifyToken_(token) {
  var parts = String(token || '').split('.');
  if (parts.length !== 2 || sign_(parts[0]) !== parts[1]) throw userError_('다시 로그인해 주세요.', 'TOKEN');
  var decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8').split('|');
  if (Number(decoded[1]) < Date.now()) throw userError_('로그인 시간이 지났어요. 다시 로그인해 주세요.', 'TOKEN');
  return decoded[0];
}

function sign_(payload) {
  var secret = PropertiesService.getScriptProperties().getProperty('TOKEN_SECRET');
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret));
}

function findUser_(userId) {
  var sh = sheet_(SHEET_USERS);
  var values = sh.getDataRange().getValues();
  var want = String(userId).toLowerCase();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0]).toLowerCase() === want) return { sheet: sh, row: i + 1, data: rowToObj_(USER_HEADERS, values[i]) };
  }
  return null;
}

function sheet_(name) {
  var sh = findSheet_(SpreadsheetApp.getActiveSpreadsheet(), name);
  if (!sh) throw userError_('주소록이 아직 준비되지 않았어요. 관리자에게 알려 주세요.', 'NOT_READY');
  return sh;
}

// 시트를 지웠다 다시 만든 직후 getSheetByName 이 「시트가 없습니다」 오류를 낼 때가 있어 목록에서 직접 찾는다
function findSheet_(ss, name) {
  try { var sh = ss.getSheetByName(name); if (sh) { sh.getLastRow(); return sh; } } catch (e) { /* 아래에서 다시 찾음 */ }
  SpreadsheetApp.flush();
  var all = ss.getSheets();
  for (var i = 0; i < all.length; i++) if (all[i].getName() === name) return all[i];
  return null;
}

function ensureSheet_(ss, name, headers) {
  var sh = findSheet_(ss, name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.setFrozenRows(1);
  }
  return sh;
}

function rowToObj_(headers, row) {
  var o = {};
  for (var i = 0; i < headers.length; i++) o[headers[i]] = row[i] instanceof Date ? row[i].toISOString() : String(row[i]);
  return o;
}

function toHex_(bytes) {
  return bytes.map(function (b) { var v = (b < 0 ? b + 256 : b).toString(16); return v.length === 1 ? '0' + v : v; }).join('');
}

function userError_(message, code) {
  var e = new Error(message);
  e.userMessage = message;
  e.code = code || 'ERROR';
  return e;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(message, code) {
  return json_({ ok: false, error: message, code: code || 'ERROR' });
}
