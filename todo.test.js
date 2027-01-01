'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Todo = require('./todo.js');

const TODAY = '2027-01-01'; // 金曜日

test('toKey は UTC ではなく現地の日付を返す', () => {
  assert.equal(Todo.toKey(new Date(2027, 0, 1, 0, 5)), '2027-01-01');
  assert.equal(Todo.toKey(new Date(2027, 0, 1, 23, 55)), '2027-01-01');
});

test('addDays は月・年・うるう日をまたげる', () => {
  assert.equal(Todo.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(Todo.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(Todo.addDays('2027-03-01', -1), '2027-02-28');
});

test('isDateKey は存在しない日付を弾く', () => {
  assert.equal(Todo.isDateKey('2027-01-31'), true);
  for (const bad of ['2027-02-30', '2027-1-1', '', null, 20270101]) assert.equal(Todo.isDateKey(bad), false);
});

test('formatDue は曜日を付け、年が違えば年も、過ぎていれば日数も出す', () => {
  assert.equal(Todo.formatDue('2027-01-05', TODAY), '1/5（火）');
  assert.equal(Todo.formatDue('2028-01-05', TODAY), '2028/1/5（水）');
  assert.equal(Todo.formatDue('2026-12-30', TODAY), '2026/12/30（水） 2日前');
});

test('add は前後の空白を除き、元の配列を変えない', () => {
  const before = [];
  const after = Todo.add(before, '  牛乳を買う ', '', 1000);
  assert.equal(before.length, 0);
  assert.equal(after[0].title, '牛乳を買う');
  assert.equal(after[0].due, null);
  assert.equal(after[0].done, false);
});

test('同じ時刻に追加しても id は重複しない', () => {
  let items = [];
  for (let i = 0; i < 500; i++) items = Todo.add(items, `t${i}`, null, 1000);
  assert.equal(new Set(items.map((item) => item.id)).size, 500);
});

test('edit と setDone は対象だけを変える', () => {
  let items = Todo.add(Todo.add([], 'a', null, 1), 'b', null, 2);
  items = Todo.edit(items, items[0].id, ' A ', '2027-01-02');
  items = Todo.setDone(items, items[1].id, true, 99);
  assert.deepEqual(items.map(({ title, due, done, doneAt }) => ({ title, due, done, doneAt })), [
    { title: 'A', due: '2027-01-02', done: false, doneAt: null },
    { title: 'b', due: null, done: true, doneAt: 99 },
  ]);
  assert.equal(Todo.setDone(items, items[1].id, false, 100)[1].doneAt, null);
});

test('restore は二重に戻さない', () => {
  const items = Todo.add([], 'a', null, 1);
  assert.equal(Todo.restore([], items).length, 1);
  assert.equal(Todo.restore(items, items).length, 1);
});

test('group は期限ごとに分け、空の見出しは出さない', () => {
  let items = [];
  const put = (title, due, now) => (items = Todo.add(items, title, due, now));
  put('いつか', null, 1);
  put('来週', '2027-01-08', 2);
  put('明後日', '2027-01-03', 3);
  put('明日', '2027-01-02', 4);
  put('今日2', TODAY, 6);
  put('今日1', TODAY, 5);
  put('昨日', '2026-12-31', 7);
  const shape = () => Todo.group(items, TODAY).map((s) => [s.label, s.items.map((i) => i.title)]);
  assert.deepEqual(shape(), [
    ['期限切れ', ['昨日']],
    ['今日', ['今日1', '今日2']],
    ['明日', ['明日']],
    ['今後', ['明後日', '来週']],
    ['期限なし', ['いつか']],
  ]);

  // 完了は期限に関係なく「完了」へ。最後に終えたものが先頭
  items = Todo.setDone(items, items[6].id, true, 100);
  items = Todo.setDone(items, items[0].id, true, 200);
  assert.deepEqual(shape().at(-1), ['完了', ['いつか', '昨日']]);
  assert.equal(shape()[0][0], '今日');
});

test('parse は保存した内容をそのまま読み戻す', () => {
  const items = Todo.setDone(Todo.add([], 'a', TODAY, 1), 'なし', true, 2);
  assert.deepEqual(Todo.parse(JSON.stringify(items)), { items, ok: true });
  assert.deepEqual(Todo.parse(null), { items: [], ok: true });
});

test('parse は壊れたデータで落ちず、読める分だけ返して知らせる', () => {
  assert.deepEqual(Todo.parse('{oops'), { items: [], ok: false });
  assert.deepEqual(Todo.parse('{"a":1}'), { items: [], ok: false });
  const good = Todo.add([], 'a', null, 1);
  const mixed = [...good, null, { id: 'x' }, { ...good[0], due: '2027-02-30' }];
  assert.deepEqual(Todo.parse(JSON.stringify(mixed)), { items: good, ok: false });
});
