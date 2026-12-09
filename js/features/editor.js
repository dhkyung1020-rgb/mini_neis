// 글쓰기 칸: 실시간 자동 검사(밑줄 + 마우스를 올리면 고침 제안) + 바이트 게이지 + AI + 보관함
//
//   const ed = textEditor({ store, value, limit, label, onInput, category })
//   ed.el, ed.ta, ed.setValue(text), ed.refresh()
import { h, debounce } from '../ui/dom.js';
import { createSpool } from '../ui/gauge.js';
import { lint, applyFix } from '../core/lint.js';
import { getSetting } from '../core/settings.js';
import { toast } from '../ui/toast.js';
import { callAi, reviewChanges } from './ai.js';
import { saveToLibrary } from './library.js';

export const KIND_OF = { 세특: 'setuk', 동아리: 'club', 행발: 'homeroom' };
const POLISH_LABEL = { 세특: '✨ AI 세특 다듬기', 동아리: '✨ AI 동아리 다듬기', 행발: '✨ AI 행발 다듬기' };
const KIND_LABEL = { typo: '맞춤법', banned: '기재 주의', style: '문체', space: '띄어쓰기', repeat: '반복' };

export function lintOptions(store) {
  return {
    typos: getSetting(store, 'lintTypos'),
    banned: getSetting(store, 'lintBanned'),
    style: getSetting(store, 'lintStyle') !== false,
  };
}

export function textEditor({
  store, value = '', limit, label = '내용', rows = 7, disabled = false, placeholder = '',
  onInput = () => {}, category = '기타', extraTools = [], showLibrary = true,
}) {
  const rule = getSetting(store, 'byteRule');
  const spool = createSpool({ limit, rule, label: `${label} 바이트` });
  const backdrop = h('div.lint-backdrop', { 'aria-hidden': 'true' });
  const ta = h('textarea.textarea.lint-ta', { rows, 'aria-label': label, disabled, placeholder, spellcheck: false });
  ta.value = value;
  const tip = h('div.lint-tip', { role: 'tooltip', hidden: true });
  const wrap = h('div.lint-wrap', {}, backdrop, ta, tip);
  const issuesBox = h('div.lint-issues', { 'aria-live': 'polite' });
  let issues = [];

  function paint() {
    const t = ta.value;
    issues = disabled ? [] : lint(t, lintOptions(store));
    const nodes = [];
    let at = 0;
    issues.forEach((it, i) => {
      nodes.push(t.slice(at, it.start));
      nodes.push(h('mark.lint-mark', { dataset: { kind: it.kind, i } }, t.slice(it.start, it.end)));
      at = it.end;
    });
    nodes.push(t.slice(at) + '\n');
    backdrop.replaceChildren(...nodes);
    syncBox();
    issuesBox.replaceChildren(...(issues.length ? [
      h('span.small.muted', {}, `검사 ${issues.length}건`),
      ...issues.slice(0, 12).map((it) => h('button.lint-chip', {
        type: 'button', dataset: { kind: it.kind },
        title: it.message,
        'aria-label': it.message + (it.fix != null ? ' (누르면 고침)' : ' (누르면 그 자리로)'),
        onclick: () => (it.fix != null ? fix(it) : select(it)),
      }, `${KIND_LABEL[it.kind]} · ${ta.value.slice(it.start, it.end).trim().slice(0, 12) || '빈칸'}`)),
    ] : []));
  }

  function syncBox() {
    const cs = getComputedStyle(ta);
    backdrop.style.width = ta.clientWidth + 'px';
    backdrop.style.height = ta.clientHeight + 'px';
    backdrop.style.left = cs.borderLeftWidth;
    backdrop.style.top = cs.borderTopWidth;
    backdrop.scrollTop = ta.scrollTop;
  }

  function select(it) { ta.focus(); ta.setSelectionRange(it.start, it.end); }

  function fix(it) {
    setValue(applyFix(ta.value, it), true);
    tip.hidden = true;
    ta.focus();
  }

  function setValue(text, fire = false) {
    ta.value = text;
    spool.update(text);
    paint();
    if (fire) onInput(text);
  }

  const paintLater = debounce(paint, 120);
  ta.addEventListener('input', () => { spool.update(ta.value); paintLater(); onInput(ta.value); });
  ta.addEventListener('scroll', () => { backdrop.scrollTop = ta.scrollTop; });
  new ResizeObserver(syncBox).observe(ta);

  // 마우스를 밑줄 위에 올리면 고침 제안
  let hideTimer = null;
  ta.addEventListener('mousemove', (e) => {
    const marks = backdrop.querySelectorAll('.lint-mark');
    for (const m of marks) {
      for (const r of m.getClientRects()) {
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
          showTip(issues[Number(m.dataset.i)], r);
          return;
        }
      }
    }
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!tip.matches(':hover')) tip.hidden = true; }, 250);
  });
  ta.addEventListener('mouseleave', () => { hideTimer = setTimeout(() => { if (!tip.matches(':hover')) tip.hidden = true; }, 250); });
  tip.addEventListener('mouseleave', () => { tip.hidden = true; });

  function showTip(it, rect) {
    if (!it) return;
    clearTimeout(hideTimer);
    const box = wrap.getBoundingClientRect();
    tip.replaceChildren(
      h('div.small', {}, it.message),
      it.fix != null && h('button.btn.btn-xs.btn-primary', { type: 'button', onclick: () => fix(it) },
        `바꾸기: ${it.fix.trim() || '(지우기)'}`));
    tip.style.left = Math.max(0, Math.min(rect.left - box.left, box.width - 260)) + 'px';
    tip.style.top = (rect.bottom - box.top + 4) + 'px';
    tip.hidden = false;
  }

  /* ---- AI ---- */
  const busy = (btn, on) => { btn.disabled = on; btn.setAttribute('aria-busy', String(on)); };
  async function aiRun(btn, task, title) {
    const text = ta.value.trim();
    if (!text) { toast('먼저 내용을 써 주세요.', 'warn'); return; }
    busy(btn, true);
    try {
      const limitChars = limit ? Math.floor(limit / 3) : undefined;
      const out = await callAi(store, task, { text, limitChars, kind: KIND_OF[category] || 'etc' });
      if (out == null) return;
      const final = await reviewChanges(title, ta.value, out);
      if (final != null) { setValue(final, true); toast('적용했어요.', 'ok', 1500); }
    } finally { busy(btn, false); }
  }
  const spellBtn = h('button.btn.btn-xs', { type: 'button', disabled, title: 'AI가 맞춤법·띄어쓰기만 고쳐요', onclick: (e) => aiRun(e.currentTarget, 'spell', 'AI 맞춤법 정밀검사') }, '✓ 맞춤법 정밀검사');
  const polishLabel = POLISH_LABEL[category] || '✨ AI 다듬기';
  const polishBtn = h('button.btn.btn-sm.btn-ai', {
    type: 'button', disabled,
    title: '자유롭게 쓴 글·메모를 생활기록부 문장으로 고쳐 써요 (사실은 그대로)',
    onclick: (e) => aiRun(e.currentTarget, 'polish', polishLabel.replace('✨ ', '')),
  }, polishLabel);
  const libBtn = h('button.btn.btn-xs', {
    type: 'button', disabled, title: '고른 부분(없으면 전체)을 내 보관함에',
    onclick: () => {
      const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
      saveToLibrary(store, sel || ta.value.trim(), category);
    },
  }, '📚 보관함에 넣기');

  const el = h('div.editor', {},
    wrap,
    h('div.editor-bar', {}, spool.el, h('span.spacer'), ...extraTools, polishBtn),
    h('div.editor-bar', {}, h('span.spacer'), spellBtn, showLibrary && libBtn),
    issuesBox);
  spool.update(value);
  requestAnimationFrame(paint);

  return { el, ta, setValue, refresh: paint, spool };
}
