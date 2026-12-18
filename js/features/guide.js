// ❓ 사용 안내: 처음 설정 1~6단계와 쓰는 방법
import { h } from '../ui/dom.js';
import { toast } from '../ui/toast.js';
import { writeClipboard } from '../core/copy.js';

async function copyFile(path, what) {
  try {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error();
    if (await writeClipboard(await res.text())) toast(`${what} 코드를 복사했어요. Apps Script 편집기에 붙여넣으세요.`, 'ok', 5000);
    else throw new Error();
  } catch { toast('복사하지 못했어요. 아래 링크로 파일을 열어 직접 복사해 주세요.', 'error'); }
}

const step = (n, title, ...body) => h('section.card.guide-step', { 'aria-labelledby': `g-${n}` },
  h('h3.card-title', { id: `g-${n}` }, h('span.guide-no', {}, n), title), ...body);
const ol = (...items) => h('ol.guide-list', {}, items.map((x) => h('li', {}, x)));

export function renderGuide() {
  return h('div.guide', {},
    h('div.page-head', {}, h('div', {},
      h('h2.page-title', {}, '사용 안내'),
      h('p.page-sub', {}, '처음 한 번만 설정하면 어느 컴퓨터에서든 아이디·비밀번호로 같은 기록을 볼 수 있어요.'))),

    h('div.note.small', {}, h('p', {},
      '기록은 선생님 각자의 구글 드라이브(개인 스크립트의 스프레드시트)에 저장돼요. 관리자도 볼 수 없어요. ',
      '학생은 학년-반-번호로만 구분하고 이름은 어디에도 넣지 않아요.')),

    step(1, '(관리자 1명만) 주소록 만들기',
      h('p.small.muted', {}, '학교에서 한 사람만 하면 돼요. 이미 되어 있으면 2단계로.'),
      ol('구글 드라이브에서 새 스프레드시트를 만들고 [확장 프로그램 → Apps Script]를 열어요.',
        h('span', {}, '기본 코드를 지우고 주소록 코드를 붙여넣고 저장해요. ',
          h('button.btn.btn-xs', { type: 'button', onclick: () => copyFile('gas/addressbook/Code.gs', '주소록') }, '주소록 코드 복사'), ' ',
          h('a.small', { href: 'gas/addressbook/Code.gs', target: '_blank', rel: 'noopener' }, '파일 보기')),
        '함수 목록에서 setup 을 골라 [실행] → 권한 허용.',
        '[배포 → 새 배포 → 웹 앱], 실행: 나, 액세스: 모든 사용자 → 배포 → 웹 앱 주소 복사.',
        'GitHub 저장소의 js/config.js 에서 ADDRESSBOOK_URL = \'웹 앱 주소\' 로 고쳐 저장(커밋)해요. 1~2분 뒤 반영돼요.'),
      h('p.small.muted', {}, '선생님 비밀번호 초기화: resetPassword 함수 안의 아이디를 고쳐 실행 → 실행 로그에 임시 비밀번호.')),

    step(2, '계정 만들기',
      ol('아주 나이스 표지의 「처음이에요」에서 아이디와 비밀번호를 만들어요. 개인 스크립트 칸은 비워 두고 나중에 넣어도 돼요.')),

    step(3, '개인 스크립트 만들기 (내 기록 저장소)',
      ol('내 구글 드라이브에서 새 스프레드시트를 만들어요. (이름 예: 아주 나이스 기록)',
        '[확장 프로그램 → Apps Script]를 열어요.',
        h('span', {}, '기본 코드를 지우고 개인 스크립트 코드를 붙여넣고 저장(💾)해요. ',
          h('button.btn.btn-xs.btn-primary', { type: 'button', onclick: () => copyFile('gas/personal/Code.gs', '개인 스크립트') }, '개인 스크립트 코드 복사'), ' ',
          h('a.small', { href: 'gas/personal/Code.gs', target: '_blank', rel: 'noopener' }, '파일 보기')),
        '위쪽 함수 목록에서 setup 을 고르고 [실행]. 권한 창이 뜨면 내 계정 → [고급] → [(안전하지 않음)으로 이동] → [허용].',
        '아래 실행 로그에 나온 「연결 키」를 복사해 둬요. (다시 보려면 showLinkKey 실행)')),

    step(4, '(선택) AI 쓰기: Claude 또는 Gemini API 키 넣기',
      h('p.note.small', {}, '관리자가 「공용 AI」를 켜 두었다면 이 단계는 건너뛰어도 돼요. 로그인만 하면 AI를 쓸 수 있어요.'),
      ol(h('span', {}, h('strong', {}, 'Claude(유료, 빠르고 문장이 자연스러움): '), h('a', { href: 'https://console.anthropic.com/settings/keys', target: '_blank', rel: 'noopener' }, 'Claude Console'), '에 가입 → [Billing]에서 크레딧 충전 → [API Keys]에서 키 만들기.'),
        h('span', {}, h('strong', {}, 'Gemini(무료 사용량 있음): '), h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'Google AI Studio'), '에서 키 만들기.'),
        'Apps Script 왼쪽 [프로젝트 설정(⚙️)] → 아래 [스크립트 속성] → [속성 추가]: 이름 ANTHROPIC_API_KEY(Claude) 또는 GEMINI_API_KEY(Gemini), 값은 내 키 → 저장.',
        '둘 다 넣었다면 아주 나이스 [설정 → AI]에서 어느 쪽을 쓸지 골라요. (「자동」이면 Claude)'),
      h('p.small.muted', {}, '키는 내 개인 스크립트에만 있고 브라우저로 나가지 않아요. AI에는 문장 내용만 보내요. Gemini 무료 사용량으로 쓰면 Google이 내용을 서비스 개선에 쓸 수 있어요.')),

    step(5, '개인 스크립트 배포하기',
      ol('Apps Script 오른쪽 위 [배포 → 새 배포].',
        '톱니(⚙️) → 유형: 웹 앱. 실행: 나, 액세스 권한: 모든 사용자 → [배포].',
        '「웹 앱」 주소(https://script.google.com/macros/s/…/exec)를 복사해요.'),
      h('p.small.muted', {}, '코드를 새로 붙여넣었을 때는 [배포 → 배포 관리 → ✏️ → 버전: 새 버전 → 배포]를 해야 반영돼요. 주소는 그대로예요.')),

    step(6, '아주 나이스에 연결하기',
      ol(h('span', {}, h('a', { href: '#/settings' }, '설정'), ' → 「계정과 연결」에 웹 앱 주소, 연결 키, 지금 비밀번호를 넣고 [연결 저장].'),
        '연결을 확인한 뒤 다시 불러와요. 위쪽에 「내 드라이브에 저장」이 보이면 끝!',
        '그동안 이 브라우저에만 저장한 기록이 있으면 옮길지 물어봐요.'),
      h('p.small.muted', {}, '연결 키는 내 비밀번호로 암호화해서 보관해요. 다른 컴퓨터에서도 아이디·비밀번호로 로그인만 하면 그대로 이어져요.')),

    h('section.card', {},
      h('h3.card-title', {}, '쓰는 순서'),
      h('dl.guide-flow', {},
        h('dt', {}, '과목 세특'), h('dd', {}, '설정에서 과목 넣기 → 담당 반 → 문장 은행(단원·수업활동·A/B/C 문장) → 작성하기에서 학생별 수준 고르기 → 조합하기(Ctrl+Enter) → 다듬기 → 복사 또는 엑셀.'),
        h('dt', {}, '작년 문장'), h('dd', {}, '문장 은행에서 「작년 문장 가져오기」로 지난 학년도 은행을 불러와 고쳐 써요.'),
        h('dt', {}, '동아리'), h('dd', {}, '동아리 만들기 → 활동 카드에 문장 양식 → 부원(1-3-5) 넣기 → 참여 활동 체크 → 조합하기.'),
        h('dt', {}, '담임(행발)'), h('dd', {}, '반 설정 → 학생별 상태(재학·전출·전입), 키워드, 관찰 메모 → AI 초안 또는 직접 쓰기.'),
        h('dt', {}, 'NEIS로 옮기기'), h('dd', {}, '학생별 「복사」, 반 전체 복사(내용만 / 번호+탭+내용), 또는 「엑셀」에서 NEIS 업로드 양식을 골라 내용 칸을 채운 파일을 받아요.'),
        h('dt', {}, '자동 검사'), h('dd', {}, '밑줄에 마우스를 올리면 고침 제안이 나와요. 목록은 설정에서 고쳐요. 바이트는 90%를 넘으면 주황, 넘치면 빨강.'),
        h('dt', {}, '단축키'), h('dd', {}, 'Ctrl+S 바로 저장 · Ctrl+Enter 조합하기 · 작성 표에서 A/B/C 또는 1/2/3, Delete, 화살표'))));
}
