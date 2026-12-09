// 문장 은행: 수업활동 이름(내용)만 쓰면 AI가 A·B·C 수준별 변형 문장을 만들어 준다
import { h } from '../../ui/dom.js';
import { newId } from '../../core/ids.js';
import { LEVELS } from '../../core/schema.js';
import { countBytes } from '../../core/bytes.js';
import { getSetting } from '../../core/settings.js';
import { openDialog } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { callAi } from '../ai.js';
import { parseJsonReply } from '../../core/prompts.js';

export async function openBankAi({ store, act, unitName, subjectName, onDone }) {
  if (!act.name.trim()) { toast('수업활동 내용을 먼저 써 주세요.', 'warn'); return; }
  const rule = getSetting(store, 'byteRule');
  const count = h('select.select.small', { 'aria-label': '수준마다 문장 수' }, [1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: n === 3 }, `${n}개`)));
  const extra = h('input.input', { placeholder: '(선택) 더 바라는 점. 예: 협업 과정을 강조, 진로와 연결', 'aria-label': '추가 요청' });
  const results = h('div.bankai-results');
  let picked = []; // [{ level, text, on }]

  const draw = () => {
    results.replaceChildren(...(picked.length ? LEVELS.map((lv) => h('div.level-col', {},
      h('div.level-col-head', {}, h('span.lv', { dataset: { lv } }, lv), h('span.small.muted', {}, `${picked.filter((p) => p.level === lv).length}개`)),
      picked.filter((p) => p.level === lv).map((p) => {
        const ta = h('textarea.textarea.small', { rows: 3, 'aria-label': `${lv}수준 문장` });
        ta.value = p.text;
        const b = h('span.small.muted.num', {}, `${countBytes(p.text, rule)}B`);
        ta.addEventListener('input', () => { p.text = ta.value; b.textContent = `${countBytes(ta.value, rule)}B`; });
        return h('label.bankai-item', {},
          h('input', { type: 'checkbox', checked: p.on, 'aria-label': `${lv}수준 문장 넣기`, onchange: (e) => { p.on = e.target.checked; } }),
          h('div.stack', {}, ta, b));
      }))) : [h('p.small.muted', {}, '「만들기」를 누르면 여기에 A·B·C 문장이 나와요.')]));
  };
  draw();

  const genBtn = h('button.btn.btn-primary.btn-ai-gen', {
    type: 'button',
    onclick: async () => {
      genBtn.disabled = true; genBtn.textContent = 'AI가 쓰는 중…';
      try {
        const out = await callAi(store, 'bank', {
          json: true, activity: act.name.trim(), unit: unitName, subject: subjectName,
          count: Number(count.value), extra: extra.value.trim(),
        });
        if (out == null) return;
        const data = parseJsonReply(out);
        picked = LEVELS.flatMap((lv) => (Array.isArray(data[lv]) ? data[lv] : []).map((t) => ({ level: lv, text: String(t).trim(), on: true })).filter((p) => p.text));
        if (!picked.length) toast('AI가 문장을 주지 않았어요. 다시 해 주세요.', 'warn');
        draw();
      } catch (e) { toast(e.message, 'error'); }
      finally { genBtn.disabled = false; genBtn.textContent = picked.length ? '다시 만들기' : '만들기'; }
    },
  }, '만들기');

  const ok = await openDialog({
    title: `AI로 A·B·C 문장 만들기 · ${act.name.slice(0, 30)}`,
    wide: true,
    body: h('div.stack', {},
      h('p.small.muted', {}, '수업활동 내용을 바탕으로 수준별 변형 문장을 만들어요. AI에는 과목·단원·활동 이름만 보내요. 고쳐서 넣을 수 있어요.'),
      h('div.row', {}, h('span.field-label', {}, '수준마다'), count, extra, genBtn),
      h('div.level-cols', {}, results)),
    actions: [
      { label: '취소', value: false },
      {
        label: '고른 문장 은행에 넣기', primary: true,
        value: () => {
          const chosen = picked.filter((p) => p.on && p.text.trim());
          if (!chosen.length) { toast('넣을 문장을 골라 주세요.', 'warn'); return false; }
          for (const lv of LEVELS) {
            let order = store.where('bank_sentences', (s) => s.activityId === act.id && s.level === lv).length;
            chosen.filter((p) => p.level === lv).forEach((p) => store.put('bank_sentences', { id: newId('s'), year: store.year, activityId: act.id, level: lv, text: p.text.trim(), order: order++ }));
          }
          toast(`${chosen.length}개 문장을 넣었어요.`, 'ok');
          return true;
        },
      },
    ],
  });
  if (ok) onDone?.();
}
