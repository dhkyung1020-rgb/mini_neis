// 담당 반 설정: 학년도·학기별로 「과목 → 학년 반」과 반별 번호 범위
import { h } from '../../ui/dom.js';
import { SUBJECTS, SEMESTERS } from '../../core/schema.js';
import { toast } from '../../ui/toast.js';
import { confirmBox } from '../../ui/modal.js';

export const assignId = (year, semester, subject, grade, classNo) => [year, semester, subject, grade, classNo].join('|');

export function sortAssign(a, b) {
  return a.semester - b.semester || SUBJECTS.indexOf(a.subject) - SUBJECTS.indexOf(b.subject) || a.grade - b.grade || a.classNo - b.classNo;
}

export function renderAssign({ store }) {
  const root = h('div.assign');
  const rerender = () => root.replaceChildren(...build());

  function build() {
    const num = (attrs) => h('input.input.num', { type: 'number', ...attrs });
    const f = {
      semester: h('select.select', { 'aria-label': '학기' }, SEMESTERS.map((s) => h('option', { value: s }, `${s}학기`))),
      subject: h('select.select', { 'aria-label': '과목' }, SUBJECTS.map((s) => h('option', { value: s }, s))),
      grade: h('select.select', { 'aria-label': '학년' }, [1, 2, 3].map((g) => h('option', { value: g }, `${g}학년`))),
      from: num({ min: 1, max: 30, value: 1, 'aria-label': '시작 반' }),
      to: num({ min: 1, max: 30, value: 7, 'aria-label': '끝 반' }),
      count: num({ min: 1, max: 60, value: 28, 'aria-label': '반마다 학생 수' }),
    };

    function add(e) {
      e.preventDefault();
      const semester = Number(f.semester.value), subject = f.subject.value, grade = Number(f.grade.value);
      const from = Number(f.from.value), to = Number(f.to.value), count = Number(f.count.value);
      if (!(from >= 1 && to >= from && count >= 1)) { toast('반과 학생 수를 확인해 주세요.', 'warn'); return; }
      let added = 0;
      for (let c = from; c <= to; c++) {
        const id = assignId(store.year, semester, subject, grade, c);
        if (store.get('assignments', id)) continue;
        store.put('assignments', { id, year: store.year, semester, subject, grade, classNo: c, numFrom: 1, numTo: count });
        added++;
      }
      toast(added ? `${subject} ${grade}학년 ${from}~${to}반을 담당 반에 넣었어요.` : '이미 모두 있는 반이에요.', added ? 'ok' : 'info');
      rerender();
    }

    const list = store.all('assignments').sort(sortAssign);
    const groups = new Map();
    for (const a of list) {
      const k = `${a.semester}학기 · ${a.subject}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(a);
    }

    const rowOf = (a) => h('tr', {},
      h('th', { scope: 'row' }, `${a.grade}-${a.classNo}반`),
      h('td', {}, h('div.row', {},
        num({ min: 1, value: a.numFrom, style: { width: '72px' }, 'aria-label': `${a.grade}-${a.classNo}반 시작 번호`,
          onchange: (e) => store.put('assignments', { ...store.get('assignments', a.id), numFrom: Math.max(1, Number(e.target.value) || 1) }) }),
        '번 ~',
        num({ min: 1, value: a.numTo, style: { width: '72px' }, 'aria-label': `${a.grade}-${a.classNo}반 끝 번호`,
          onchange: (e) => store.put('assignments', { ...store.get('assignments', a.id), numTo: Math.max(1, Number(e.target.value) || 1) }) }),
        '번')),
      h('td', {}, h('button.btn.btn-ghost.btn-xs', {
        type: 'button', 'aria-label': `${a.subject} ${a.grade}-${a.classNo}반 담당에서 빼기`,
        onclick: async () => {
          if (!await confirmBox('담당 반 빼기', `${a.semester}학기 ${a.subject} ${a.grade}-${a.classNo}반을 담당에서 뺄까요? 써 둔 기록은 지워지지 않아요.`, '빼기')) return;
          store.del('assignments', a.id); rerender();
        },
      }, '🗑')));

    return [
      h('form.card', { onsubmit: add, 'aria-labelledby': 'as-add' },
        h('h3.card-title', { id: 'as-add' }, h('span.hand', {}, '담당 반 넣기')),
        h('div.assign-form', {},
          h('label.field', {}, h('span.field-label', {}, '학기'), f.semester),
          h('label.field', {}, h('span.field-label', {}, '과목'), f.subject),
          h('label.field', {}, h('span.field-label', {}, '학년'), f.grade),
          h('div.field', {}, h('span.field-label', {}, '반'), h('div.row', {}, f.from, '~', f.to, '반')),
          h('label.field', {}, h('span.field-label', {}, '반마다 학생 수'), f.count),
          h('button.btn.btn-primary', { type: 'submit', 'aria-label': '담당 반 넣기' }, '+ 넣기')),
        h('p.muted.small', {}, '예: 1학기 · 기술1 · 1학년 · 1~7반 · 28명. 반마다 번호 범위는 아래에서 따로 고칠 수 있어요.')),
      list.length
        ? h('div.grid-2', {}, [...groups].map(([k, rows]) => h('section.card', { 'aria-label': k },
          h('h3.card-title', {}, h('span.subject', { dataset: { subject: rows[0].subject } }, rows[0].subject), h('span', {}, `${rows[0].semester}학기`)),
          h('table.mini-table', {},
            h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '반'), h('th', { scope: 'col' }, '번호 범위'), h('th', { scope: 'col' }, h('span.visually-hidden', {}, '삭제')))),
            h('tbody', {}, rows.map(rowOf))))))
        : h('div.card', {}, h('div.empty', {}, h('p.hand', {}, '아직 맡은 반이 없어요'), h('p', {}, '위에서 학기·과목·반을 넣으면 작성 화면에 자동으로 나타나요.'))),
    ];
  }

  rerender();
  return root;
}
