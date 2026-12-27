// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { TEST_TOURNAMENTS } from '../js/testdata.js';

test('試合形式：未設定なら null', () => {
  assert.deepEqual(L.parsePlayFormat('', '20', '3'), { value: null });
  assert.deepEqual(L.parsePlayFormat(undefined, undefined, undefined), { value: null });
});

test('試合形式：1本と前後半を読み取り、表示する', () => {
  assert.deepEqual(L.parsePlayFormat('one', '20', ''), { value: { kind: 'one', min: 20 } });
  assert.deepEqual(L.parsePlayFormat('half', '15', '3'), { value: { kind: 'half', min: 15, brk: 3 } });
  assert.deepEqual(L.parsePlayFormat('half', '12', '3'), { value: { kind: 'half', min: 12, brk: 3 } });
  assert.equal(L.playFormatLabel({ kind: 'one', min: 20 }), '20分1本');
  assert.equal(L.playFormatLabel({ kind: 'half', min: 15, brk: 3 }), '15分ハーフ（休憩3分）');
  assert.equal(L.playFormatLabel(undefined), '');
  assert.equal(L.playFormatLabel({ kind: 'other' }), '');
});

test('試合形式：分数の入力を確かめる', () => {
  for (const bad of ['', '0', '-5', '1.5', 'abc', '121', '１０']) assert.ok(L.parsePlayFormat('one', bad, '').error, bad);
  assert.ok(L.parsePlayFormat('half', '15', '').error);
  assert.ok(L.parsePlayFormat('half', '15', '61').error);
  assert.ok(L.parsePlayFormat('twice', '15', '3').error);
  assert.deepEqual(L.parsePlayFormat('half', '15', '0'), { value: { kind: 'half', min: 15, brk: 0 } });
  assert.deepEqual(L.parsePlayFormat('one', '18', ''), { value: { kind: 'one', min: 18 } });
});

test('ルール備考：改行を残し、500文字まで', () => {
  assert.deepEqual(L.parseRules('引き分けPK（3名）\r\n得失点差で決定  '), { value: '引き分けPK（3名）\n得失点差で決定' });
  assert.deepEqual(L.parseRules(undefined), { value: '' });
  assert.equal(L.parseRules('あ'.repeat(500)).value.length, 500);
  assert.ok(L.parseRules('あ'.repeat(501)).error);
});

test('試合形式とルール備考は順位の計算に影響しない', () => {
  const T = structuredClone(TEST_TOURNAMENTS.quad);
  const before = L.list(T.groups).map(g => L.standings(T, g.id));
  T.leaguePlay = { kind: 'one', min: 20 };
  T.leagueRules = '引き分けPK（3名）';
  const after = L.list(T.groups).map(g => L.standings(T, g.id));
  assert.deepEqual(after, before);
});

test('試合形式：新しく作るときの初期値は15分ハーフ（休憩3分）', () => {
  assert.deepEqual({ ...L.DEFAULT_PLAY_FORMAT }, { kind: 'half', min: 15, brk: 3 });
  assert.equal(L.playFormatLabel(L.DEFAULT_PLAY_FORMAT), '15分ハーフ（休憩3分）');
  assert.deepEqual(L.parsePlayFormat(L.DEFAULT_PLAY_FORMAT.kind, String(L.DEFAULT_PLAY_FORMAT.min), String(L.DEFAULT_PLAY_FORMAT.brk)).value, { ...L.DEFAULT_PLAY_FORMAT });
});
