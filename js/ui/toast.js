import { h } from './dom.js';

/** 화면 오른쪽 아래 짧은 알림. kind: info | ok | warn | error */
export function toast(message, kind = 'info', ms = 3500) {
  const box = document.getElementById('toasts');
  const el = h('div.toast', { dataset: { kind }, role: kind === 'error' ? 'alert' : 'status' }, message);
  box.append(el);
  setTimeout(() => el.remove(), ms);
}
