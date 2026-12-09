/**
 * 아주 나이스 — 주소록 스크립트 (관리자 1명만 소유)
 *
 * 저장하는 것: ① 사용자 목록(아이디, 비밀번호 해시, 개인 스크립트 주소, 잠긴 연결 키, 가입일)
 *               연결 키는 선생님 브라우저에서 본인 비밀번호로 암호화된 채로 온다. 관리자도 풀 수 없다.
 *             ② 공용 문장 보관함(양식 문장만. 학생 정보 없음)
 * 학생 기록은 절대 저장하지 않는다.
 *
 * 처음 한 번: 편집기에서 setup 함수를 실행 → 웹 앱으로 배포(실행: 나, 액세스: 모든 사용자)
 * 공용 비밀번호 바꾸기: changeSharedPassword 함수 안의 값을 고쳐 실행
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
var MAX_SHARED_FAILS = 30;    // 공용 비밀번호 실패(전체) 10분당 허용 횟수

/* ======================= 관리자가 편집기에서 실행하는 함수 ======================= */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEET_USERS, USER_HEADERS);
  ensureSheet_(ss, SHEET_PUBLIC, PUBLIC_HEADERS);
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SHARED_PASSWORD')) props.setProperty('SHARED_PASSWORD', '0707');
  if (!props.getProperty('TOKEN_SECRET')) props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  Logger.log('준비 완료. 이제 [배포] → [새 배포] → 웹 앱(액세스: 모든 사용자)으로 배포하세요.');
}

function changeSharedPassword() {
  var NEW_PASSWORD = '0707'; // ← 여기를 새 비밀번호로 고친 뒤 실행
  PropertiesService.getScriptProperties().setProperty('SHARED_PASSWORD', String(NEW_PASSWORD));
  Logger.log('공용 비밀번호를 바꿨습니다.');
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
  return json_({ ok: true, data: { app: 'ajunice-addressbook' } });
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
  checkShared: function (b) { requireShared_(b.shared); return true; },

  signup: function (b) {
    requireShared_(b.shared);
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
    requireShared_(b.shared);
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
};

/* ======================= 도우미 ======================= */

function requireShared_(shared) {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('sharedFails') || 0);
  if (fails >= MAX_SHARED_FAILS) throw userError_('잠시 뒤에 다시 해 주세요.', 'LOCKED');
  var expected = PropertiesService.getScriptProperties().getProperty('SHARED_PASSWORD');
  if (!expected) throw userError_('주소록이 아직 준비되지 않았어요. 관리자에게 알려 주세요.', 'NOT_READY');
  if (String(shared || '') !== expected) {
    cache.put('sharedFails', String(fails + 1), LOCK_SECONDS);
    throw userError_('공용 비밀번호가 맞지 않아요.', 'SHARED');
  }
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
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw userError_('주소록이 아직 준비되지 않았어요. 관리자에게 알려 주세요.', 'NOT_READY');
  return sh;
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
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
