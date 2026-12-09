// 🧵 과목 세특: 작성하기 / 문장 은행 / 담당 반
import { h } from '../../ui/dom.js';
import { seedExampleOnce } from './common.js';
import { renderWrite } from './write.js';
import { renderBank } from './bank.js';
import { renderAssign } from './assign.js';

const SUBS = [
  { id: 'write', label: '✍️ 작성하기', render: renderWrite },
  { id: 'bank', label: '🧺 문장 은행', render: renderBank },
  { id: 'assign', label: '🏫 담당 반', render: renderAssign },
];

export function renderSetuk(ctx) {
  seedExampleOnce(ctx.store);
  const sub = SUBS.find((s) => s.id === ctx.sub) || SUBS[0];
  return h('div', {},
    h('div.page-head', {},
      h('div', {},
        h('h2.page-title', {}, '과목 세특'),
        h('p.page-sub', {}, `${ctx.store.year}학년도 · 문장 은행에서 고른 문장을 학생마다 한 땀씩 이어 붙여요.`)),
      h('nav.subnav', { 'aria-label': '세특 하위 메뉴' },
        SUBS.map((s) => h('a', { href: `#/setuk/${s.id}`, 'aria-current': s === sub ? 'page' : null }, s.label)))),
    sub.render(ctx));
}
