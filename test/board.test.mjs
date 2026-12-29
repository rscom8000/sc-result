// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { planLeague } from '../js/plan.js';
import { boardOf, arrangeTeams, applyPatch, joinPatches, planBoard, shuffleBoard, clashes } from '../js/board.js';
import { TEST_TOURNAMENTS } from '../js/testdata.js';

const D = '2026-12-27';
// 変更を当てる。null は「消す」。親と子を同時に変える保存は Firestore でエラーになるので、ここでも確かめる
function change(T, patch) {
  const X = structuredClone(T), paths = Object.keys(patch);
  for (const a of paths) assert.ok(!paths.some(b => b.startsWith(`${a}.`)), a);
  for (const [path, v] of Object.entries(patch)) {
    const keys = path.split('.'), last = keys.pop(), at = keys.reduce((o, k) => o[k], X);
    if (v === null) delete at[last]; else at[last] = v;
  }
  return X;
}
const league = sizes => { const T = { start: D, end: D, groups: {}, teams: {}, brackets: {}, matches: {} }; return change({ ...T, schedule: {} }, planLeague(T, { sizes, courts: 2, start: '09:00', minutes: 20, gap: 5 }).patch); };
const slotsOf = T => boardOf(T).groups.flatMap(g => g.slots);
const put = (slots, name, id) => { slots.find(s => s.name === name).now = id; };
const names = T => Object.fromEntries(slotsOf(T).map(s => [s.name, T.teams[s.was].name]));
const places = T => L.list(T.matches).map(m => [m.id, m.date, m.time, m.court]);
// どのリーグも総当たりがそろい、いないチームを指す試合がない
function sound(T) {
  for (const g of L.list(T.groups)) {
    const n = L.list(T.teams).filter(t => t.g === g.id).length;
    assert.deepEqual([L.missingPairs(T, g.id).length, L.groupMatches(T, g.id).length], [0, n * (n - 1) / 2]);
  }
  for (const m of L.list(T.matches)) for (const r of [m.h, m.a, m.ref || '']) if (r.startsWith('T:')) assert.ok(T.teams[r.slice(2)], r);
}

test('組み合わせ：仮の名前の枠は空きになり、チームは枠とグループなしに分かれる', () => {
  const T = league([3, 2]);
  T.teams.x = { name: 'VEGA', g: '', order: 1 };
  const b = boardOf(T);
  assert.deepEqual(b.groups.map(g => g.slots.map(s => `${s.name}${s.now}`)), [['A1', 'A2', 'A3'], ['B1', 'B2']]);
  assert.deepEqual(Object.keys(b.items), ['x']);
  assert.deepEqual(arrangeTeams(T, slotsOf(T)), { patch: {}, lost: 0 });
});

test('組み合わせ：置いたチームは、空きの枠の対戦を引き継ぐ', () => {
  const T = league([3, 3]), s = slotsOf(T), a1 = s[0].was, b2 = s[4].was;
  T.teams.x = { name: 'VEGA', g: '', color: '#111111', order: 1 };
  T.teams.new = { name: 'NEOS', g: '', color: '#222222', order: 2 };
  T.brackets.b = { name: '決勝', fmt: 'place' };
  T.matches.f = { k: 'b', b: 'b', no: 1, h: `T:${b2}`, a: '', ref: 'S:A1' };
  put(s, 'A1', 'new');
  put(s, 'B2', 'x');
  const r = arrangeTeams(T, s), X = change(T, r.patch);
  sound(X);
  assert.deepEqual([r.lost, X.teams[a1], X.teams[b2]], [0, undefined, undefined]);
  assert.deepEqual(names(X), { A1: 'NEOS', A2: 'チームA2', A3: 'チームA3', B1: 'チームB1', B2: 'VEGA', B3: 'チームB3' });
  assert.deepEqual(places(X), places(T));
  assert.deepEqual([X.matches.f.h, X.matches.f.ref], ['T:x', 'S:A1']);
});

test('組み合わせ：3チームを回しても、枠から外しても、総当たりと時刻は崩れない', () => {
  const T = TEST_TOURNAMENTS.quad, s = slotsOf(T), at = n => s.find(x => x.name === n), was = Object.fromEntries(s.map(x => [x.name, x.was]));
  put(s, 'A1', was.B1); put(s, 'B1', was.C1); put(s, 'C1', was.A1); put(s, 'D2', '');
  const X = change(T, arrangeTeams(T, s).patch), n = names(X);
  sound(X);
  assert.deepEqual([n.A1, n.B1, n.C1, n.D2].map((x, i) => x === [T.teams[was.B1], T.teams[was.C1], T.teams[was.A1], { name: 'チームD2' }][i].name), [true, true, true, true]);
  assert.equal(X.teams[was.D2].g, '');
  assert.equal(n.A2, T.teams[at('A2').was].name);
  assert.deepEqual(places(X), places(T));
});

test('組み合わせ：相手が変わる試合の結果だけ消し、直接対決と仮の名前のチームの結果は残す', () => {
  const T = league([3]), s = slotsOf(T);
  for (const [i, x] of s.entries()) if (i < 2) T.teams[x.was].name = `チーム名${i}`;
  for (const m of L.list(T.matches)) Object.assign(T.matches[m.id], { hs: 2, as: 1 });
  const [a, b] = boardOf(T).groups[0].slots.map(x => x.was), t = slotsOf(T);
  put(t, 'A1', b); put(t, 'A2', a);
  const r = arrangeTeams(T, t);
  assert.equal(r.lost, 2);
  assert.equal(L.list(change(T, r.patch).matches).filter(L.played).length, 1);
  const u = slotsOf(T);
  T.teams.x = { name: 'VEGA', g: '', order: 1 };
  put(u, 'A3', 'x');
  const q = arrangeTeams(T, u), X = change(T, q.patch);
  sound(X);
  assert.deepEqual([q.lost, L.list(X.matches).filter(L.played).length], [0, 3]);
});

test('組み合わせ：枠で決めた審判は、予選では枠のまま、決勝では今のチームのままにする', () => {
  const T = structuredClone(TEST_TOURNAMENTS.quad), s = slotsOf(T), [a, b] = [s[0].was, s[1].was];
  const g = L.list(T.matches).find(m => m.k === 'g').id, f = L.list(T.matches).find(m => m.k === 'b').id;
  T.matches[g].ref = T.matches[f].ref = 'S:A1';
  s[0].now = b; s[1].now = a;
  const X = change(T, arrangeTeams(T, s).patch);
  assert.deepEqual([X.matches[g].ref, X.matches[f].ref], ['S:A1', `T:${a}`]);
});

// 画面の rows（置いたチームのid。空きは ''）
const rowsOf = T => boardOf(T).groups.map(g => g.slots.map(s => s.now));
const cup = n => ({ start: D, end: D, groups: {}, brackets: {}, matches: {}, teams: Object.fromEntries(Array.from({ length: n }, (_, i) => [`t${i}`, { name: `クラブ${i}`, g: '', color: '#112233', order: i }])) });

test('1つの画面：チームだけのカップ戦に、グループと枠を作って置く', () => {
  const T = cup(7), r = planBoard(T, [['t3', 't0', 't1', ''], ['t2', '', 't6']]), X = change(T, r.patch);
  assert.deepEqual(L.groupLetters(X).map(g => [g.name, g.n]), [['Aグループ', 4], ['Bグループ', 3]]);
  assert.deepEqual(names(X), { A1: 'クラブ3', A2: 'クラブ0', A3: 'クラブ1', A4: 'チームA4', B1: 'クラブ2', B2: 'チームB2', B3: 'クラブ6' });
  assert.deepEqual([X.teams.t4.g, X.teams.t5.g, L.list(X.teams).length], ['', '', 9]);
  // 置いたチームの分の仮の名前のチームは、作ってから消すのではなく、はじめから保存しない
  assert.equal(Object.entries(r.patch).filter(([k, v]) => v === null).length, 0);
});

test('1つの画面：何も変えなければ、変更はない', () => {
  for (const T of Object.values(TEST_TOURNAMENTS)) assert.deepEqual(change(T, planBoard(T, rowsOf(T)).patch), T);
});

test('1つの画面：枠を減らすと、いたチームは残り、その枠の対戦だけがなくなる', () => {
  const T = structuredClone(TEST_TOURNAMENTS.quad), rows = rowsOf(T), out = rows[0].pop(), before = L.list(T.matches).filter(m => m.k === 'g').length;
  const r = planBoard(T, rows), X = change(T, r.patch);
  sound(X);
  assert.deepEqual([X.teams[out].g, r.games, before - L.list(X.matches).filter(m => m.k === 'g').length], ['', 3, 3]);
  assert.match(planBoard(T, rows.slice(0, 3)).error, /減らせません/);
  // 対戦を作る前なら、グループごと減らせる
  const Y = change(cup(4), planBoard(cup(4), [['t0', 't1'], ['t2', 't3']]).patch), Z = change(Y, planBoard(Y, [['t0', 't1', 't2']]).patch);
  assert.deepEqual([L.list(Z.groups).length, Object.values(names(Z)), Z.teams.t3.g, L.list(Z.teams).length], [1, ['クラブ0', 'クラブ1', 'クラブ2'], '', 4]);
});

test('1つの画面：でたらめに置き直しても、画面のとおりになり、チームは減らず、対戦も崩れない', () => {
  let seed = 7;
  const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 150; i++) {
    const T = structuredClone(i % 3 ? TEST_TOURNAMENTS[i % 2 ? 'quad' : 'refre'] : change(cup(9), planBoard(cup(9), [['t0', 't1', ''], ['t2', '', 't4', 't5']]).patch));
    for (const k of ['x', 'y']) T.teams[k] = { name: `追加${k}`, g: '', color: '#333333', order: 5 };
    const real = Object.keys(boardOf(T).items), all = [...real].sort(() => rnd(3) - 1), old = rowsOf(T);
    const rows = old.map(r => Array.from({ length: Math.max(2, r.length + rnd(3) - 1) }, () => (rnd(5) ? all.pop() : '') || ''));
    const r = planBoard(T, rows), X = change(T, r.patch);
    assert.deepEqual(rowsOf(X), rows);
    assert.deepEqual(Object.keys(boardOf(X).items).sort(), real.sort());
    for (const m of L.list(X.matches)) for (const ref of [m.h, m.a, m.ref || '']) if (ref.startsWith('T:')) assert.ok(X.teams[ref.slice(2)], ref);
    for (const m of L.list(X.matches)) if (m.k === 'g') assert.ok([m.h, m.a].every(ref => X.teams[ref.slice(2)].g === m.g));
    for (const [j, g] of L.list(X.groups).entries()) if (L.groupMatches(X, g.id).length) assert.ok(L.missingPairs(X, g.id).length === 0 || rows[j].length > old[j].length);
  }
});

test('変更をまとめる：親と子が重ならず、続けて行ったときと同じになる', () => {
  const T = { teams: { a: { name: 'A' }, b: { name: 'B', g: 'x' } } };
  const a = { 'teams.n': { name: '仮', g: 'x' }, 'teams.m': { name: '仮2' }, 'teams.b.g': '' }, b = { 'teams.n.name': '本', 'teams.n.g': null, 'teams.m': null, 'teams.b': null, 'teams.a.name': 'Z' };
  const p = joinPatches(T, a, b);
  assert.deepEqual(p, { 'teams.n': { name: '本' }, 'teams.b': null, 'teams.a.name': 'Z' });
  assert.deepEqual(change(T, p), applyPatch(applyPatch(T, a), b));
});

// 決まった順の乱数
const dice = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const empty = (...sizes) => sizes.map(n => Array(n).fill(''));

test('自動：全チームが1回ずつ入り、枠が余ればグループの数をそろえ、足りなければ残る', () => {
  const ids = n => Array.from({ length: n }, (_, i) => `t${i}`), r = dice(3);
  for (let i = 0; i < 200; i++) {
    const full = shuffleBoard(empty(5, 4), ids(9), undefined, r);
    assert.deepEqual([full.map(x => x.length), full.flat().sort()], [[5, 4], ids(9)]);
    const few = shuffleBoard(empty(4, 4, 4), ids(10), undefined, r);
    assert.deepEqual([few.map(x => x.filter(Boolean).length), few.map(x => x.indexOf('')), few.flat().filter(Boolean).sort()], [[4, 3, 3], [-1, 3, 3], ids(10).sort()]);
    const many = shuffleBoard(empty(3, 3), ids(8), undefined, r).flat();
    assert.deepEqual([many.length, new Set(many).size, many.includes('')], [6, 6, false]);
  }
  assert.deepEqual(shuffleBoard(empty(2, 2), []), empty(2, 2));
});

test('自動：どのチームも、どの枠にも、同じくらいの割合で入る', () => {
  const r = dice(11), n = {}, ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], N = 8000;
  for (let i = 0; i < N; i++) shuffleBoard(empty(4, 4), ids, undefined, r).flat().forEach((id, k) => { n[id + k] = (n[id + k] || 0) + 1; });
  assert.equal(Object.keys(n).length, 64);
  for (const [k, v] of Object.entries(n)) assert.ok(Math.abs(v - N / 8) < N / 8 * .15, `${k} ${v}`);
});

test('自動：ほとんど同じ名前のチームは別のグループに分け、手で置いたチームは動かさない', () => {
  const club = id => id[0], r = dice(5), ids = ['a1', 'a2', 'b1', 'b2', 'c1', 'd1', 'e1', 'f1'];
  for (let i = 0; i < 300; i++) {
    for (const row of shuffleBoard(empty(4, 4), ids, club, r)) assert.equal(new Set(row.map(club)).size, 4);
    const rows = [['', 'a1', '', ''], ['c1', '', '', '']], out = shuffleBoard(rows, ids.filter(x => !['a1', 'c1'].includes(x)), club, r);
    assert.deepEqual([out[0][1], out[1][0], out[1].includes('a2'), out.flat().sort()], ['a1', 'c1', true, ids]);
    assert.deepEqual(rows, [['', 'a1', '', ''], ['c1', '', '', '']]);
  }
  // グループの数より多ければ、なるべく均等に分ける
  for (let i = 0; i < 100; i++) assert.deepEqual(shuffleBoard(empty(4, 4), ['a1', 'a2', 'a3', 'a4', 'b1', 'c1', 'd1', 'e1'], club, r).map(x => x.filter(id => club(id) === 'a').length), [2, 2]);
});

test('自動：分けられる組み合わせがあれば、必ず分ける（全部の置き方を調べた結果と比べる）', () => {
  const r = dice(23), family = id => id[0], pick = n => Math.floor(r() * n);
  // 残りのチームを順に置いて、いちばん少ない重なりを探す
  const least = (rows, ids) => {
    if (!ids.length) return clashes(rows, family);
    let best = Infinity;
    for (const [g, row] of rows.entries()) {
      const k = row.indexOf('');
      if (k < 0) continue;
      row[k] = ids[0]; best = Math.min(best, least(rows, ids.slice(1))); row[k] = '';
    }
    return best;
  };
  for (let i = 0; i < 150; i++) {
    const rows = empty(...Array.from({ length: 2 + pick(2) }, () => 2 + pick(2))), total = rows.flat().length;
    const ids = Array.from({ length: total }, (_, n) => 'abcd'[pick(4)] + n);
    for (const row of rows) if (pick(2)) row[pick(row.length)] = ids.pop();
    const rest = ids.slice(0, rows.flat().filter(x => !x).length), out = shuffleBoard(rows, rest, family, r);
    assert.equal(clashes(out, family), least(rows.map(x => [...x]), rest), JSON.stringify([rows, rest]));
  }
});
