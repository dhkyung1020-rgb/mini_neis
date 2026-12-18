// AI(Claude·Gemini) 도우미: 개인 스크립트를 거쳐서만 부른다. 키는 브라우저에 없다.
// 보내는 것은 문장 내용뿐 (학년·반·번호·학교 정보 없음).
import { h } from '../ui/dom.js';
import { openDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { getSetting, setSetting } from '../core/settings.js';
import { diffWords, applyChoices } from '../core/diff.js';
import { buildPrompt } from '../core/prompts.js';
import { sharedAi } from '../core/auth.js';

const isBusy = (e) => e.code === 'AI_BUSY' || (e.code === 'AI_ERROR' && /\((500|502|503|504|529)\)/.test(e.message || ''));
const LEGACY_TASKS = ['polish', 'spell', 'draft', 'variant'];
let sharedOff = false;          // 주소록에 공용 AI가 없다고 확인됨 (이번 접속 동안)
const fast = new WeakMap();    // 저장소 → 개인 스크립트가 빠른 AI 설정(생각 줄이기)을 쓰는지
const support = new WeakMap(); // 저장소 → 개인 스크립트가 사이트 지시문(custom)을 받는지

/** 처음 한 번 개인정보 안내 */
export async function ensureAiNotice(store) {
  if (getSetting(store, 'aiNoticeSeen')) return true;
  const ok = await openDialog({
    title: 'AI를 쓰기 전에 알아 두세요',
    body: h('div.stack.small', {},
      h('p', {}, 'AI 기능은 내 개인 스크립트가 Claude(Anthropic) 또는 Gemini(Google)에 문장을 보내 처리해요.'),
      h('ul', {},
        h('li', {}, '보내는 것은 문장 내용뿐이에요. 학년·반·번호·학교 정보는 보내지 않아요.'),
        h('li', {}, h('strong', {}, 'Gemini 무료 사용량'), '으로 쓰면 Google이 보낸 내용을 서비스 개선에 쓸 수 있어요.'),
        h('li', {}, h('strong', {}, 'Claude API'), '(관리자가 제공하는 공용 AI 포함)는 보낸 내용을 모델 학습에 쓰지 않아요.'),
        h('li', {}, '문장에 학생 이름이나 알아볼 수 있는 정보를 넣지 마세요.'),
        h('li', {}, 'AI 결과는 꼭 읽어 보고 바뀐 부분을 하나씩 골라 받아들이세요.'))),
    actions: [{ label: '취소', value: false }, { label: '알겠어요', value: true, primary: true }],
  });
  if (ok) setSetting(store, 'aiNoticeSeen', true);
  return Boolean(ok);
}

/** AI 회사 서버가 붐빌 때(500·503·529)는 잠깐 기다렸다가 두 번까지 다시 시도.
 *  shared 면: 공용 AI가 없는 경우(키 없음·예전 주소록·체험)에 null 을 돌려 개인 스크립트로 넘어가게 한다. */
async function retryBusy(send, shared = false) {
  for (let i = 0; ; i++) {
    try { return await send(); }
    catch (e) {
      if (shared && (e.code === 'NO_SHARED_AI' || e.code === 'BAD_ACTION')) { sharedOff = true; return null; }
      if (i >= 2 || !isBusy(e)) throw e;
      toast(`AI 서버가 붐벼서 다시 시도하는 중이에요… (${i + 1}/2)`, 'warn', 3000);
      await new Promise((res) => setTimeout(res, i ? 6000 : 3000));
    }
  }
}

/** AI 호출. 실패하면 알림만 띄우고 null */
export async function callAi(store, task, payload) {
  if (!await ensureAiNotice(store)) return null;
  const model = (getSetting(store, 'aiModel') || '').trim() || undefined;
  const provider = getSetting(store, 'aiProvider') || 'auto';
  try {
    // ① 공용 AI (관리자 Claude 키, 주소록 스크립트) — 「자동」이거나 「공용」을 고른 경우
    if ((provider === 'auto' || provider === 'shared') && !sharedOff) {
      const r = await retryBusy(() => sharedAi({ prompt: buildPrompt(task, payload), json: !!payload.json }), true);
      if (r) return r.text;
      if (provider === 'shared') { toast('공용 AI를 지금 쓸 수 없어요. 설정 → AI 에서 「내 개인 스크립트」로 바꿔 보세요.', 'warn', 8000); return null; }
    }
    // ② 내 개인 스크립트 (Gemini·Claude 키)
    const adapter = store.adapter;
    // 「아직 옛 코드」로 확인된 경우엔 매번 다시 확인 (그사이 새 버전으로 배포했을 수 있음)
    if (adapter.ping && (support.get(adapter) !== true || fast.get(adapter) !== true)) {
      try { const f = (await adapter.ping()).features || []; support.set(adapter, f.includes('custom')); fast.set(adapter, f.includes('fast')); }
      catch { support.set(adapter, false); }
    }
    let send;
    if (support.get(adapter)) {
      send = () => adapter.ai('custom', { prompt: buildPrompt(task, payload), json: !!payload.json, model, provider });
    } else if (LEGACY_TASKS.includes(task) || !adapter.ping) {
      send = () => adapter.ai(task, { ...payload, model, provider });
    } else {
      toast('지금 연결된 개인 스크립트가 예전 코드예요. 설정 → 계정과 연결 → 「연결 상태 확인」으로 어떤 주소에 연결됐는지 확인해 주세요.', 'warn', 10000);
      return null;
    }
    return (await retryBusy(send)).text;
  } catch (e) {
    if (e.code === 'NETWORK' && /늦어요/.test(e.message || '') && fast.get(store.adapter) === false) {
      toast('AI 응답이 너무 늦어요. 개인 스크립트를 최신 코드로 바꾸면 AI가 훨씬 빨라져요. (사용 안내 3단계: 코드 붙여넣기 → 배포 관리 → ✏️ → 새 버전)', 'warn', 12000);
      return null;
    }
    toast(isBusy(e) ? 'AI 서버(Google)가 지금 너무 붐벼요. 1~2분 뒤 다시 해 주세요.' : (e.message || 'AI를 부르지 못했어요.'), e.code === 'QUOTA' || isBusy(e) ? 'warn' : 'error', 7000);
    return null;
  }
}

/** 바뀐 부분마다 받아들이기/되돌리기를 고르는 대화상자 → 최종 글 또는 null */
export async function reviewChanges(title, before, after) {
  const parts = diffWords(before, after);
  const changes = parts.map((p, i) => i).filter((i) => parts[i].type === 'change');
  if (!changes.length) { toast('고칠 곳을 찾지 못했어요.', 'ok'); return null; }
  const accepted = new Set(changes);
  const result = h('div.diff-result');
  const draw = () => {
    result.replaceChildren(...parts.map((p, i) => {
      if (p.type === 'same') return p.text;
      const on = accepted.has(i);
      return h('button.diff-chip', {
        type: 'button', 'aria-pressed': String(on),
        'aria-label': `「${p.from.trim() || '(없음)'}」을 「${p.to.trim() || '(없음)'}」로 ${on ? '바꿈. 눌러서 되돌리기' : '안 바꿈. 눌러서 바꾸기'}`,
        title: on ? '눌러서 원래대로' : '눌러서 바꾸기',
        onclick: () => { on ? accepted.delete(i) : accepted.add(i); draw(); },
      }, on ? [p.from && h('del', {}, p.from), p.to && h('ins', {}, p.to)] : [h('span.diff-kept', {}, p.from || '∅')]);
    }));
  };
  draw();
  return openDialog({
    title, wide: true,
    body: h('div.stack', {},
      h('p.small.muted', {}, `바뀐 곳 ${changes.length}군데. 표시를 누르면 하나씩 받아들이거나 되돌릴 수 있어요.`),
      h('div.row', {},
        h('button.btn.btn-xs', { type: 'button', onclick: () => { changes.forEach((i) => accepted.add(i)); draw(); } }, '모두 바꾸기'),
        h('button.btn.btn-xs', { type: 'button', onclick: () => { accepted.clear(); draw(); } }, '모두 되돌리기')),
      result),
    actions: [{ label: '취소', value: null }, { label: '적용', primary: true, value: () => applyChoices(parts, accepted) }],
  });
}
