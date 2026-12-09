// 표지: 소개 + 로그인/회원가입
// 원격 모드 흐름: ① 공용 비밀번호 → ② 로그인 또는 회원가입
import { h } from '../ui/dom.js';
import { logo } from '../ui/logo.js';
import { openDialog } from '../ui/modal.js';
import { renderGuide } from './guide.js';
import { authMode, checkShared, signup, login, takeLogoutNotice, validateCredentials } from '../core/auth.js';

export function renderCover({ onLogin }) {
  const remote = authMode() === 'remote';
  let shared = '';          // 공용 비밀번호: 메모리에만 들고 있음
  let sharedOk = !remote;   // 체험 모드는 확인 단계 없음
  let tab = 'login';

  const msg = h('p.auth-msg', { role: 'alert', 'aria-live': 'assertive' });
  const notice = takeLogoutNotice();
  const card = h('section.auth-card', { 'aria-labelledby': 'auth-title' });

  const setMsg = (text, kind = 'error') => { msg.textContent = text || ''; msg.dataset.kind = kind; };

  async function busy(btn, fn) {
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '확인 중…';
    try { await fn(); } catch (e) { setMsg(e.message); } finally { btn.disabled = false; btn.textContent = label; }
  }

  const field = (label, input, hint) => h('label.field', {}, h('span.field-label', {}, label), input, hint && h('span.field-hint', {}, hint));

  function sharedStep() {
    const input = h('input.input.input-lg', { type: 'password', inputMode: 'numeric', autocomplete: 'off', id: 'shared-pw', 'aria-describedby': 'shared-hint' });
    const btn = h('button.btn.btn-primary.btn-lg', { type: 'submit' }, '다음');
    return h('form.stack', {
      onsubmit: (e) => {
        e.preventDefault();
        setMsg('');
        if (!input.value) { setMsg('공용 비밀번호를 넣어 주세요.'); input.focus(); return; }
        busy(btn, async () => {
          await checkShared(input.value);
          shared = input.value;
          sharedOk = true;
          draw();
        });
      },
    },
    h('p.step-label', {}, h('span.step-dot', {}, '1'), '학교 공용 비밀번호'),
    field('공용 비밀번호', input),
    h('p.field-hint', { id: 'shared-hint' }, '선생님들께 안내받은 비밀번호예요. 한 번 확인하면 아이디로 로그인할 수 있어요.'),
    btn);
  }

  function loginForm() {
    const id = h('input.input.input-lg', { type: 'text', autocomplete: 'username', autocapitalize: 'off', spellcheck: false, id: 'login-id' });
    const pw = h('input.input.input-lg', { type: 'password', autocomplete: 'current-password', id: 'login-pw' });
    const btn = h('button.btn.btn-primary.btn-lg', { type: 'submit' }, '로그인');
    return h('form.stack', {
      onsubmit: (e) => {
        e.preventDefault();
        setMsg('');
        if (!id.value || !pw.value) { setMsg('아이디와 비밀번호를 넣어 주세요.'); (id.value ? pw : id).focus(); return; }
        busy(btn, async () => onLogin(await login({ shared, userId: id.value.trim(), password: pw.value })));
      },
    },
    field('아이디', id),
    field('비밀번호', pw),
    btn);
  }

  function signupForm() {
    const id = h('input.input', { type: 'text', autocomplete: 'username', autocapitalize: 'off', spellcheck: false });
    const pw = h('input.input', { type: 'password', autocomplete: 'new-password' });
    const pw2 = h('input.input', { type: 'password', autocomplete: 'new-password' });
    const url = h('input.input', { type: 'url', placeholder: 'https://script.google.com/macros/s/…/exec', autocomplete: 'off' });
    const key = h('input.input', { type: 'text', autocomplete: 'off', spellcheck: false });
    const btn = h('button.btn.btn-primary.btn-lg', { type: 'submit' }, '가입하고 시작하기');
    return h('form.stack', {
      onsubmit: (e) => {
        e.preventDefault();
        setMsg('');
        const bad = validateCredentials(id.value.trim(), pw.value);
        if (bad) { setMsg(bad); return; }
        if (pw.value !== pw2.value) { setMsg('비밀번호 확인이 같지 않아요.'); pw2.focus(); return; }
        if (url.value && !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(url.value.trim())) {
          setMsg('개인 스크립트 주소는 https://script.google.com/macros/s/…/exec 모양이에요.'); url.focus(); return;
        }
        busy(btn, async () => {
          const userId = id.value.trim();
          await signup({ shared, userId, password: pw.value, scriptUrl: url.value.trim(), linkKey: key.value.trim() });
          onLogin(await login({ shared, userId, password: pw.value }));
        });
      },
    },
    field('아이디', id, '영문·숫자·밑줄(_) 3~20자'),
    h('div.grid-2.tight', {}, field('비밀번호', pw, '6자 이상'), field('비밀번호 확인', pw2)),
    h('details.more', {},
      h('summary', {}, '개인 스크립트 연결 (나중에 해도 돼요)'),
      h('div.stack', { style: { marginTop: '8px' } },
        field('개인 스크립트 주소', url),
        field('연결 키', key, '개인 스크립트의 초기 설정 함수를 실행하면 나와요.'))),
    h('p.field-hint', {}, '학생 이름은 어디에도 받지 않아요. 학생은 학년-반-번호로만 구분해요.'),
    btn);
  }

  function draw() {
    const tabs = h('div.auth-tabs', { role: 'tablist', 'aria-label': '로그인 또는 회원가입' },
      [['login', '로그인'], ['signup', '처음이에요']].map(([v, label]) => h('button', {
        type: 'button', role: 'tab', 'aria-selected': String(tab === v), tabIndex: tab === v ? 0 : -1,
        onclick: () => { tab = v; setMsg(''); draw(); },
        onkeydown: (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { tab = tab === 'login' ? 'signup' : 'login'; draw(); card.querySelector('[role=tab][aria-selected=true]').focus(); } },
      }, label)));

    card.replaceChildren(...[
      h('h2.auth-title', { id: 'auth-title' }, sharedOk ? (tab === 'login' ? '로그인' : '새 계정 만들기') : '시작하기'),
      !remote && h('p.demo-badge', {}, h('strong', {}, '체험 모드'), ' · 계정과 기록이 이 컴퓨터 브라우저에만 저장돼요.'),
      notice && h('p.auth-msg', { dataset: { kind: 'info' } }, notice),
      sharedOk ? [remote && h('p.step-label.done', {}, h('span.step-dot', {}, '✓'), '공용 비밀번호 확인됨'), tabs, tab === 'login' ? loginForm() : signupForm()] : sharedStep(),
      msg,
    ].flat().filter(Boolean));
    card.querySelector('input')?.focus();
  }

  draw();

  return h('div.cover', {},
    h('div.cover-inner', {},
      h('section.cover-hero', { 'aria-label': '소개' },
        logo({ size: 'lg', as: 'h1' }),
        h('p.cover-lead', {}, '작년 생활기록부를 꺼내 살짝 고쳐 쓰는', h('br'), '선생님을 위한 생활기록부 작성 도구'),
        h('ul.cover-points', {},
          h('li', {}, h('strong', {}, '교과 세특 · 동아리 · 행발'), h('span', {}, '어떤 교과든 내 과목을 넣고, 학년도별로 보관해 다음 해에 다시 써요')),
          h('li', {}, h('strong', {}, '문장 은행으로 조합'), h('span', {}, '성취수준만 고르면 학생별 초안이 만들어져요')),
          h('li', {}, h('strong', {}, 'NEIS로 바로 옮기기'), h('span', {}, '바이트 계산, 맞춤법 검사, 한 번에 복사, 엑셀 양식 채우기'))),
        h('button.btn.cover-guide', { type: 'button', onclick: () => openDialog({ title: '사용 안내', body: renderGuide(), wide: true }) }, '처음이신가요? 사용 안내 보기')),
      card),
    h('footer.cover-foot', {}, '학생 이름은 받지 않아요 · 기록은 선생님 본인의 구글 시트에 저장돼요'));
}
