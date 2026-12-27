// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_TOURNAMENTS, planSampleReplacement } from '../js/testdata.js';

test('見本の入れ替え：見本が2件あれば、テスト用2件を登録して見本2件を削除する', () => {
  const p = planSampleReplacement({ cl8dvs1: {}, cziu2rk: {} });
  assert.equal(p.show, true);
  assert.deepEqual(p.create, [{ id: 'crefre1', key: 'refre' }, { id: 'crefre2', key: 'quad' }]);
  assert.deepEqual(p.remove, ['cl8dvs1', 'cziu2rk']);
  assert.deepEqual(Object.keys(TEST_TOURNAMENTS), ['refre', 'quad']);
});

test('見本の入れ替え：見本が1件だけでも表示し、その1件だけ削除する', () => {
  const p = planSampleReplacement({ cziu2rk: {}, other: {} });
  assert.equal(p.show, true);
  assert.deepEqual(p.remove, ['cziu2rk']);
});

test('見本の入れ替え：途中で止まって再実行しても、登録済みのテスト用カップ戦は上書きしない', () => {
  const p = planSampleReplacement({ cl8dvs1: {}, crefre1: {} });
  assert.deepEqual(p.create, [{ id: 'crefre2', key: 'quad' }]);
  assert.deepEqual(p.remove, ['cl8dvs1']);
});

test('見本の入れ替え：見本がなければ何もしない', () => {
  assert.deepEqual(planSampleReplacement({ crefre1: {}, crefre2: {} }), { show: false, create: [], remove: [] });
  assert.deepEqual(planSampleReplacement(null), { show: false, create: [], remove: [] });
});
