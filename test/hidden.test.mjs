// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../js/logic.js';
import { TEST_TOURNAMENTS } from '../js/testdata.js';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('非表示：印は、カップ戦と一覧の両方で読み取る。印がないこれまでのデータは、表示のまま', () => {
  const T = structuredClone(TEST_TOURNAMENTS.refre), plain = L.cleanCup(T);
  assert.equal('hidden' in plain, false);
  const { hidden, ...rest } = L.cleanCup({ ...T, hidden: true });
  assert.equal(hidden, true);
  assert.deepEqual(rest, plain); // 印のほかは、何も変わらない
  const index = L.cleanIndex({ a: { name: 'A', hidden: true }, b: { name: 'B', hidden: false }, c: { name: 'C' }, d: { name: 'D', hidden: 'true' } });
  assert.deepEqual(Object.values(index).map(c => c.hidden === true), [true, false, false, false]);
});

test('非表示：一覧のボタンは「削除」の上に置き、編集できる人だけが押せる', () => {
  const app = read('js/app.js'), card = app.slice(app.indexOf('const card = '), app.indexOf('const swap = '));
  assert.ok(card.indexOf('data-act="cup-hide"') > 0 && card.indexOf('data-act="cup-hide"') < card.indexOf('data-act="cup-del"'));
  const edit = app.match(/const EDIT_ACTIONS = new Set\(\[(.*?)\]\)/)[1];
  for (const act of ['cup-hide', 'cup-show']) assert.ok(edit.includes(`'${act}'`), act);
});

test('非表示：ルールでも、非表示のカップ戦は編集者だけが読める', () => {
  const rule = read('firestore.rules').match(/match \/tournaments\/\{id\} \{([^}]*)\}/)[1];
  assert.match(rule, /allow get: if resource == null \|\| resource\.data\.get\('hidden', false\) != true \|\| isEditor\(\);/);
  assert.match(rule, /allow list, write: if isEditor\(\);/);
});
