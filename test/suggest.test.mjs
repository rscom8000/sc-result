// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { nameKey, pastNames, matchNames, lineAt, isTempName, shownName, briefName, keepTeams, nameLines, toKeep, changedNames, keptCups } from '../js/suggest.js';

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
  for (const none of ['・', 'ない名前']) assert.deepEqual(matchNames(names, none), []);
  for (const blank of ['', ' ']) assert.deepEqual(matchNames(names, blank, ['ＮＥＯＳ']), ['太田南FC', 'FCチベッタ', 'FCアビリスタ']); // 空白なら、すべて出す
  assert.equal(matchNames(Array.from({ length: 20 }, (_, i) => `SC${i}`), 'sc').length, 20);
});

test('チーム名の候補：カーソルがある行だけを取り出す', () => {
  const text = 'VEGA\nNE\n\nFC', line = at => { const { from, to } = lineAt(text, at); return text.slice(from, to); };
  assert.deepEqual([0, 4, 5, 7, 8, 9, 11].map(line), ['VEGA', 'VEGA', 'NE', 'NE', '', 'FC', 'FC']);
  assert.deepEqual(lineAt('', 0), { from: 0, to: 0 });
});

test('仮の名前：表では空白、選択欄では枠の番号だけにする', () => {
  assert.deepEqual(['チームA1', 'チームB12', 'チームA', 'チームA1 FC', '', undefined].map(isTempName), [true, true, false, false, false, false]);
  assert.deepEqual(['チームA1', 'VEGA.jr', '未定'].map(shownName), ['', 'VEGA.jr', '未定']);
  assert.deepEqual(['チームA1', 'A1 チームA1', 'A1 VEGA.jr', 'Aリーグ 1位', undefined].map(briefName), ['A1', 'A1', 'A1 VEGA.jr', 'Aリーグ 1位', '']);
});

test('チーム名の候補：削除するカップ戦から、名前とロゴだけを残す', () => {
  const kept = keepTeams({ start: '2026-12-27', name: '杯', matches: { m: {} }, teams: { a: { name: 'VEGA.jr', g: 'g', logo: 'l1' }, b: { name: 'チームA2', g: 'g' }, c: { name: 'NEOS', color: '#fff' }, d: null } });
  assert.deepEqual(kept, { start: '2026-12-27', teams: { a: { name: 'VEGA.jr', logo: 'l1' }, c: { name: 'NEOS' } } });
  assert.deepEqual(pastNames([kept]), ['NEOS', 'VEGA.jr']);
  assert.deepEqual([undefined, {}, { teams: { a: { name: 'チームA1' } } }].map(keepTeams), [null, null, null]);
});

test('まとめて入力：足りない行は空白のままにし、多すぎるときだけ受け付けない', () => {
  assert.deepEqual(nameLines('', 2), ['', '']);
  assert.deepEqual(nameLines(' VEGA \n\nNEOS\n\n\n', 4), ['VEGA', '', 'NEOS', '']);
  assert.deepEqual(nameLines('VEGA\n\n\nNEOS', 3), ['VEGA', 'NEOS', '']);
  assert.equal(nameLines('A\nB\nC', 2), null);
});

test('チーム名の控え：消す名前・変える前の名前・新しい名前を、すべて残す', () => {
  const T = { start: '2026-12-27', teams: { a: { name: 'VEGA.jr', logo: 'l1' }, b: { name: 'チームA2' }, c: { name: 'NEOS' }, d: { name: '太田南FC' } } }, DEL = Symbol('delete');
  const names = patch => Object.values(changedNames(T, patch)).map(x => x.name).sort();
  assert.deepEqual(names({ 'teams.a': DEL, 'groups.g': DEL, 'matches.m1': DEL }), ['VEGA.jr']); // 削除
  assert.deepEqual(names({ 'teams.c.name': '打鉄FC' }), ['NEOS', '打鉄FC']); // 名前の変更
  assert.deepEqual(names({ 'teams.b.name': '打鉄FC', 'teams.x': { name: 'チームA3' }, 'teams.y': { name: ' 新チーム ' } }), ['打鉄FC', '新チーム']); // 仮の名前は残さない
  assert.deepEqual(names({ 'matches.m1.hs': 3, 'teams.c.color': '#fff', name: '杯' }), []); // チーム名に関係のない変更では、何も書かない
  assert.deepEqual(changedNames(T, { 'teams.d.logo': 'l2' }), { 太田南fc: { name: '太田南FC', start: '2026-12-27', logo: 'l2' } });
  assert.deepEqual(changedNames(undefined, { 'teams.y': { name: 'NEOS' } }), { neos: { name: 'NEOS', start: '' } });
});

test('チーム名の控え：いまのカップ戦の名前と合わせて、新しい順に出す', () => {
  const kept = { ...toKeep([{ name: '昔のFC' }], '2025-05-01'), ...toKeep([{ name: 'VEGA jr' }, { name: 'チームA1' }, null, { name: '・' }], '2026-12-27') };
  assert.deepEqual(Object.keys(kept), ['昔ノfc', 'vegajr']);
  assert.deepEqual(pastNames([cup('2026-06-01', 'NEOS', 'VEGA.jr'), ...keptCups(kept)]), ['VEGA jr', 'NEOS', '昔のFC']);
  assert.deepEqual(keptCups(undefined), []);
});
