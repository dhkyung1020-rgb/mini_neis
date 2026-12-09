// 과목 관리: 추가, 이름 바꾸기, 색, 순서, 삭제
import { h } from '../ui/dom.js';
import { getSubjects, saveSubjects, addSubject, findSubject, SUBJECT_COLOR_COUNT } from '../core/subjects.js';
import { confirmBox } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

/** 과목 이름표 */
export function subjectBadge(store, id) {
  const s = findSubject(store, id);
  return h('span.subject', { dataset: { color: s.color } }, s.name);
}

/** 과목 관리 상자. onChange 는 과목이 바뀐 뒤 불린다. */
export function subjectManager(store, { onChange } = {}) {
  const box = h('div.subject-manager.stack');

  function draw() {
    const list = getSubjects(store);
    const commit = (next) => { saveSubjects(store, next); draw(); onChange?.(); };

    const rows = list.map((s, i) => {
      const name = h('input.input', {
        value: s.name, 'aria-label': `과목 이름 ${i + 1}`,
        onchange: (e) => {
          const v = e.target.value.trim();
          if (!v) { e.target.value = s.name; return; }
          commit(list.map((x) => (x.id === s.id ? { ...x, name: v } : x)));
        },
      });
      const colors = h('div.color-picks', { role: 'radiogroup', 'aria-label': `${s.name} 색` },
        Array.from({ length: SUBJECT_COLOR_COUNT }, (_, c) => h('button.color-dot', {
          type: 'button', role: 'radio', dataset: { color: c },
          'aria-checked': String(s.color === c), 'aria-label': `색 ${c + 1}`,
          onclick: () => commit(list.map((x) => (x.id === s.id ? { ...x, color: c } : x))),
        })));
      const move = (d) => {
        const j = i + d;
        if (j < 0 || j >= list.length) return;
        const next = [...list];
        [next[i], next[j]] = [next[j], next[i]];
        commit(next);
      };
      return h('div.subject-row', {},
        h('span.subject-swatch', { dataset: { color: s.color }, 'aria-hidden': 'true' }),
        name, colors,
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': `${s.name} 위로`, onclick: () => move(-1) }, '↑'),
        h('button.btn.btn-ghost.btn-xs', { type: 'button', 'aria-label': `${s.name} 아래로`, onclick: () => move(1) }, '↓'),
        h('button.btn.btn-ghost.btn-xs', {
          type: 'button', 'aria-label': `${s.name} 삭제`,
          onclick: async () => {
            const used = ['bank_units', 'assignments', 'setuk_records'].some((t) => store.all(t).some((r) => r.subject === s.id));
            const msg = used
              ? `「${s.name}」에 이 학년도의 문장 은행·담당 반·기록이 있어요. 과목을 지우면 화면에서 보이지 않게 돼요(데이터는 남아 있어요). 지울까요?`
              : `「${s.name}」 과목을 지울까요?`;
            if (!await confirmBox('과목 삭제', msg, '삭제')) return;
            commit(list.filter((x) => x.id !== s.id));
          },
        }, '🗑'));
    });

    const input = h('input.input', { placeholder: '예: 국어, 수학2, 기술·가정1, 진로', 'aria-label': '새 과목 이름' });
    const add = (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) { input.focus(); return; }
      if (list.some((s) => s.name === v)) { toast('이미 있는 과목이에요.', 'warn'); return; }
      addSubject(store, v);
      draw();
      onChange?.();
      box.querySelector('input[aria-label="새 과목 이름"]')?.focus();
    };

    box.replaceChildren(
      rows.length ? h('div.stack', {}, rows) : h('p.muted.small', {}, '아직 과목이 없어요. 가르치는 과목을 넣어 주세요. 한 과목을 학기·학년별로 나눠 써도 돼요(예: 국어1, 국어2).'),
      h('form.row', { onsubmit: add }, input, h('button.btn.btn-primary', { type: 'submit', 'aria-label': '과목 추가' }, '+ 과목 추가')));
  }

  draw();
  return box;
}
