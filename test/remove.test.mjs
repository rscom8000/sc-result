// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { referees } from '../js/referee.js';
import { sameTeams, planTeamDeletion } from '../js/remove.js';
import { TEST_TOURNAMENTS } from '../js/testdata.js';

// A は a1 > a2 > a3、B は b1 > b2 > b3 の順。準決勝（A1位×B2位、B1位×A2位）→ 決勝・3位決定戦。5位決定戦は A3位×B3位
const cup = () => {
  const T = {
    win: 3, draw: 1, loss: 0,
    groups: { ga: { name: 'A', order: 1 }, gb: { name: 'B', order: 2 } },
    teams: Object.fromEntries(['a1', 'a2', 'a3', 'b1', 'b2', 'b3'].map((id, i) => [id, { name: `${id}FC`, g: `g${id[0]}`, order: i }])),
    brackets: { k: { name: '決勝T', size: 6, start: 1, order: 1, fmt: 'place' } },
    matches: {},
  };
  for (const g of 'ab') for (const [x, y] of [[1, 2], [1, 3], [2, 3]]) T.matches[`${g}${x}${y}`] = { k: 'g', g: `g${g}`, h: `T:${g}${x}`, a: `T:${g}${y}`, hs: 2, as: 0, ref: 'S:A3' };
  const k = (no, h, a, pw) => { T.matches[`k${no}`] = { k: 'b', b: 'k', no, h, a, ...(pw ? { pw, pl: pw + 1 } : {}) }; };
  k(1, 'G:ga:1', 'G:gb:2'); k(2, 'G:gb:1', 'G:ga:2'); k(3, 'G:ga:3', 'G:gb:3', 5); k(4, 'L:k1', 'L:k2', 3); k(5, 'W:k1', 'W:k2', 1);
  return T;
};
const score = (T, id, hs, as) => Object.assign(T.matches[id], { hs, as });
const apply = (T, patch) => {
  const X = structuredClone(T), all = Object.keys(patch);
  // Firestore は、消す試合とその項目のような、重なった場所への書き込みを受け付けない
  assert.deepEqual(all.filter(k => all.some(x => k.startsWith(`${x}.`))), []);
  for (const [path, v] of Object.entries(patch)) {
    const keys = path.split('.'), last = keys.pop(), at = keys.reduce((o, k) => o[k], X);
    assert.ok(at, `${path} の親がない（消した試合やチームに書き込んでいる）`);
    if (v === null) delete at[last]; else at[last] = v;
  }
  return X;
};
const remove = (T, id) => { const ids = sameTeams(T, id); return { ids, ...planTeamDeletion(T, ids), X: apply(T, planTeamDeletion(T, ids).patch) }; };
// カップ戦のどこかに、チーム（id か名前）が残っていないか
const traces = (T, ids, name) => {
  const R = L.resolver(T), out = [];
  if (JSON.stringify(T).includes(name)) out.push('データに名前');
  for (const id of ids) if (JSON.stringify(T).includes(id)) out.push('データにid');
  for (const g of L.list(T.groups)) if (R.table(g.id).rows.some(r => ids.includes(r.id))) out.push('順位表');
  for (const m of L.list(T.matches)) {
    if ([m.h, m.a].some(x => ids.includes(R.side(x).id))) out.push(`対戦 ${m.id}`);
    if (referees(T, R, m).some(r => ids.includes(r.id) || r.name === name)) out.push(`審判 ${m.id}`);
  }
  if (L.finalRanks(T, R).some(r => ids.includes(r.id))) out.push('最終順位');
  return out;
};
const finals = T => L.finalRanks(T).map(r => `${r.rank}${r.id ?? '未定'}`).join(' ');
const pair = (T, id) => { const R = L.resolver(T), m = T.matches[id]; return [R.side(m.h).id, R.side(m.a).id, m.hs, m.as]; };

test('チームの削除：決勝が始まる前なら、予選の順位が繰り上がる', () => {
  const T = cup(), { X, matches, walkovers } = remove(T, 'a1');
  assert.deepEqual(traces(X, ['a1'], 'a1FC'), []);
  assert.deepEqual([matches.sort(), walkovers], [['a12', 'a13'], 0]);
  assert.deepEqual(L.resolver(X).table('ga').rows.map(r => [r.id, r.pts]), [['a2', 3], ['a3', 0]]);
  assert.deepEqual([pair(X, 'k1')[0], pair(X, 'k2')[1], X.matches.k3.h], ['a2', 'a3', 'G:ga:3']);
});

test('チームの削除：決勝の後でも、消したチームの得点が別のチームに付かず、ほかのチームの結果は変わらない', () => {
  const T = cup();
  score(T, 'k1', 3, 0); score(T, 'k2', 1, 0); score(T, 'k3', 0, 2); score(T, 'k4', 0, 1); score(T, 'k5', 2, 1);
  assert.equal(finals(T), '1a1 2b1 3a2 4b2 5b3 6a3');
  const one = remove(T, 'a1').X; // 優勝したチーム
  assert.deepEqual(traces(one, ['a1'], 'a1FC'), []);
  assert.deepEqual([pair(one, 'k2'), pair(one, 'k3'), pair(one, 'k4')], [['b1', 'a2', 1, 0], ['a3', 'b3', 0, 2], ['b2', 'a2', 0, 1]]);
  assert.equal(finals(one), '1b1 3a2 4b2 5b3 6a3');
  const last = remove(T, 'b3').X; // 5位のチーム
  assert.deepEqual(traces(last, ['b3'], 'b3FC'), []);
  assert.equal(finals(last), '1a1 2b1 3a2 4b2 5a3');
  const two = remove(T, 'b1').X; // 準優勝のチーム
  assert.deepEqual(traces(two, ['b1'], 'b1FC'), []);
  assert.equal(finals(two), '1a1 3a2 4b2 5b3 6a3');
});

test('チームの削除：決勝の途中なら、まだの試合の枠は未定になり、別のチームは繰り上がらない', () => {
  const T = cup();
  score(T, 'k3', 0, 2);
  const { X, walkovers } = remove(T, 'a1');
  assert.equal(walkovers, 0);
  assert.deepEqual(traces(X, ['a1'], 'a1FC'), []);
  assert.deepEqual([X.matches.k1.h, pair(X, 'k2')[1], pair(X, 'k3')], ['', 'a2', ['a3', 'b3', 0, 2]]);
});

test('チームの削除：直接選んだ対戦と審判（枠・当該・直接入力）からも消す', () => {
  const T = cup();
  Object.assign(T.matches.k1, { h: 'T:a3', ref: '当該' });
  T.matches.b12.ref = 'T:a3'; T.matches.b13.ref = 'a3 ＦＣ'; T.matches.b23.ref = '本部'; T.matches.a12.ref = 'S:A2';
  const { X } = remove(T, 'a3');
  assert.deepEqual(traces(X, ['a3'], 'a3FC'), []);
  assert.deepEqual([X.matches.k1.h, X.matches.k1.ref, X.matches.b12.ref, X.matches.b13.ref, X.matches.b23.ref, X.matches.a12.ref], ['', '当該', undefined, undefined, '本部', 'T:a2']);
});

test('チームの削除：同じ名前で二重に登録されていれば、まとめて消す。仮の名前の枠は1つだけ', () => {
  const T = cup();
  T.teams.dup = { name: 'Ａ１ fc', g: '', order: 9 };
  Object.assign(T.teams, { t1: { name: 'チームA4', g: 'ga', order: 10 }, t2: { name: 'チームA4', g: 'gb', order: 11 } });
  const { ids, X } = remove(T, 'a1');
  assert.deepEqual(ids.sort(), ['a1', 'dup']);
  assert.deepEqual([...traces(X, ids, 'a1FC'), ...traces(X, ids, 'Ａ１ fc')], []);
  assert.deepEqual(sameTeams(T, 't1'), ['t1']);
});

test('チームの削除：テスト用のカップ戦のどのチームを消しても、どこにも残らず、ほかのチームの終わった決勝はそのまま', () => {
  let n = 0;
  for (const key of ['refre', 'quad']) for (const done of [false, true]) {
    const T = L.cleanCup(structuredClone(TEST_TOURNAMENTS[key]));
    // 予選も決勝も、順番に結果を入れる
    let i = 0;
    for (const m of L.list(T.matches).filter(m => m.k === 'g' || done)) { i++; Object.assign(T.matches[m.id], { hs: (i * 7) % 5 + (m.k === 'b' ? 6 : 0), as: (i * 3) % 6 }); }
    const R = L.resolver(T);
    for (const t of L.list(T.teams)) {
      const { ids, X } = remove(T, t.id), R2 = L.resolver(X);
      assert.deepEqual(traces(X, ids, t.name), [], `${key} ${t.name}`);
      for (const m of L.list(T.matches).filter(m => m.k === 'b' && L.played(m))) {
        const was = [R.side(m.h).id, R.side(m.a).id];
        if (!was.some(id => ids.includes(id))) assert.deepEqual(pair(X, m.id), [...was, m.hs, m.as], `${key} ${t.name} ${m.id}`);
        else assert.equal(X.matches[m.id].hs, undefined);
      }
      assert.ok(R2.table(L.list(X.groups)[0].id).rows.length);
      n++;
    }
  }
  assert.equal(n, 52);
});
