// 画面に依存しないロジック。ブラウザでは window.Todo、Node では require() で使う。
// （file:// で直接開けるように ES Modules は使っていない）
(function (root) {
  'use strict';

  const WEEKDAYS = '日月火水木金土';

  const SECTIONS = [
    { key: 'overdue', label: '期限切れ' },
    { key: 'today', label: '今日' },
    { key: 'tomorrow', label: '明日' },
    { key: 'later', label: '今後' },
    { key: 'none', label: '期限なし' },
    { key: 'done', label: '完了' },
  ];

  // ---- 日付。期限は端末の現地日付を 'YYYY-MM-DD' で持つ（UTC にすると朝 9 時まで前日になる） ----

  const pad = (n, width) => String(n).padStart(width, '0');

  function toKey(date) {
    return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
  }

  function fromKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function isDateKey(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && toKey(fromKey(value)) === value;
  }

  function addDays(key, days) {
    const date = fromKey(key);
    date.setDate(date.getDate() + days);
    return toKey(date);
  }

  function formatDue(due, today) {
    const date = fromKey(due);
    const year = due.slice(0, 4) === today.slice(0, 4) ? '' : `${date.getFullYear()}/`;
    const label = `${year}${date.getMonth() + 1}/${date.getDate()}（${WEEKDAYS[date.getDay()]}）`;
    if (due >= today) return label;
    const daysAgo = Math.round((fromKey(today) - date) / 86400000);
    return `${label} ${daysAgo}日前`;
  }

  // ---- タスクの操作。どれも元の配列は変更せず、新しい配列を返す ----

  function add(items, title, due, now) {
    const id = `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    return [...items, { id, title: title.trim(), due: due || null, done: false, createdAt: now, doneAt: null }];
  }

  function edit(items, id, title, due) {
    return items.map((item) => (item.id === id ? { ...item, title: title.trim(), due: due || null } : item));
  }

  function setDone(items, id, done, now) {
    return items.map((item) => (item.id === id ? { ...item, done, doneAt: done ? now : null } : item));
  }

  // 削除の取り消し。すでに戻っているものは重複させない
  function restore(items, removed) {
    const ids = new Set(items.map((item) => item.id));
    return [...items, ...removed.filter((item) => !ids.has(item.id))];
  }

  // ---- 表示用のグループ分け ----

  function sectionOf(item, today) {
    if (item.done) return 'done';
    if (!item.due) return 'none';
    if (item.due < today) return 'overdue';
    if (item.due === today) return 'today';
    return item.due === addDays(today, 1) ? 'tomorrow' : 'later';
  }

  function group(items, today) {
    const byDue = (a, b) => (a.due || '').localeCompare(b.due || '') || a.createdAt - b.createdAt;
    const byDoneAt = (a, b) => b.doneAt - a.doneAt;
    return SECTIONS.map(({ key, label }) => ({
      key,
      label,
      items: items.filter((item) => sectionOf(item, today) === key).sort(key === 'done' ? byDoneAt : byDue),
    })).filter((section) => section.items.length > 0);
  }

  // ---- 保存データの読み取り。ok が false なら読めなかった部分がある ----

  function isItem(value) {
    return (
      value !== null &&
      typeof value === 'object' &&
      typeof value.id === 'string' &&
      typeof value.title === 'string' &&
      typeof value.done === 'boolean' &&
      (value.due === null || isDateKey(value.due)) &&
      Number.isFinite(value.createdAt) &&
      (value.done ? Number.isFinite(value.doneAt) : value.doneAt === null)
    );
  }

  function parse(raw) {
    if (raw === null) return { items: [], ok: true };
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return { items: [], ok: false };
    }
    if (!Array.isArray(data)) return { items: [], ok: false };
    const items = data.filter(isItem);
    return { items, ok: items.length === data.length };
  }

  const api = { WEEKDAYS, toKey, fromKey, isDateKey, addDays, formatDue, add, edit, setDone, restore, sectionOf, group, parse };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Todo = api;
})(globalThis);
