// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const league = (n, results, extra = {}) => {
  const T = { teams: {}, groups: { g: { name: 'A', order: 1 } }, matches: {}, brackets: {}, ...extra };
  for (let i = 1; i <= n; i++) T.teams['t' + i] = { name: 'チーム' + i, g: 'g', order: i };
  results.forEach(([h, a, hs, as], i) => { T.matches['m' + i] = { k: 'g', g: 'g', h: 'T:t' + h, a: 'T:t' + a, hs, as }; });
  return T;
};
const order = s => s.rows.map(r => r.id + ':' + r.rank).join(' ');

test('勝点・得点・失点・得失点差', () => {
  const s = L.standings(league(3, [[1, 2, 3, 1], [2, 3, 2, 2], [3, 1, 0, 1]]), 'g');
  const [a, b, c] = s.rows;
  assert.deepEqual([a.id, a.pts, a.w, a.d, a.l, a.gf, a.ga, a.gd], ['t1', 6, 2, 0, 0, 4, 1, 3]);
  assert.deepEqual([b.id, b.pts, b.gf, b.ga, b.gd], ['t3', 1, 2, 3, -1]);
  assert.deepEqual([c.id, c.pts, c.gd], ['t2', 1, -2]);
  assert.ok(s.done);
});

test('勝点の設定を変えられる', () => {
  const s = L.standings(league(2, [[1, 2, 1, 0]], { win: 2, draw: 1, loss: 0 }), 'g');
  assert.equal(s.rows[0].pts, 2);
});

test('得失点差が並んだら総得点', () => {
  const s = L.standings(league(4, [[1, 3, 1, 0], [2, 4, 3, 2]]), 'g');
  assert.equal(order(s), 't2:1 t1:2 t4:3 t3:4');
});

test('総得点まで並んだら直接対決', () => {
  // t1とt2は勝点3・得失0・総得点2で並び、直接対決はt2の勝ち
  const s = L.standings(league(4, [[1, 2, 0, 1], [1, 3, 2, 1], [2, 4, 1, 2]]), 'g');
  const r = id => s.rows.find(x => x.id === id);
  assert.deepEqual([r('t1').pts, r('t1').gd, r('t1').gf], [r('t2').pts, r('t2').gd, r('t2').gf]);
  assert.ok(r('t2').rank < r('t1').rank);
  assert.equal(r('t1').tie, false);
});

test('完全に並んだら同順位', () => {
  const s = L.standings(league(2, [[1, 2, 1, 1]]), 'g');
  assert.equal(order(s), 't1:1 t2:1');
  assert.ok(s.rows.every(r => r.tie));
});

test('得点が未入力の試合は数えない', () => {
  const s = L.standings(league(2, [[1, 2, 1, undefined]]), 'g');
  assert.equal(s.rows[0].n, 0);
  assert.equal(s.done, false);
});

test('総当たりは全組み合わせが1回ずつ', () => {
  for (const n of [2, 3, 4, 5, 8]) {
    const ids = Array.from({ length: n }, (_, i) => 'x' + i);
    const p = L.roundRobin(ids).map(q => [...q].sort().join());
    assert.equal(p.length, n * (n - 1) / 2);
    assert.equal(new Set(p).size, p.length);
  }
});

test('日程の自動割り当ては同時刻に同じチーム・同じコートを重ねない', () => {
  const T = league(8, []);
  T.start = T.end = '2026-12-27';
  T.schedule = { courts: ['1', '2', '3'], days: { '2026-12-27': L.blockTimes({ from: '09:00', to: '18:00', step: 40 }).map(t => ({ t, k: 'g' })) } };
  const items = L.missingPairs(T, 'g').map(([h, a], i) => ({ id: 'n' + i, k: 'g', g: 'g', h: 'T:' + h, a: 'T:' + a }));
  const { placed, rest } = L.planSlots(T, items);
  assert.equal(items.length, 28);
  assert.deepEqual(rest, []);
  const bySlot = Map.groupBy(items, m => placed[m.id].time);
  for (const ms of bySlot.values()) {
    assert.equal(new Set(ms.flatMap(m => [m.h, m.a])).size, ms.length * 2);
    assert.equal(new Set(ms.map(m => placed[m.id].court)).size, ms.length);
  }
});

test('リーグ終了まで順位の枠は未確定、終了後に自動で入る', () => {
  const T = league(2, [[1, 2, 1, undefined]]);
  assert.equal(L.resolver(T).side('G:g:1').id, null);
  T.matches.m0.as = 3;
  assert.equal(L.resolver(T).side('G:g:1').id, 't2');
});

test('トーナメントの進出・PK・3位決定戦・最終順位', () => {
  const T = league(4, []);
  T.brackets.b = { name: 'x', size: 4, start: 5 };
  Object.assign(T.matches, L.buildBracket('b', 4, true, ['T:t1', 'T:t2', 'T:t3', 'T:t4']));
  const [s1, s2, third, final] = L.bracketMatches(T, 'b').map(m => T.matches[m.id]);
  assert.ok(third.third);
  Object.assign(s1, { hs: 1, as: 1 });
  assert.equal(L.resolver(T).side(final.h).id, null, '同点でPK未入力なら進出しない');
  Object.assign(s1, { hp: 2, ap: 3 });
  Object.assign(s2, { hs: 2, as: 0 });
  assert.equal(L.resolver(T).side(final.h).id, 't2');
  assert.equal(L.resolver(T).side(third.h).id, 't1');
  Object.assign(final, { hs: 0, as: 1 });
  Object.assign(third, { hs: 4, as: 0 });
  assert.equal(L.finalRanks(T).map(r => r.id + ':' + r.rank).join(' '), 't3:5 t2:6 t1:7 t4:8');
});

test('6チームなら上位2枠が不戦勝で進む', () => {
  const T = league(6, L.roundRobin([1, 2, 3, 4, 5, 6]).map(([h, a]) => [h, a, 10 - h, 10 - a]));
  const slots = L.autoSlots(T, 8, 1);
  assert.equal(slots.filter(s => s === 'BYE').length, 2);
  T.brackets.b = { name: 'x', size: 8, start: 1 };
  Object.assign(T.matches, L.buildBracket('b', 8, false, slots));
  const R = L.resolver(T), semi = L.bracketMatches(T, 'b').filter(m => m.r === 1);
  assert.deepEqual(semi.map(m => R.side(m.h).id), ['t1', 't2']);
  assert.equal(L.finalRanks(T).length, 6);
});

test('2グループの自動配置は初戦で同じグループが当たらない', () => {
  // テスト用：2グループ×4チーム
  const T = { groups: { ga: { name: 'Aグループ', order: 1 }, gb: { name: 'Bグループ', order: 2 } }, teams: {}, brackets: {}, matches: {} };
  for (let i = 1; i <= 8; i++) T.teams['t' + i] = { name: 'チーム' + i, g: i <= 4 ? 'ga' : 'gb', order: i };
  const s = L.autoSlots(T, 8, 1);
  for (let i = 0; i < 8; i += 2) assert.notEqual(s[i].split(':')[1], s[i + 1].split(':')[1]);
  assert.deepEqual(L.autoSlots(T, 4, 1), ['G:ga:1', 'G:gb:2', 'G:gb:1', 'G:ga:2']);
});

test('テスト用のカップ戦（4リーグ）はリーグ終了後に順位別トーナメントの初戦がすべて決まる', async () => {
  const { TEST_TOURNAMENTS } = await import('../js/testdata.js');
  const T = TEST_TOURNAMENTS.quad, R = L.resolver(T);
  const first = L.list(T.matches).filter(m => m.k === 'b' && [m.h, m.a].some(x => (x || '').startsWith('G:')));
  assert.equal(first.length, 8);
  for (const m of first) assert.ok(R.side(m.h).id && R.side(m.a).id);
});

test('テスト用のカップ戦は2件で、日付はどちらも2026-12-27', async () => {
  const { TEST_TOURNAMENTS } = await import('../js/testdata.js');
  const cups = Object.values(TEST_TOURNAMENTS);
  assert.equal(cups.length, 2);
  for (const c of cups) assert.deepEqual([c.start, c.end], ['2026-12-27', '2026-12-27']);
  assert.equal(TEST_TOURNAMENTS.quad.name, 'リフレカップ（4リーグ）');
  assert.ok(L.list(TEST_TOURNAMENTS.quad.matches).filter(m => m.k === 'b').every(m => m.ref === '当該'));
  assert.ok(L.list(TEST_TOURNAMENTS.refre.matches).filter(m => m.k === 'b').every(m => m.ref === '当該'));
});

test('parseRouteは閲覧モード(#v/...)と編集モード(従来のURL)を区別する', () => {
  assert.deepEqual(L.parseRoute('#c123abc/games'), { view: false, tid: 'c123abc', tab: 'games' });
  assert.deepEqual(L.parseRoute(''), { view: false, tid: '', tab: '' });
  assert.deepEqual(L.parseRoute('#v'), { view: true, tid: '', tab: '' });
  assert.deepEqual(L.parseRoute('#v/c123abc/league'), { view: true, tid: 'c123abc', tab: 'league' });
  assert.deepEqual(L.parseRoute('#v/c123abc'), { view: true, tid: 'c123abc', tab: '' });
});

test('routeHashは閲覧モード内の移動でも閲覧モードのURLを保つ', () => {
  assert.equal(L.routeHash(false, 'c123abc', 'games'), '#c123abc/games');
  assert.equal(L.routeHash(false), '');
  assert.equal(L.routeHash(true), '#v');
  assert.equal(L.routeHash(true, 'c123abc', 'cup'), '#v/c123abc/cup');
  assert.equal(L.routeHash(true, 'c123abc'), '#v/c123abc/games');
  for (const h of [L.routeHash(true), L.routeHash(true, "c1", "teams"), L.routeHash(false, 'c1', 'teams')]) {
    assert.equal(L.parseRoute(h).view, h.startsWith('#v'));
  }
});

test('canEditInModeは編集モードで編集者のときだけ許可する（QRポスター作成も同じ条件）', () => {
  assert.equal(L.canEditInMode(false, true), true);
  assert.equal(L.canEditInMode(false, false), false);
  assert.equal(L.canEditInMode(true, true), false);
  assert.equal(L.canEditInMode(true, false), false);
});

test('大会全体のチーム数を、リーグへなるべく同じ数に分ける', () => {
  assert.deepEqual(L.splitTeams(10, [2, 2], 12), [5, 5]);
  assert.deepEqual(L.splitTeams(14, [2, 2, 2, 2], 12), [4, 4, 3, 3]);
  assert.deepEqual(L.splitTeams(9, [6, 2], 12), [6, 3]); // 登録済みの6チームより少なくしない
  assert.deepEqual(L.splitTeams(24, [2, 2], 12), [12, 12]);
  for (const bad of [0, 3, 25, 4.5, NaN]) assert.equal(L.splitTeams(bad, [2, 2], 12), null);
});
