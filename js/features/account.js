// 설정 → 계정과 연결: 개인 스크립트 주소·연결 키 등록, 비밀번호 바꾸기
import { h } from '../ui/dom.js';
import { saveLink, changePassword } from '../core/auth.js';
import { toast } from '../ui/toast.js';

const SCRIPT_URL_RULE = /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/;

export function accountCard(session) {
  const field = (label, input, hint) => h('label.field', {}, h('span.field-label', {}, label), input, hint && h('span.field-hint', {}, hint));

  /* ---- 개인 스크립트 연결 ---- */
  const url = h('input.input', { type: 'url', value: session.scriptUrl || '', placeholder: 'https://script.google.com/macros/s/…/exec', autocomplete: 'off' });
  const key = h('input.input', { type: 'password', autocomplete: 'off', placeholder: session.linkKey ? '•••••• (바꿀 때만 입력)' : '' });
  const pw = h('input.input', { type: 'password', autocomplete: 'current-password' });
  const linkBtn = h('button.btn.btn-primary', { type: 'submit' }, '연결 저장');
  const status = () => (session.linkKeyMissing
    ? h('p.note.small', { dataset: { kind: 'warn' } }, '연결 키를 풀 수 없어요(비밀번호가 초기화됨). 개인 스크립트의 연결 키를 다시 넣어 주세요.')
    : session.scriptUrl && session.linkKey
      ? h('p.note.small', {}, '개인 스크립트가 등록되어 있어요. 연결 키는 비밀번호로 잠겨서 보관돼요.')
      : h('p.note.small', { dataset: { kind: 'warn' } }, '아직 개인 스크립트가 없어요. 지금은 기록이 이 브라우저에만 저장돼요.'));
  const statusBox = h('div', {}, status());

  const linkForm = h('form.stack', {
    onsubmit: async (e) => {
      e.preventDefault();
      const u = url.value.trim();
      if (u && !SCRIPT_URL_RULE.test(u)) { toast('주소는 https://script.google.com/macros/s/…/exec 모양이에요.', 'warn'); url.focus(); return; }
      const k = key.value.trim() || session.linkKey || '';
      if (u && !k) { toast('연결 키를 넣어 주세요.', 'warn'); key.focus(); return; }
      if (!pw.value) { toast('연결 키를 잠그려면 지금 비밀번호가 필요해요.', 'warn'); pw.focus(); return; }
      linkBtn.disabled = true;
      try {
        await saveLink({ session, scriptUrl: u, linkKey: k, password: pw.value });
        key.value = ''; pw.value = '';
        statusBox.replaceChildren(status());
        toast('개인 스크립트 연결을 저장했어요.', 'ok');
      } catch (err) { toast(err.message, 'error'); } finally { linkBtn.disabled = false; }
    },
  },
  field('개인 스크립트 주소', url),
  field('연결 키', key, '개인 스크립트의 초기 설정 함수를 실행하면 나와요.'),
  field('지금 비밀번호', pw, '연결 키를 내 비밀번호로 잠가서 저장해요. 관리자도 볼 수 없어요.'),
  h('div.row', {}, linkBtn));

  /* ---- 비밀번호 바꾸기 ---- */
  const cur = h('input.input', { type: 'password', autocomplete: 'current-password' });
  const next = h('input.input', { type: 'password', autocomplete: 'new-password' });
  const next2 = h('input.input', { type: 'password', autocomplete: 'new-password' });
  const pwBtn = h('button.btn', { type: 'submit' }, '비밀번호 바꾸기');
  const pwForm = h('form.stack', {
    onsubmit: async (e) => {
      e.preventDefault();
      if (next.value !== next2.value) { toast('새 비밀번호 확인이 같지 않아요.', 'warn'); next2.focus(); return; }
      pwBtn.disabled = true;
      try {
        await changePassword({ session, password: cur.value, newPassword: next.value });
        cur.value = next.value = next2.value = '';
        toast('비밀번호를 바꿨어요. 연결 키도 새 비밀번호로 다시 잠갔어요.', 'ok');
      } catch (err) { toast(err.message, 'error'); } finally { pwBtn.disabled = false; }
    },
  },
  field('지금 비밀번호', cur),
  h('div.grid-2.tight', {}, field('새 비밀번호', next, '6자 이상'), field('새 비밀번호 확인', next2)),
  h('div.row', {}, pwBtn));

  return h('section.card', { 'aria-labelledby': 'st-account', style: { gridColumn: '1 / -1' } },
    h('h3.card-title', { id: 'st-account' }, `계정과 연결 · ${session.userId}${session.mode === 'demo' ? ' (체험 모드)' : ''}`),
    statusBox,
    h('div.grid-2', { style: { marginTop: '12px' } },
      h('div', {}, h('h4.field-label', { style: { marginBottom: '8px' } }, '개인 스크립트 연결'), linkForm),
      h('div', {}, h('h4.field-label', { style: { marginBottom: '8px' } }, '비밀번호 바꾸기'), pwForm)));
}
