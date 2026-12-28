// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { planLeague } from '../js/plan.js';
import { boardOf, arrangeTeams } from '../js/board.js';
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

test('組み合わせ：新しいチームは枠の名前を変え、登録済みのチームは枠の対戦を引き継ぐ', () => {
  const T = league([3, 3]), s = slotsOf(T), a1 = s[0].was, b2 = s[4].was;
  T.teams.x = { name: 'VEGA', g: '', color: '#111111', order: 1 };
  T.brackets.b = { name: '決勝', fmt: 'place' };
  T.matches.f = { k: 'b', b: 'b', no: 1, h: `T:${b2}`, a: '', ref: 'S:A1' };
  put(s, 'A1', 'new');
  put(s, 'B2', 'x');
  const r = arrangeTeams(T, s, { new: { name: 'NEOS', color: '#222222' }, rest: { name: '控え', color: '#333333' } }), X = change(T, r.patch);
  sound(X);
  assert.deepEqual([r.lost, X.teams[a1].name, X.teams[b2], X.teams.rest.g], [0, 'NEOS', undefined, '']);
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
