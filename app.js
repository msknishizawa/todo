'use strict';
{
  const ITEMS_KEY = 'todo-app.items.v1';
  const BROKEN_KEY = 'todo-app.items.v1.broken';
  const DONE_OPEN_KEY = 'todo-app.done-open';
  const STAMP_MS = 450; // 「済」が押されるのを見せてから「完了」へ移す
  const TOAST_MS = 8000;

  const $ = (id) => document.getElementById(id);
  const clone = (id) => $(id).content.firstElementChild.cloneNode(true);
  const today = () => Todo.toKey(new Date());

  let items = [];
  let editing = null; // { id, node } 編集中の行。再描画しても入力内容が消えないよう DOM ごと使い回す
  let addedId = null; // 追加直後に光らせる行
  let shownDay = '';
  let renderTimer = 0;
  let toastTimer = 0;

  // ---------------------------------------------------------------- 保存

  function readStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  function load() {
    const raw = readStorage(ITEMS_KEY);
    const result = Todo.parse(raw);
    items = result.items;
    if (!result.ok) {
      // 次の保存で上書きされる前に、読めなかった元データを残しておく
      writeStorage(BROKEN_KEY, raw);
      notify(`保存データの一部を読み込めませんでした。元のデータはブラウザの localStorage「${BROKEN_KEY}」に残してあります。`);
    }
  }

  function save(next) {
    items = next;
    if (!writeStorage(ITEMS_KEY, JSON.stringify(items))) {
      notify('ブラウザに保存できませんでした。このページを閉じると、いまの変更は失われます。');
    }
  }

  function notify(message) {
    $('notice').textContent = message;
    $('notice').hidden = false;
  }

  // ---------------------------------------------------------------- 描画

  function renderSheet() {
    const now = new Date();
    const key = Todo.toKey(now);
    const era = new Intl.DateTimeFormat('ja-JP-u-ca-japanese', { era: 'long', year: 'numeric' }).format(now);
    $('date').dateTime = key;
    $('year').textContent = `${now.getFullYear()}年　${era}`;
    $('month').textContent = `${now.getMonth() + 1}月`;
    $('day').textContent = now.getDate();
    $('weekday').textContent = `${Todo.WEEKDAYS[now.getDay()]}曜日`;
    document.documentElement.dataset.day = { 0: 'sun', 6: 'sat' }[now.getDay()] || 'weekday';

    const open = items.filter((item) => !item.done);
    const due = open.filter((item) => item.due && item.due <= key).length;
    const rest = open.length - due;
    $('due-count').textContent = due ? `今日まで ${due}件` : open.length ? '今日までの分はありません' : 'タスクはありません';
    $('rest-count').textContent = rest ? `${due ? 'ほかに' : '残り'} ${rest}件` : '';
    document.title = due ? `(${due}) TODO` : 'TODO';
    shownDay = key;
  }

  function renderRow(item, sectionKey) {
    if (editing && editing.id === item.id) return editing.node;
    const row = clone('row-template');
    const [check, edit, remove] = ['.check', '.edit', '.delete'].map((s) => row.querySelector(s));
    row.dataset.id = item.id;
    row.classList.toggle('is-done', item.done);
    row.classList.toggle('is-added', item.id === addedId);
    row.querySelector('.name').textContent = item.title;
    if (sectionKey === 'overdue' || sectionKey === 'later') {
      row.querySelector('.due').textContent = Todo.formatDue(item.due, today());
    }
    check.checked = item.done;
    check.setAttribute('aria-label', item.title);
    edit.setAttribute('aria-label', `「${item.title}」を編集`);
    remove.setAttribute('aria-label', `「${item.title}」を削除`);
    return row;
  }

  function renderSection({ key, label, items: rows }) {
    const section = clone(key === 'done' ? 'done-template' : 'section-template');
    section.dataset.section = key;
    section.querySelector('.label').textContent = label;
    section.querySelector('.count').textContent = rows.length;
    section.querySelector('ul').append(...rows.map((item) => renderRow(item, key)));
    if (key === 'done') {
      section.open = readStorage(DONE_OPEN_KEY) !== 'false';
      section.addEventListener('toggle', () => writeStorage(DONE_OPEN_KEY, String(section.open)));
    }
    return section;
  }

  function render(focusId) {
    clearTimeout(renderTimer);
    const restoreFocus = focusId ? () => focusRow(focusId, '.edit') : rememberFocus();
    const sections = Todo.group(items, today());
    const nodes = sections.map(renderSection);
    if (!sections.some((section) => section.key !== 'done')) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = items.length
        ? 'すべて終わりました。'
        : 'まだタスクがありません。上の欄に書いて「追加」を押すと、ここに並びます。';
      nodes.unshift(empty);
    }
    $('list').replaceChildren(...nodes);
    addedId = null;
    renderSheet();
    restoreFocus();
  }

  function focusRow(id, control) {
    const row = $('list').querySelector(`[data-id="${CSS.escape(id)}"]`);
    const target = row && row.querySelector(control);
    if (target) target.focus();
    return Boolean(target);
  }

  // 一覧を作り直すとフォーカスが外れるので、同じ行か、その行が抜けた位置に来た行へ戻す。
  // これでキーボードだけでも上から順に片付けられる。
  function rememberFocus() {
    const active = document.activeElement;
    const row = active && active.closest('#list .row');
    if (!row || row.classList.contains('editing')) {
      return active && active.matches('#list .clear-done') ? () => $('list').focus({ preventScroll: true }) : () => {};
    }
    const { id } = row.dataset;
    const control = ['.check', '.edit', '.delete'].find((s) => active.matches(s));
    const { section } = row.closest('[data-section]').dataset;
    const index = [...row.parentElement.children].indexOf(row);
    return () => {
      const rows = [...$('list').querySelectorAll(`[data-section="${section}"] .row:not(.editing)`)];
      const next = rows.find((r) => r.dataset.id === id) || rows[Math.min(index, rows.length - 1)];
      if (next) next.querySelector(control).focus({ preventScroll: true });
      else $('list').focus({ preventScroll: true });
    };
  }

  // ---------------------------------------------------------------- お知らせ

  function showUndo(message, undo) {
    clearTimeout(toastTimer);
    const text = document.createElement('span');
    text.textContent = message;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '元に戻す';
    button.addEventListener('click', () => {
      hideToast();
      undo();
    });
    $('toast').replaceChildren(text, button);
    toastTimer = setTimeout(hideToast, TOAST_MS);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    $('toast').replaceChildren();
  }

  function announce(message) {
    $('live').textContent = message;
  }

  // ---------------------------------------------------------------- 追加

  const addForm = $('add-form');
  const addTitle = $('add-title');
  const addDate = $('add-date');

  addForm.addEventListener('change', () => {
    const pick = addForm.elements.when.value === 'pick';
    addDate.hidden = addDate.disabled = !pick;
  });

  addForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = addTitle.value.trim();
    if (title) {
      const due = {
        none: null,
        today: today(),
        tomorrow: Todo.addDays(today(), 1),
        pick: addDate.value,
      }[addForm.elements.when.value];
      save(Todo.add(items, title, due, Date.now()));
      addedId = items.at(-1).id;
      addTitle.value = '';
      announce(`「${title}」を追加しました`);
      render();
    }
    addTitle.focus();
  });

  // ---------------------------------------------------------------- 完了・削除

  function setDone(id, done) {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    save(Todo.setDone(items, id, done, Date.now()));
    announce(`「${item.title}」を${done ? '完了' : '未完了'}にしました`);
    renderSheet();
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, STAMP_MS);
  }

  function remove(targets, message) {
    const ids = new Set(targets.map((item) => item.id));
    save(items.filter((item) => !ids.has(item.id)));
    render();
    showUndo(message, () => {
      save(Todo.restore(items, targets));
      render();
      focusRow(targets[0].id, '.check');
    });
  }

  // ---------------------------------------------------------------- 編集

  function startEdit(id) {
    if (editing) finishEdit(true);
    const item = items.find((i) => i.id === id);
    const row = $('list').querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (!item || !row) return;
    const node = clone('edit-template');
    const title = node.querySelector('.edit-title');
    const date = node.querySelector('.edit-date');
    node.dataset.id = id;
    title.value = item.title;
    date.value = item.due || '';
    node.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
      if (title.value.trim()) finishEdit(true);
      else title.focus();
    });
    node.querySelector('.cancel').addEventListener('click', () => finishEdit(false));
    node.querySelector('.no-date').addEventListener('click', () => {
      date.value = '';
      date.focus();
    });
    node.addEventListener('keydown', (event) => {
      // 日本語変換の取り消しに使う Esc では編集を閉じない（Safari は keyCode 229 で見分ける）
      if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) finishEdit(false);
    });
    editing = { id, node };
    row.replaceWith(node);
    title.focus();
    title.setSelectionRange(title.value.length, title.value.length);
  }

  function finishEdit(keep) {
    const { id, node } = editing;
    const title = node.querySelector('.edit-title').value;
    const date = node.querySelector('.edit-date');
    editing = null;
    if (keep && title.trim()) {
      const current = items.find((item) => item.id === id);
      const due = date.validity.valid ? date.value : current && current.due;
      save(Todo.edit(items, id, title, due));
    }
    render(id);
  }

  // ---------------------------------------------------------------- 一覧の操作（再描画されるので親で受ける）

  $('list').addEventListener('change', (event) => {
    if (event.target.matches('.check')) setDone(event.target.closest('.row').dataset.id, event.target.checked);
  });

  $('list').addEventListener('click', (event) => {
    if (event.target.closest('.clear-done')) {
      const done = items.filter((item) => item.done);
      remove(done, `完了した ${done.length}件を削除しました`);
      return;
    }
    const row = event.target.closest('.row:not(.editing)');
    if (!row) return;
    const { id } = row.dataset;
    if (event.target.closest('.delete')) {
      const item = items.find((i) => i.id === id);
      if (item) remove([item], `「${item.title}」を削除しました`);
    } else if (event.target.closest('.edit') || (event.target.closest('.name') && !String(getSelection()))) {
      startEdit(id); // タスク名は、文字を選択しただけのときは編集にしない
    }
  });

  // ---------------------------------------------------------------- 別タブでの変更・日付の変わり目

  function sync() {
    load();
    if (editing) renderSheet();
    else render();
  }

  addEventListener('storage', (event) => {
    if (event.key === ITEMS_KEY || event.key === null) sync();
  });
  addEventListener('pageshow', (event) => {
    if (event.persisted) sync(); // 「戻る」で復帰したページには storage イベントが届いていない
  });

  function checkDay() {
    if (shownDay !== today() && !editing) render();
  }
  setInterval(checkDay, 30000);
  document.addEventListener('visibilitychange', checkDay);

  load();
  render();
}
