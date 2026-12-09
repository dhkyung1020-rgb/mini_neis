// <dialog> 기반 대화상자. 포커스 가두기·Esc 닫기는 브라우저 기본 동작을 쓴다.
import { h } from './dom.js';

let seq = 0;

/**
 * openDialog({ title, body, actions: [{ label, value, primary, ariaLabel }] })
 * → 누른 버튼의 value (Esc 또는 닫기는 null)
 * actions 의 value 가 함수면 눌렀을 때 실행하고, false 를 돌려주면 닫지 않는다.
 */
export function openDialog({ title, body, actions = [{ label: '닫기', value: null }], wide = false }) {
  return new Promise((resolve) => {
    const titleId = 'dlg-title-' + ++seq;
    const dlg = h('dialog.modal', { 'aria-labelledby': titleId, style: wide ? { width: 'min(860px, calc(100vw - 32px))' } : null });
    // 대화상자는 body 에 붙으므로 지금 탭의 강조색을 옮겨 준다
    const thread = document.getElementById('main')?.style.getPropertyValue('--thread');
    if (thread) dlg.style.setProperty('--thread', thread);
    const finish = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    const buttons = actions.map((a) => h('button.btn' + (a.primary ? '.btn-primary' : ''), {
      type: 'button',
      'aria-label': a.ariaLabel || a.label,
      onclick: async () => {
        if (typeof a.value === 'function') {
          const r = await a.value();
          if (r === false) return;
          finish(r);
        } else finish(a.value);
      },
    }, a.label));
    dlg.append(
      h('h2.card-title', { id: titleId }, h('span.hand', {}, title)),
      h('div.modal-body', {}, body),
      h('div.modal-actions', {}, buttons));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    document.body.append(dlg);
    dlg.showModal();
    const first = dlg.querySelector('input, select, textarea') || buttons.find((b, i) => actions[i].primary) || buttons[0];
    first?.focus();
  });
}

export function confirmBox(title, message, okLabel = '확인', cancelLabel = '취소') {
  return openDialog({
    title,
    body: h('p', {}, message),
    actions: [{ label: cancelLabel, value: false }, { label: okLabel, value: true, primary: true }],
  }).then(Boolean);
}
