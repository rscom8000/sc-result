// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { nameKey, pastNames, matchNames, lineAt } from '../js/suggest.js';

const cup = (start, ...names) => ({ start, teams: Object.fromEntries(names.map((name, i) => [`t${i}`, { name }])) });

test('チーム名の候補：書き方の違いをそろえて比べる', () => {
  for (const [a, b] of [['ＶＥＧＡ．ｊｒ', 'vega jr'], ['ちべった', 'チベッタ'], ['ﾘﾌﾚ', 'りふれ'], ['FC・アビリスタ', 'fc アビリスタ']]) assert.equal(nameKey(a), nameKey(b));
  assert.notEqual(nameKey('リフレ A'), nameKey('リフレ B'));
  assert.equal(nameKey(undefined), '');
});

test('チーム名の候補：新しいカップ戦の順に集め、同じ名前と仮の名前を除く', () => {
  const cups = [cup('2025-05-01', 'VEGA jr', '太田南FC'), cup('2026-12-27', 'リフレ B', 'リフレ A', 'VEGA.jr', 'チームA1', '')];
  assert.deepEqual(pastNames(cups), ['VEGA.jr', 'リフレ A', 'リフレ B', '太田南FC']);
});

test('チーム名の候補：こわれたデータがあっても止まらない', () => {
  assert.deepEqual(pastNames([null, {}, { start: 5, teams: { a: null, b: { name: 3 }, c: { name: 'NEOS' } } }]), ['NEOS']);
  assert.deepEqual(pastNames([]), []);
});

test('チーム名の候補：入力で始まる名前が先で、使っている名前と入力済みの名前は出さない', () => {
  const names = ['太田南FC', 'FCチベッタ', 'FCアビリスタ', 'NEOS'];
  assert.deepEqual(matchNames(names, 'ｆｃ'), ['FCチベッタ', 'FCアビリスタ', '太田南FC']);
  assert.deepEqual(matchNames(names, 'fc', ['fc ちべった']), ['FCアビリスタ', '太田南FC']);
  assert.deepEqual(matchNames(names, 'NEOS'), []);
  assert.deepEqual(matchNames(names, 'neos'), ['NEOS']);
  for (const none of ['', ' ', '・', 'ない名前']) assert.deepEqual(matchNames(names, none), []);
  assert.equal(matchNames(Array.from({ length: 20 }, (_, i) => `SC${i}`), 'sc').length, 5);
});

test('チーム名の候補：カーソルがある行だけを取り出す', () => {
  const text = 'VEGA\nNE\n\nFC', line = at => { const { from, to } = lineAt(text, at); return text.slice(from, to); };
  assert.deepEqual([0, 4, 5, 7, 8, 9, 11].map(line), ['VEGA', 'VEGA', 'NE', 'NE', '', 'FC', 'FC']);
  assert.deepEqual(lineAt('', 0), { from: 0, to: 0 });
});
