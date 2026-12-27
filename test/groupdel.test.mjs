// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

// A・B・C の3グループ。Aに a1,a2 / Bに b1,b2 / Cに c1 / グループなし u1
function cup() {
  return {
    groups: { ga: { name: 'Aグループ', order: 1 }, gb: { name: 'Bグループ', order: 2 }, gc: { name: 'Cグループ', order: 3 } },
    teams: {
      a1: { name: 'A1', g: 'ga', order: 1 }, a2: { name: 'A2', g: 'ga', order: 2 },
      b1: { name: 'B1', g: 'gb', order: 3 }, b2: { name: 'B2', g: 'gb', order: 4 },
      c1: { name: 'C1', g: 'gc', order: 5 }, u1: { name: 'U1', g: '', order: 6 },
    },
    brackets: { bk: { name: '決勝トーナメント', size: 4, order: 1 } },
    matches: {
      ma: { k: 'g', g: 'ga', h: 'T:a1', a: 'T:a2', hs: 1, as: 0, ref: 'T:b1' },
      mb: { k: 'g', g: 'gb', h: 'T:b1', a: 'T:b2', ref: 'T:a1' },
      mc: { k: 'g', g: 'gc', h: 'T:c1', a: 'T:u1' },
      k1: { k: 'b', b: 'bk', r: 0, i: 0, no: 1, h: 'G:ga:1', a: 'T:b1', ref: 'T:a2' },
      k2: { k: 'b', b: 'bk', r: 0, i: 1, no: 2, h: 'T:a1', a: 'G:gb:2', ref: 'S:A1' },
      k3: { k: 'b', b: 'bk', r: 1, i: 0, no: 3, h: 'W:k1', a: 'W:k2', ref: 'S:B2' },
    },
  };
}

// patch を手元のデータに適用する（null は削除）
function apply(T, patch) {
  const X = structuredClone(T);
  for (const [path, v] of Object.entries(patch)) {
    const keys = path.split('.'), last = keys.pop();
    const at = keys.reduce((o, k) => o[k] ??= {}, X);
    if (v === null) delete at[last]; else at[last] = v;
  }
  return X;
}
const touchesDropped = plan => Object.keys(plan.patch).filter(k => plan.matches.some(id => k.startsWith('matches.' + id + '.')));

test('グループ削除：グループと中のチーム、そのリーグ戦を削除する', () => {
  const T = cup(), plan = L.planGroupDeletion(T, 'ga');
  assert.deepEqual(plan.teams, ['a1', 'a2']);
  assert.deepEqual([...plan.matches].sort(), ['ma']);
  const X = apply(T, plan.patch);
  assert.deepEqual(Object.keys(X.groups).sort(), ['gb', 'gc']);
  assert.deepEqual(Object.keys(X.teams).sort(), ['b1', 'b2', 'c1', 'u1']);
  assert.equal(X.matches.ma, undefined);
});

test('グループ削除：ほかのグループとグループなしのチームは変わらない', () => {
  const T = cup(), X = apply(T, L.planGroupDeletion(T, 'ga').patch);
  for (const id of ['b1', 'b2', 'c1', 'u1']) assert.deepEqual(X.teams[id], T.teams[id]);
  assert.deepEqual(X.groups.gb, T.groups.gb);
  assert.deepEqual(X.groups.gc, T.groups.gc);
  assert.deepEqual(X.matches.mc, T.matches.mc);
});

test('グループ削除：残る試合の T:チーム の枠と審判、G:グループ の枠を片付ける', () => {
  const T = cup(), X = apply(T, L.planGroupDeletion(T, 'ga').patch);
  assert.equal(X.matches.k1.h, '');          // G:ga:1
  assert.equal(X.matches.k1.a, 'T:b1');
  assert.equal(X.matches.k1.ref, undefined); // 審判 T:a2
  assert.equal(X.matches.k2.h, '');          // T:a1
  assert.equal(X.matches.k2.a, 'G:gb:2');
  assert.equal(X.matches.mb.ref, undefined); // ほかのグループのリーグ戦の審判 T:a1
  assert.equal(X.matches.mb.h, 'T:b1');
  assert.equal(X.matches.k3.h, 'W:k1');
});

test('グループ削除：削除する試合には項目の変更を書かない', () => {
  const T = cup();
  T.matches.mx = { k: 'g', g: 'gb', h: 'T:a2', a: 'T:b2', ref: 'T:a1' }; // 別グループ扱いだが A のチームが出る
  const plan = L.planGroupDeletion(T, 'ga');
  assert.ok(plan.matches.includes('mx'));
  assert.deepEqual(touchesDropped(plan), []);
  for (const id of plan.matches) assert.equal(plan.patch['matches.' + id], null);
});

test('グループ削除：文字つきのグループ名なら、消したグループの審判の枠 S: だけ外す', () => {
  const T = cup(), plan = L.planGroupDeletion(T, 'ga'), X = apply(T, plan.patch);
  assert.equal(X.matches.k2.ref, undefined); // S:A1 は Aグループのもの
  assert.equal(X.matches.k3.ref, 'S:B2');    // S:B2 は Bグループのまま
  assert.deepEqual(plan.ambiguousSlots, []);
});

test('グループ削除：名前に英字がないグループは並び順で文字が決まるので、ずれる枠も外す', () => {
  const T = cup();
  T.groups = { ga: { name: 'あお', order: 1 }, gb: { name: 'きいろ', order: 2 }, gc: { name: 'みどり', order: 3 } };
  // 削除前: あお=A, きいろ=B, みどり=C。あお を消すと きいろ=A, みどり=B にずれる
  const X = apply(T, L.planGroupDeletion(T, 'ga').patch);
  assert.equal(X.matches.k2.ref, undefined);
  assert.equal(X.matches.k3.ref, undefined);
});

test('グループ削除：同じ文字のグループが複数あるときは審判の枠を残し、ambiguousSlots で知らせる', () => {
  const T = cup();
  T.groups.gc.name = 'Aチーム交流';
  const plan = L.planGroupDeletion(T, 'ga'), X = apply(T, plan.patch);
  assert.equal(X.matches.k2.ref, 'S:A1');
  assert.deepEqual(plan.ambiguousSlots, ['A']);
});

test('グループ削除：チームも試合もないグループはグループだけ消す', () => {
  const T = cup();
  T.groups.gd = { name: 'Dグループ', order: 4 };
  const plan = L.planGroupDeletion(T, 'gd');
  assert.deepEqual(plan.patch, { 'groups.gd': null });
  assert.deepEqual([plan.teams, plan.matches], [[], []]);
});

test('グループ削除：ないグループなら何もしない', () => {
  assert.deepEqual(L.planGroupDeletion(cup(), 'zz').patch, {});
});

test('グループ削除：元のデータは書き換えない', () => {
  const T = cup(), before = structuredClone(T);
  L.planGroupDeletion(T, 'ga');
  assert.deepEqual(T, before);
});
