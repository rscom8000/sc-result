// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { referees, refereeTeams, pinReferees } from '../js/referee.js';

const cup = () => ({
  win: 3, draw: 1, loss: 0,
  groups: { ga: { name: 'Aリーグ', order: 1 }, gb: { name: 'Bリーグ', order: 2 } },
  teams: { a1: { name: 'VEGA', g: 'ga', order: 1 }, a2: { name: 'NEOS', g: 'ga', order: 2 }, b1: { name: '大谷北', g: 'gb', order: 3 }, x: { name: '招待', g: '', order: 4 } },
  brackets: { bk: { name: '決勝T', size: 2, start: 1, order: 1 } },
  matches: {
    m1: { k: 'g', g: 'ga', h: 'T:a1', a: 'T:a2' },
    k1: { k: 'b', b: 'bk', no: 1, h: 'G:ga:1', a: '' },
    k2: { k: 'b', b: 'bk', no: 2, h: 'W:k1', a: 'T:b1' },
  },
});
const all = (T, id, ref) => referees(T, L.resolver(T), { ...T.matches[id], ref }).map(r => [r.half, r.slot, r.name, r.id]);
const show = (T, id, ref) => all(T, id, ref)[0]?.slice(1);

test('審判の表示：枠とチーム名の両方を出す', () => {
  const T = cup();
  assert.deepEqual(show(T, 'm1', 'S:A2'), ['A2', 'NEOS', 'a2']);
  assert.deepEqual(show(T, 'm1', 'T:b1'), ['B1', '大谷北', 'b1']);
  assert.deepEqual(show(T, 'm1', 'T:x'), ['', '招待', 'x']);
});

test('審判の表示：チームのない枠、自由入力、消えたチーム、審判なし', () => {
  const T = cup();
  assert.deepEqual(show(T, 'm1', 'S:A9'), ['', 'A9', '']);
  assert.deepEqual(show(T, 'm1', '本部'), ['', '本部', '']);
  assert.deepEqual(all(T, 'm1', 'T:none'), []);
  assert.deepEqual(all(T, 'm1', undefined), []);
});

test('審判の表示：同じ文字のグループが複数あるときは、チーム名を決めつけない', () => {
  const T = cup();
  T.groups.gc = { name: 'Aブロック', order: 3 };
  assert.deepEqual(show(T, 'm1', 'S:A1'), ['', 'A1', '']);
  assert.deepEqual(pinReferees({ ...T, matches: { m1: { ...T.matches.m1, ref: 'S:A1' } } }), {});
});

test('審判の表示：この試合の上・下のチーム。決まる前は枠、決まったらチーム名も出す', () => {
  const T = cup();
  assert.deepEqual(show(T, 'm1', 'M:a'), ['A2', 'NEOS', 'a2']);
  assert.deepEqual(show(T, 'k1', 'M:h'), ['', 'Aリーグ 1位', '']);
  assert.deepEqual(show(T, 'k1', 'M:a'), ['', '下のチーム', '']);
  assert.deepEqual(show(T, 'k2', 'M:h'), ['', '試合1の勝者', '']);
  Object.assign(T.matches.m1, { hs: 2, as: 0 });
  assert.deepEqual(show(T, 'k1', 'M:h'), ['Aリーグ 1位', 'VEGA', 'a1']);
});

test('審判の表示：当該は、前半が上（左）のチーム、後半が下（右）のチーム', () => {
  const T = cup();
  assert.deepEqual(all(T, 'm1', '当該'), [['前半', 'A1', 'VEGA', 'a1'], ['後半', 'A2', 'NEOS', 'a2']]);
  assert.deepEqual(all(T, 'k2', '当該'), [['前半', '', '試合1の勝者', ''], ['後半', 'B1', '大谷北', 'b1']]);
  T.matches.k2.h = 'BYE';
  assert.deepEqual(all(T, 'k2', '当該'), [], '不戦勝の試合には審判を出さない');
});

test('審判の選択欄：枠で登録済みのチームは、枠の値のまま選ばれる', () => {
  assert.deepEqual(refereeTeams(cup(), 'S:A2'), [['T:a1', 'A1 VEGA'], ['S:A2', 'A2 NEOS'], ['T:b1', 'B1 大谷北'], ['T:x', '招待']]);
});

test('枠がずれる変更の前に、枠の審判をいまのチームに置き換える', () => {
  const T = cup();
  T.matches.m1.ref = 'S:A2'; T.matches.k1.ref = 'S:B1'; T.matches.k2.ref = '当該';
  assert.deepEqual(pinReferees(T), { 'matches.m1.ref': 'T:a2', 'matches.k1.ref': 'T:b1' });
  assert.deepEqual(pinReferees(T, { m1: true }), { 'matches.k1.ref': 'T:b1' });
});
