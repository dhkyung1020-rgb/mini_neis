/**
 * 아주 나이스 — 개인 스크립트 (선생님마다 자기 구글 드라이브에 하나씩)
 *
 * 학생 기록은 이 스크립트가 붙은 내 스프레드시트에만 저장된다. 관리자도 볼 수 없다.
 * 학생은 학년-반-번호로만 구분하고 이름은 받지 않는다.
 *
 * 처음 한 번:
 *   1) 새 구글 스프레드시트 → [확장 프로그램] → [Apps Script] → 이 코드를 붙여넣고 저장
 *   2) 위쪽 함수 목록에서 setup 을 골라 [실행] → 권한 허용 → 실행 로그에 나온 「연결 키」를 복사
 *   3) [배포] → [새 배포] → 유형: 웹 앱, 실행: 나, 액세스 권한: 모든 사용자 → 배포 → 웹 앱 주소 복사
 *   4) 아주 나이스 [설정 → 계정과 연결]에 웹 앱 주소와 연결 키를 넣기
 *
 * AI(Gemini)를 쓰려면: [프로젝트 설정(톱니)] → [스크립트 속성] → GEMINI_API_KEY 에 내 키를 넣는다.
 * 키는 이 스크립트 안에만 있고 브라우저로 나가지 않는다.
 *
 * 연결 키를 바꾸고 싶으면 newLinkKey 함수를 실행하고, 아주 나이스 설정에서 새 키를 넣는다.
 */

var SCHEMA_VERSION = 1;
var TABLES = [
  'settings', 'my_library',
  'bank_units', 'bank_activities', 'bank_sentences',
  'assignments', 'setuk_records',
  'clubs', 'club_activities', 'club_templates', 'club_records',
  'homeroom', 'homeroom_records',
];
var GLOBAL_TABLES = ['settings', 'my_library'];
var HEADERS = ['id', 'year', 'updatedAt', 'json'];
var DEFAULT_MODEL = 'gemini-flash-latest'; // 항상 최신 Flash 를 가리키는 이름
var MAX_FAILS = 10;

/* ======================= 편집기에서 실행하는 함수 ======================= */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('스프레드시트에서 [확장 프로그램 → Apps Script]로 연 스크립트여야 해요.');
  TABLES.forEach(function (t) { sheetOf_(t); });
  var first = ss.getSheetByName('시트1') || ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('LINK_KEY')) props.setProperty('LINK_KEY', makeKey_());
  if (!props.getProperty('SCHEMA_VERSION')) props.setProperty('SCHEMA_VERSION', String(SCHEMA_VERSION));
  Logger.log('준비 완료!');
  Logger.log('연결 키: ' + props.getProperty('LINK_KEY'));
  Logger.log('이제 [배포] → [새 배포] → 웹 앱(실행: 나, 액세스: 모든 사용자)으로 배포하세요.');
}

function showLinkKey() {
  Logger.log('연결 키: ' + PropertiesService.getScriptProperties().getProperty('LINK_KEY'));
}

function newLinkKey() {
  var key = makeKey_();
  PropertiesService.getScriptProperties().setProperty('LINK_KEY', key);
  Logger.log('새 연결 키: ' + key + '  (아주 나이스 설정에서 새 키로 바꿔 넣으세요)');
}

/* ======================= 웹 앱 ======================= */

function doGet() {
  return json_({ ok: true, data: { app: 'ajunice-personal', schemaVersion: SCHEMA_VERSION } });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    checkKey_(body.key);
    var handler = ACTIONS[body.action];
    if (!handler) return fail_('알 수 없는 요청이에요.', 'BAD_ACTION');
    return json_({ ok: true, data: handler(body) });
  } catch (err) {
    if (err && err.userMessage) return fail_(err.userMessage, err.code);
    console.error(err);
    return fail_('개인 스크립트에서 문제가 생겼어요: ' + (err && err.message || err), 'SERVER');
  }
}

var ACTIONS = {
  ping: function () {
    return { app: 'ajunice-personal', schemaVersion: storedVersion_(), aiReady: !!PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY'), features: ['custom'] };
  },

  loadYear: function (b) {
    var year = Number(b.year);
    var out = { _schemaVersion: storedVersion_() };
    TABLES.forEach(function (t) {
      var all = readRows_(t);
      out[t] = GLOBAL_TABLES.indexOf(t) >= 0 ? all : all.filter(function (r) { return Number(r.year) === year; });
    });
    return out;
  },

  upsert: function (b) {
    var table = checkTable_(b.table);
    var rows = b.rows || [];
    return withLock_(function () {
      var sh = sheetOf_(table);
      var values = sh.getDataRange().getValues();
      var index = {};
      for (var i = 1; i < values.length; i++) index[values[i][0]] = i;
      rows.forEach(function (r) {
        if (!r || !r.id) return;
        var line = [String(r.id), r.year == null ? '' : r.year, r.updatedAt || new Date().toISOString(), JSON.stringify(r)];
        if (index[r.id] != null) values[index[r.id]] = line;
        else { index[r.id] = values.length; values.push(line); }
      });
      writeAll_(sh, values);
      return { ok: true, count: rows.length };
    });
  },

  remove: function (b) {
    var table = checkTable_(b.table);
    var drop = {};
    (b.ids || []).forEach(function (id) { drop[id] = true; });
    return withLock_(function () {
      var sh = sheetOf_(table);
      var values = sh.getDataRange().getValues();
      var keep = values.filter(function (v, i) { return i === 0 || !drop[v[0]]; });
      writeAll_(sh, keep);
      return { ok: true };
    });
  },

  exportAll: function () {
    var data = {};
    TABLES.forEach(function (t) { data[t] = readRows_(t); });
    return { app: 'ajunice', schemaVersion: storedVersion_(), exportedAt: new Date().toISOString(), data: data };
  },

  importAll: function (b) {
    var data = (b.backup && b.backup.data) || {};
    var merge = !!b.merge;
    return withLock_(function () {
      TABLES.forEach(function (t) {
        var sh = sheetOf_(t);
        var values = merge ? sh.getDataRange().getValues() : [HEADERS];
        var index = {};
        for (var i = 1; i < values.length; i++) index[values[i][0]] = i;
        (data[t] || []).forEach(function (r) {
          if (!r || !r.id) return;
          var line = [String(r.id), r.year == null ? '' : r.year, r.updatedAt || '', JSON.stringify(r)];
          if (index[r.id] != null) values[index[r.id]] = line;
          else { index[r.id] = values.length; values.push(line); }
        });
        writeAll_(sh, values);
      });
      return { ok: true };
    });
  },

  setMeta: function (b) {
    if (b.schemaVersion) PropertiesService.getScriptProperties().setProperty('SCHEMA_VERSION', String(Number(b.schemaVersion)));
    return { ok: true };
  },

  /* ---------- AI (Gemini) ----------
   * 브라우저는 문장 내용만 보낸다. 학년·반·번호·학교 정보는 오지 않는다.
   * task: polish(다듬기) | spell(맞춤법) | draft(행발 초안)
   */
  ai: function (b) {
    var key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
    if (!key) throw userError_('개인 스크립트에 Gemini API 키가 없어요. 스크립트 속성 GEMINI_API_KEY 에 키를 넣어 주세요.', 'NO_KEY');
    var model = String(b.model || PropertiesService.getScriptProperties().getProperty('GEMINI_MODEL') || DEFAULT_MODEL).replace(/[^A-Za-z0-9._-]/g, '');
    // custom: 지시문은 아주 나이스 사이트가 만든다 (사이트만 고치면 모두에게 바로 적용).
    // 사이트가 보내는 것은 문장 내용과 활동 이름뿐, 학생 정보는 없다.
    var prompt = b.task === 'custom' && b.prompt ? String(b.prompt).slice(0, 12000) : buildPrompt_(b);
    var send = function (m) {
      return UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent', {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-goog-api-key': key },
        muteHttpExceptions: true,
        payload: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: b.json
            ? { temperature: Number(b.temperature) || 0.6, responseMimeType: 'application/json' }
            : { temperature: b.temperature != null ? Number(b.temperature) : (b.task === 'spell' ? 0 : 0.4) },
        }),
      });
    };
    var res = send(model);
    // 모델이 없어졌으면(구글이 이름을 바꿈) 내 키로 쓸 수 있는 최신 Flash 모델을 찾아 다시 시도하고 기억해 둔다
    if (res.getResponseCode() === 404) {
      var found = pickModel_(key);
      if (found && found !== model) {
        model = found;
        PropertiesService.getScriptProperties().setProperty('GEMINI_MODEL', found);
        res = send(model);
      }
    }
    var code = res.getResponseCode();
    if (code === 429) throw userError_('AI 사용량 한도에 걸렸어요. 잠시 뒤(또는 내일) 다시 해 주세요.', 'QUOTA');
    if (code === 404) throw userError_('AI 모델 이름(' + model + ')을 찾지 못했어요. 설정 → AI 의 모델 이름을 비우거나 gemini-flash-latest 로 바꿔 주세요.', 'BAD_MODEL');
    if (code === 400 || code === 403) throw userError_('AI 키가 맞지 않거나 쓸 수 없어요. (응답 ' + code + ')', 'BAD_KEY');
    if (code >= 300) throw userError_('AI 응답 오류 (' + code + '). 잠시 뒤 다시 해 주세요.', 'AI_ERROR');
    var data = JSON.parse(res.getContentText());
    var parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
    var text = parts.map(function (p) { return p.text || ''; }).join('').trim();
    if (!text) throw userError_('AI가 답을 주지 않았어요. 문장을 조금 바꿔 다시 해 주세요.', 'AI_EMPTY');
    return { text: text.replace(/^```[a-z]*\n?|```$/g, '').trim(), model: model };
  },
};

/** 내 키로 쓸 수 있는 generateContent 모델 중 최신 Flash 를 고른다 */
function pickModel_(key) {
  try {
    var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    var names = (JSON.parse(res.getContentText()).models || [])
      .filter(function (m) { return (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0; })
      .map(function (m) { return String(m.name).replace('models/', ''); })
      .filter(function (n) { return /flash/.test(n) && !/(image|tts|audio|live|vision|embed|exp|preview|thinking)/.test(n); });
    if (names.indexOf('gemini-flash-latest') >= 0) return 'gemini-flash-latest';
    var ver = function (n) { var m = n.match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : 0; };
    names.sort(function (x, y) { return ver(y) - ver(x) || (/lite/.test(x) ? 1 : 0) - (/lite/.test(y) ? 1 : 0); });
    return names[0] || null;
  } catch (e) { return null; }
}

function buildPrompt_(b) {
  var text = String(b.text || '').slice(0, 6000);
  var common = '\n\n규칙: 학생 이름, 학교명, 기관명, 대학명, 사교육 관련 내용은 넣지 마라. 결과 문장만 출력하고 설명·따옴표·머리말은 쓰지 마라.';
  if (b.task === 'spell') {
    return '다음은 학교생활기록부 문장이다. 맞춤법, 띄어쓰기, 문장 부호, 명백한 문법 오류만 고쳐라. ' +
      '단어 선택·문체·어순·내용은 절대 바꾸지 마라. 고칠 것이 없으면 원문을 그대로 출력하라.' + common + '\n\n원문:\n' + text;
  }
  if (b.task === 'variant') {
    return '다음은 학교생활기록부 문장이다. 뜻과 사실은 똑같이 두고 낱말과 어순을 바꿔 다른 학생에게 쓸 수 있는 변형 문장 하나를 만들어라. ' +
      '원문과 글자가 완전히 같으면 안 된다. 문장 끝은 「~함」「~임」 같은 생활기록부 문체로 하고, 원문에 없는 사실은 넣지 마라.' + common + '\n\n원문:\n' + text;
  }
  if (b.task === 'draft') {
    var kw = (b.keywords || []).map(String).join(', ');
    return '중·고등학교 담임교사가 학교생활기록부 「행동특성 및 종합의견」을 쓰려고 한다. 아래 키워드와 관찰 메모를 바탕으로 ' +
      '구체적 행동 근거가 드러나게 초안을 써라. 문장 끝은 「~함」「~임」「~보임」 같은 생활기록부 문체로 하고, 한 문단으로 쓴다. ' +
      '관찰 메모에 없는 사실을 지어내지 마라. 분량은 한글 ' + (Number(b.chars) || 350) + '자 안팎.' + common +
      '\n\n키워드: ' + kw + '\n관찰 메모:\n' + String(b.memo || '').slice(0, 4000);
  }
  var limit = b.limitChars ? ' 분량은 한글 ' + Number(b.limitChars) + '자를 넘기지 마라.' : '';
  var rules = ' 원문의 사실(한 일, 결과, 관찰한 행동)만 쓰고 새로운 사실·수치·활동을 지어내지 마라. ' +
    '메모처럼 짧게 적은 부분은 완전한 문장으로 풀어 쓰되 원문에 없는 내용은 넣지 마라. ' +
    '문장 끝은 「~함」「~임」「~보임」「~드러남」 같은 명사형 종결로 하고 한 문단으로 쓴다. 학생 이름 대신 주어를 생략한다.';
  if (b.kind === 'setuk') {
    return '중·고등학교 교사가 학교생활기록부 「교과학습발달상황 세부능력 및 특기사항(과세특)」을 쓰고 있다. ' +
      '아래 글을 과세특 문장으로 고쳐 써라. 수업 활동 → 학생이 한 구체적 행동·탐구 과정 → 드러난 역량·성장 순서가 자연스럽게 이어지게 하고, ' +
      '교과 역량(탐구력, 문제해결력, 의사소통, 협업 등)이 근거와 함께 드러나게 하라. 「성실함」「열심히 함」 같은 막연한 표현은 원문의 근거를 살려 구체적으로 바꿔라.' +
      rules + limit + common + '\n\n원문:\n' + text;
  }
  if (b.kind === 'club') {
    return '중·고등학교 교사가 학교생활기록부 「창의적 체험활동 동아리활동 특기사항」을 쓰고 있다. 아래 글을 동아리 특기사항 문장으로 고쳐 써라. ' +
      '활동 내용과 학생의 역할·기여, 드러난 관심과 성장이 보이게 하라.' + rules + limit + common + '\n\n원문:\n' + text;
  }
  if (b.kind === 'homeroom') {
    return '중·고등학교 담임교사가 학교생활기록부 「행동특성 및 종합의견」을 쓰고 있다. 아래 글을 행동특성 및 종합의견 문장으로 고쳐 써라. ' +
      '구체적 행동 근거와 함께 인성·태도·성장이 드러나게 하라.' + rules + limit + common + '\n\n원문:\n' + text;
  }
  return '다음은 학교생활기록부 문장이다. 사실과 의미는 그대로 두고, 어색한 표현과 중복을 줄여 자연스럽게 다듬어라.' +
    rules + limit + common + '\n\n원문:\n' + text;
}

/* ======================= 도우미 ======================= */

function checkKey_(key) {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('fails') || 0);
  if (fails >= MAX_FAILS) throw userError_('연결 키가 여러 번 틀려 10분 동안 막았어요.', 'LOCKED');
  var real = PropertiesService.getScriptProperties().getProperty('LINK_KEY');
  if (!real) throw userError_('개인 스크립트의 setup 함수를 먼저 실행해 주세요.', 'NOT_READY');
  if (!safeEqual_(String(key || ''), real)) {
    cache.put('fails', String(fails + 1), 600);
    throw userError_('연결 키가 맞지 않아요. 설정 → 계정과 연결에서 연결 키를 확인해 주세요.', 'AUTH');
  }
}

function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function checkTable_(t) {
  if (TABLES.indexOf(t) < 0) throw userError_('알 수 없는 표예요: ' + t, 'BAD_TABLE');
  return t;
}

function sheetOf_(t) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = null;
  try { sh = ss.getSheetByName(t); if (sh) sh.getLastRow(); } catch (e) { sh = null; }
  if (!sh) {
    SpreadsheetApp.flush();
    ss.getSheets().forEach(function (x) { if (x.getName() === t) sh = x; });
  }
  if (!sh) {
    sh = ss.insertSheet(t);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sh.setFrozenRows(1);
    sh.getRange('A:D').setNumberFormat('@'); // 아이디·날짜가 숫자로 바뀌지 않게
  }
  return sh;
}

function readRows_(t) {
  var values = sheetOf_(t).getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    if (!values[i][3]) continue;
    try { out.push(JSON.parse(values[i][3])); } catch (e) { /* 손상된 줄은 건너뜀 */ }
  }
  return out;
}

function writeAll_(sh, values) {
  if (!values.length) values = [HEADERS];
  values[0] = HEADERS;
  var oldRows = sh.getLastRow();
  sh.getRange(1, 1, values.length, HEADERS.length).setValues(values);
  if (oldRows > values.length) sh.getRange(values.length + 1, 1, oldRows - values.length, HEADERS.length).clearContent();
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw userError_('다른 저장이 진행 중이에요. 잠시 뒤 다시 저장할게요.', 'BUSY');
  try { return fn(); } finally { lock.releaseLock(); }
}

function storedVersion_() {
  return Number(PropertiesService.getScriptProperties().getProperty('SCHEMA_VERSION') || SCHEMA_VERSION);
}

function makeKey_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function userError_(message, code) {
  var e = new Error(message);
  e.userMessage = message;
  e.code = code;
  return e;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(message, code) {
  return json_({ ok: false, error: message, code: code || 'ERROR' });
}
