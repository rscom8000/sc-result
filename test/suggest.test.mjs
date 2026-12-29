// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nameKey, isTempName, shownName, briefName, keepTeams, toKeep, changedNames, keptCups } from '../js/suggest.js';

test('チーム名：書き方の違いをそろえて比べる', () => {
  for (const [a, b] of [['ＶＥＧＡ．ｊｒ', 'vega jr'], ['ちべった', 'チベッタ'], ['ﾘﾌﾚ', 'りふれ'], ['FC・アビリスタ', 'fc アビリスタ']]) assert.equal(nameKey(a), nameKey(b));
  assert.notEqual(nameKey('リフレ A'), nameKey('リフレ B'));
  assert.equal(nameKey(undefined), '');
});

test('仮の名前：表では空白、選択欄では枠の番号だけにする', () => {
  assert.deepEqual(['チームA1', 'チームB12', 'チームA', 'チームA1 FC', '', undefined].map(isTempName), [true, true, false, false, false, false]);
  assert.deepEqual(['チームA1', 'VEGA.jr', '未定'].map(shownName), ['', 'VEGA.jr', '未定']);
  assert.deepEqual(['チームA1', 'A1 チームA1', 'A1 VEGA.jr', 'Aリーグ 1位', undefined].map(briefName), ['A1', 'A1', 'A1 VEGA.jr', 'Aリーグ 1位', '']);
});

test('チーム名の控え：削除するカップ戦から、名前とロゴだけを残す', () => {
  const kept = keepTeams({ start: '2026-12-27', name: '杯', matches: { m: {} }, teams: { a: { name: 'VEGA.jr', g: 'g', logo: 'l1' }, b: { name: 'チームA2', g: 'g' }, c: { name: 'NEOS', color: '#fff' }, d: null } });
  assert.deepEqual(kept, { start: '2026-12-27', teams: { a: { name: 'VEGA.jr', logo: 'l1' }, c: { name: 'NEOS' } } });
  assert.deepEqual([undefined, {}, { teams: { a: { name: 'チームA1' } } }].map(keepTeams), [null, null, null]);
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

test('チーム名の控え：仮の名前や空の名前は残さず、カップ戦の形に戻せる', () => {
  const kept = toKeep([{ name: 'VEGA jr' }, { name: '昔のFC', logo: 'l1' }, { name: 'チームA1' }, null, { name: '・' }], '2026-12-27');
  assert.deepEqual(Object.keys(kept), ['vegajr', '昔ノfc']);
  assert.deepEqual(keptCups(kept), [{ start: '2026-12-27', teams: { t: { name: 'VEGA jr', logo: undefined } } }, { start: '2026-12-27', teams: { t: { name: '昔のFC', logo: 'l1' } } }]);
  assert.deepEqual(keptCups(undefined), []);
});

test('チーム名の候補は、どの画面にも出さない', () => {
  const read = f => readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
  for (const f of ['app.js', 'suggest.js', 'store.js', 'board.js']) assert.doesNotMatch(read(f), /wireSuggest|data-suggest|matchNames|role=.?listbox|<datalist/, f);
  assert.doesNotMatch(read('app.js'), /<input[^>]* list=|autocomplete="on"/);
  // チーム名の入力欄は、ブラウザーの入力履歴も出さない
  for (const [line] of read('app.js').matchAll(/.*data-name'\).*/g)) assert.match(line, /autocomplete="off"/);
});
