// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

test('モード切り替え：編集者だけが切り替えられる', () => {
  assert.equal(L.canSwitchMode(true), true);
  assert.equal(L.canSwitchMode(false), false);
  assert.equal(L.canSwitchMode(undefined), false);
});

test('モード切り替え：同じカップ戦・同じタブのままモードだけ変わる', () => {
  assert.equal(L.switchModeHash('#refre/league'), '#v/refre/league');
  assert.equal(L.switchModeHash('#v/refre/league'), '#refre/league');
  assert.equal(L.switchModeHash('#quad/cup'), '#v/quad/cup');
  assert.equal(L.switchModeHash('#v/quad'), '#quad/games');
  assert.equal(L.switchModeHash(''), '#v');
  assert.equal(L.switchModeHash('#v'), '#');
});

test('モード切り替え：閲覧モードでは編集者でも編集できない', () => {
  assert.equal(L.canEditInMode(true, true), false);
});
