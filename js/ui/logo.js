// 「아주 나이스」 로고: 체크 마크 + 글자 (꾸밈 글꼴은 로고·제목에만)
import { h } from './dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 마크만: 둥근 사각형 안의 체크, 오른쪽 위에 작은 반짝임 */
export function logoMark(size = 28) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('logo-mark');
  const gid = 'lg' + Math.random().toString(36).slice(2, 7);
  svg.innerHTML = `
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="var(--logo-a)"/>
        <stop offset="1" stop-color="var(--logo-b)"/>
      </linearGradient>
    </defs>
    <rect x="2" y="4" width="34" height="34" rx="10" fill="url(#${gid})"/>
    <path d="M10.5 21.5 L17 28 L28.5 14.5" fill="none" stroke="#fff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M34 1.5 L35.3 5.2 L39 6.5 L35.3 7.8 L34 11.5 L32.7 7.8 L29 6.5 L32.7 5.2 Z" fill="var(--logo-spark)" stroke="var(--card)" stroke-width="1.2" stroke-linejoin="round"/>`;
  return svg;
}

/** 마크 + 「아주 나이스」 글자. size: 'sm'(상단바) | 'lg'(표지) */
export function logo({ size = 'sm', as = 'span' } = {}) {
  return h(`${as}.logo.logo-${size}`, { 'aria-label': '아주 나이스' },
    logoMark(size === 'lg' ? 56 : 28),
    h('span.logo-word', { 'aria-hidden': 'true' },
      h('span.logo-aju', {}, '아주'),
      h('span.logo-nice', {}, '나이스')));
}
