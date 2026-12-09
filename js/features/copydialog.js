// 여러 명 한꺼번에 NEIS로 복사하는 대화상자 (동아리·행발 공용)
import { h } from '../ui/dom.js';
import { openDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { getSetting, setSetting } from '../core/settings.js';
import { buildBulkCopy, hasNewline, writeClipboard } from '../core/copy.js';

/** items: [{ num, label, text, skip }] → 복사했으면 true */
export async function openBulkCopy({ store, title, items }) {
  const withNl = items.filter((it) => !it.skip && hasNewline(it.text)).map((it) => it.label || it.num + '번');
  let mode = getSetting(store, 'copyMode') || 'lines';
  let skipMode = 'omit';
  let flatten = withNl.length > 0;
  const preview = h('textarea.textarea.small', { readOnly: true, rows: 8, 'aria-label': '복사될 내용 미리보기' });
  const update = () => { preview.value = buildBulkCopy(items, { mode, skipMode, flatten }); };
  const radio = (name, value, label, cur, set) => h('label.chip', {},
    h('input', { type: 'radio', name, value, checked: cur === value, onchange: () => { set(value); update(); } }), label);
  update();
  return openDialog({
    title,
    body: h('div.stack', {},
      h('fieldset.fieldset', {}, h('legend.field-label', {}, '복사 방식'),
        h('div.row', {},
          radio('bcm', 'lines', '① 내용만, 한 줄에 한 명', mode, (v) => { mode = v; }),
          radio('bcm', 'numbered', '② 번호 + 탭 + 내용', mode, (v) => { mode = v; }))),
      h('fieldset.fieldset', {}, h('legend.field-label', {}, '미작성·전출 학생'),
        h('div.row', {},
          radio('bsk', 'omit', '빼기', skipMode, (v) => { skipMode = v; }),
          radio('bsk', 'blank', '빈 줄로 두기', skipMode, (v) => { skipMode = v; }))),
      withNl.length > 0 && h('div.note.small', { dataset: { kind: 'warn' } },
        h('p', {}, `⚠️ ${withNl.join(', ')} 내용에 줄바꿈이 있어요. 여러 명을 한 번에 붙여넣으면 NEIS 표가 깨질 수 있어요.`),
        h('label', {}, h('input', { type: 'checkbox', checked: flatten, onchange: (e) => { flatten = e.target.checked; update(); } }), ' 줄바꿈을 공백으로 바꿔서 복사')),
      preview),
    actions: [
      { label: '취소', value: null },
      {
        label: '복사', primary: true,
        value: async () => {
          if (!preview.value.trim()) { toast('복사할 내용이 없어요.', 'warn'); return false; }
          if (!await writeClipboard(preview.value)) { toast('복사하지 못했어요.', 'error'); return false; }
          setSetting(store, 'copyMode', mode);
          toast('복사했어요. NEIS 표 첫 칸에 붙여넣으세요.', 'ok');
          return true;
        },
      },
    ],
  }).then(Boolean);
}

export const STATUSES = ['재학', '전출', '전입'];
