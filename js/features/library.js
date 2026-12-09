// 📚 문장 보관함: 내 보관함(내 스프레드시트) + 공용 보관함(주소록, 선생님들이 함께)
import { h, debounce } from '../ui/dom.js';
import { newId } from '../core/ids.js';
import { toast } from '../ui/toast.js';
import { confirmBox } from '../ui/modal.js';
import { writeClipboard } from '../core/copy.js';
import { publicAvailable, publicList, publicAdd, publicDelete } from '../core/publiclib.js';
import { textEditor, KIND_OF } from './editor.js';
import { callAi, reviewChanges } from './ai.js';

export const CATEGORIES = ['세특', '동아리', '행발', '기타'];

export function saveToLibrary(store, text, category = '기타') {
  const t = String(text || '').trim();
  if (!t) { toast('넣을 문장이 없어요.', 'warn'); return; }
  if (store.all('my_library').some((r) => r.text.trim() === t)) { toast('이미 보관함에 있는 문장이에요.', 'warn'); return; }
  store.put('my_library', { id: newId('lib'), category, text: t, createdAt: new Date().toISOString() });
  toast('내 보관함에 넣었어요.', 'ok', 1500);
}

const VIEW_KEY = 'ajunice:libView';

export function renderLibrary({ store, session, onCleanup }) {
  let view = sessionStorage.getItem(VIEW_KEY) || 'mine';
  let cat = '';
  let q = '';
  let publicRows = null;

  const body = h('div.stack');
  const tabs = h('div.seg', { role: 'radiogroup', 'aria-label': '보관함 고르기' });
  const drawTabs = () => tabs.replaceChildren(...[['mine', '내 보관함'], ['public', '공용 보관함']].map(([v, label]) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': String(view === v), onclick: () => { view = v; sessionStorage.setItem(VIEW_KEY, v); drawTabs(); draw(); } }, label)));

  const catSel = h('select.select.small', { 'aria-label': '분류', onchange: (e) => { cat = e.target.value; draw(); } },
    h('option', { value: '' }, '모든 분류'), CATEGORIES.map((c) => h('option', { value: c }, c)));
  const search = h('input.input.lib-search', { type: 'search', placeholder: '찾을 낱말', 'aria-label': '문장 찾기', oninput: debounce((e) => { q = e.target.value.trim(); draw(); }, 200) });

  const match = (r) => (!cat || r.category === cat) && (!q || r.text.includes(q));

  async function copy(text) {
    if (await writeClipboard(text)) toast('복사했어요.', 'ok', 1200);
    else toast('복사하지 못했어요.', 'error');
  }

  /* ---- 내 보관함 ---- */
  function drawMine() {
    let addCat = cat || '세특';
    const editorBox = h('div');
    let ed = null;
    const makeEditor = () => {
      const keep = ed ? ed.ta.value : '';
      ed = textEditor({
        store, rows: 3, label: '새 문장', category: addCat, showLibrary: false,
        placeholder: '자주 쓰는 문장이나 메모를 자유롭게 써 보세요. 「AI 다듬기」로 생활기록부 문장으로 고칠 수 있어요. 학생 이름은 넣지 마세요.',
        value: keep,
      });
      editorBox.replaceChildren(ed.el);
    };
    makeEditor();
    const newCat = h('select.select.small', { 'aria-label': '새 문장 분류', onchange: (e) => { addCat = e.target.value; makeEditor(); } },
      CATEGORIES.map((c) => h('option', { value: c, selected: c === addCat }, c)));
    const add = h('form.card.stack', {
      onsubmit: (e) => {
        e.preventDefault();
        saveToLibrary(store, ed.ta.value, addCat);
        ed.setValue('');
        draw();
      },
    },
    h('div.row', {}, h('h3.card-title', { style: { margin: 0 } }, '새 문장 넣기'), newCat, h('span.spacer'), h('button.btn.btn-primary.btn-sm', { type: 'submit' }, '보관함에 넣기')),
    editorBox);

    const rows = store.all('my_library').filter(match).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const list = rows.length ? h('ul.lib-list', {}, rows.map((r) => {
      const ta = h('textarea.textarea.small', { rows: 2, 'aria-label': '문장 고치기' });
      ta.value = r.text;
      ta.addEventListener('change', () => { if (ta.value.trim()) store.put('my_library', { ...store.get('my_library', r.id), text: ta.value.trim() }); });
      const catEdit = h('select.select.small', { 'aria-label': '분류 바꾸기', onchange: (e) => store.put('my_library', { ...store.get('my_library', r.id), category: e.target.value }) },
        CATEGORIES.map((c) => h('option', { value: c, selected: c === r.category }, c)));
      return h('li.lib-item', {},
        ta,
        h('div.row', {},
          catEdit,
          h('span.spacer'),
          h('button.btn.btn-xs.btn-ai', {
            type: 'button', title: '이 문장을 생활기록부 문장으로 다듬어요',
            onclick: async (e) => {
              const btn = e.currentTarget; btn.disabled = true;
              try {
                const out = await callAi(store, 'polish', { text: ta.value, kind: KIND_OF[r.category] || 'etc' });
                if (out == null) return;
                const final = await reviewChanges('AI 다듬기', ta.value, out);
                if (final != null) { store.put('my_library', { ...store.get('my_library', r.id), text: final.trim() }); draw(); }
              } finally { btn.disabled = false; }
            },
          }, '✨ AI 다듬기'),
          h('button.btn.btn-xs.btn-ai', {
            type: 'button', title: '뜻은 같고 표현이 다른 문장을 하나 더 만들어 보관함에 넣어요 (학생마다 다르게 쓸 때)',
            onclick: async (e) => {
              const btn = e.currentTarget; btn.disabled = true;
              try {
                const out = await callAi(store, 'variant', { text: ta.value, kind: KIND_OF[r.category] || 'etc' });
                if (out == null) return;
                const ok = await confirmBox('AI 변형 문장', out, '보관함에 넣기');
                if (ok) { saveToLibrary(store, out, r.category); draw(); }
              } finally { btn.disabled = false; }
            },
          }, '✨ 변형 만들기'),
          h('button.btn.btn-xs', { type: 'button', onclick: () => copy(ta.value) }, '복사'),
          publicAvailable(session) && h('button.btn.btn-xs', {
            type: 'button', title: '다른 선생님들도 볼 수 있게 공용 보관함에 올려요',
            onclick: async (e) => {
              if (!await confirmBox('공용 보관함에 올리기', '이 문장을 모든 선생님이 볼 수 있어요. 학생을 알아볼 수 있는 내용이 없는지 확인했나요?', '올리기')) return;
              e.target.disabled = true;
              try { await publicAdd(session, { category: r.category, text: ta.value.trim() }); publicRows = null; toast('공용 보관함에 올렸어요.', 'ok'); }
              catch (err) { toast(err.message, 'error'); } finally { e.target.disabled = false; }
            },
          }, '공용에 올리기'),
          h('button.btn.btn-xs.btn-ghost', {
            type: 'button', 'aria-label': '이 문장 지우기',
            onclick: async () => { if (await confirmBox('문장 지우기', '이 문장을 내 보관함에서 지울까요?', '지우기')) { store.del('my_library', r.id); draw(); } },
          }, '지우기')));
    })) : h('div.empty', {}, h('p', {}, q || cat ? '찾는 문장이 없어요.' : '아직 넣은 문장이 없어요. 글쓰기 칸의 「📚 보관함에 넣기」로도 넣을 수 있어요.'));
    body.replaceChildren(add, h('section.card', {}, h('p.small.muted', {}, `${rows.length}개`), list));
  }

  /* ---- 공용 보관함 ---- */
  async function loadPublic() {
    body.replaceChildren(h('div.card', {}, h('p.muted', {}, '불러오는 중…')));
    try { publicRows = await publicList(session); }
    catch (err) { publicRows = null; body.replaceChildren(h('div.card', {}, h('div.empty', {}, h('p', {}, err.message)))); return false; }
    return true;
  }
  async function drawPublic() {
    if (!publicAvailable(session)) {
      body.replaceChildren(h('div.card', {}, h('div.empty', {},
        h('p.hand', {}, '공용 보관함은 주소록에 로그인하면 쓸 수 있어요'),
        h('p', {}, '관리자가 주소록 스크립트를 배포하고 js/config.js 에 주소를 넣으면 열려요. (사용 안내 참고)'))));
      return;
    }
    if (!publicRows && !await loadPublic()) return;
    const me = session.userId.toLowerCase();
    const rows = publicRows.filter(match).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    body.replaceChildren(h('section.card', {},
      h('div.row', {}, h('p.small.muted', {}, `${rows.length}개`), h('span.spacer'),
        h('button.btn.btn-xs', { type: 'button', onclick: async () => { publicRows = null; await drawPublic(); } }, '새로 고침')),
      rows.length ? h('ul.lib-list', {}, rows.map((r) => h('li.lib-item', {},
        h('p.lib-text', {}, r.text),
        h('div.row.small', {},
          h('span.chip', {}, r.category || '기타'),
          h('span.muted', {}, `${r.authorId} · ${String(r.createdAt).slice(0, 10)}`),
          h('span.spacer'),
          h('button.btn.btn-xs', { type: 'button', onclick: () => copy(r.text) }, '복사'),
          h('button.btn.btn-xs', { type: 'button', onclick: () => saveToLibrary(store, r.text, r.category || '기타') }, '내 보관함에 담기'),
          h('button.btn.btn-xs.btn-ai', {
            type: 'button', title: '뜻은 같고 표현을 바꾼 문장을 내 보관함에 넣어요',
            onclick: async (e) => {
              const btn = e.currentTarget; btn.disabled = true;
              try {
                const out = await callAi(store, 'variant', { text: r.text, kind: KIND_OF[r.category] || 'etc' });
                if (out != null && await confirmBox('AI 변형 문장', out, '내 보관함에 넣기')) saveToLibrary(store, out, r.category || '기타');
              } finally { btn.disabled = false; }
            },
          }, '✨ 변형해서 담기'),
          String(r.authorId).toLowerCase() === me && h('button.btn.btn-xs.btn-ghost', {
            type: 'button',
            onclick: async () => {
              if (!await confirmBox('공용 문장 지우기', '내가 올린 이 문장을 공용 보관함에서 지울까요?', '지우기')) return;
              try { await publicDelete(session, r.id); publicRows = publicRows.filter((x) => x.id !== r.id); drawPublic(); }
              catch (err) { toast(err.message, 'error'); }
            },
          }, '지우기'))))) : h('div.empty', {}, h('p', {}, '아직 공용 문장이 없어요.'))));
  }

  function draw() { view === 'public' ? drawPublic() : drawMine(); }
  drawTabs();
  draw();

  return h('div', {},
    h('div.page-head', {}, h('div', {},
      h('h2.page-title', {}, '문장 보관함'),
      h('p.page-sub', {}, '내 보관함은 내 드라이브에, 공용 보관함은 선생님들이 함께 봐요. 학생 정보는 넣지 마세요.'))),
    h('div.toolbar', {}, tabs, catSel, search),
    body);
}
