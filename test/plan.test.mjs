// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import * as P from '../js/plan.js';

const D1 = '2026-12-27', D2 = '2026-12-28';
const empty = (end = D1) => ({ start: D1, end, groups: {}, teams: {}, brackets: {}, matches: {} });
const base = { courts: 2, start: '09:40', minutes: 20, gap: 5 };
// 保存用の変更（{ '場所': 値 }）を当てたカップ戦を作る
function apply(T, patch) {
  const X = structuredClone(T);
  for (const [path, v] of Object.entries(patch)) {
    const keys = path.split('.'), last = keys.pop();
    keys.reduce((o, k) => o[k] ??= {}, X)[last] = v;
  }
  return X;
}
const league = (sizes, opts = {}, T = empty()) => { const r = P.planLeague(T, { ...base, sizes, ...opts }); return { ...r, T: r.error ? T : apply(T, r.patch) }; };

test('1試合の分数と、コートの名前', () => {
  assert.deepEqual([{ kind: 'one', min: 20 }, { kind: 'half', min: 15, brk: 3 }, null].map(P.playMinutes), [20, 33, 0]);
  assert.deepEqual(P.courtNames(['A', 'B'], 4), ['A', 'B', 'C', 'D']);
  assert.deepEqual(P.courtNames(['1', '2'], 3), ['1', '2', '3']);
  assert.deepEqual(P.courtNames(['A', 'B', 'C'], 1), ['A']);
  assert.deepEqual(['13:45', '13:59', '23:58'].map(P.roundUp), ['13:45', '14:00', '23:55']);
});

test('予選：実際の大会と同じ条件なら、同じ時刻に終わる', () => {
  const a = league([5, 5]), b = league([4, 4, 4, 4], { courts: 3, start: '08:40' });
  assert.deepEqual([a.count, a.last, a.end], [20, '13:25', '13:45']);
  assert.deepEqual([b.count, b.last, b.end], [24, '11:35', '11:55']);
});

test('予選：全部の対戦が1回ずつ入り、同じ時刻に同じチームやコートが重ならない', () => {
  for (const [sizes, courts] of [[[5, 5], 2], [[4, 3], 3], [[6], 2], [[7, 7], 4], [[2], 1]]) {
    const { T, count } = league(sizes, { courts }), ms = L.list(T.matches), seen = new Set();
    assert.equal(count, sizes.reduce((s, n) => s + n * (n - 1) / 2, 0));
    assert.equal(L.list(T.groups).flatMap(g => L.missingPairs(T, g.id)).length, 0);
    for (const m of ms) for (const x of [m.h, m.a, m.court]) {
      assert.ok(!seen.has(m.time + x), `${sizes} ${m.time} ${x}`);
      seen.add(m.time + x);
    }
  }
});

test('予選：登録済みのチームを使い、足りない分だけ仮の名前で作る', () => {
  const T = empty();
  T.groups.g = { name: 'Bリーグ', order: 1 };
  T.teams.t = { name: 'VEGA', g: 'g', order: 1 };
  const r = league([3, 2], {}, T);
  assert.deepEqual(L.list(r.T.groups).map(g => g.name), ['Bリーグ', 'Aリーグ']);
  assert.deepEqual(L.list(r.T.teams).map(t => t.name), ['VEGA', 'チームB2', 'チームB3', 'チームA1', 'チームA2']);
  assert.equal(r.added, 4);
  assert.match(league([2], {}, r.T).error, /3チーム登録/);
});

test('予選：組み直すと、試合と審判を残したまま時刻とコートだけ変わる', () => {
  const { T } = league([4, 4]), id = L.list(T.matches)[0].id;
  T.matches[id].ref = '当該';
  const r = league([4, 4], { start: '10:00', courts: 1 }, T);
  assert.deepEqual(Object.keys(r.T.matches).sort(), Object.keys(T.matches).sort());
  assert.equal(r.T.matches[id].ref, '当該');
  assert.deepEqual(r.T.schedule.courts, ['A']);
  assert.equal(P.timeOf(r.T, 'g').from, '10:00');
  Object.assign(T.matches[id], { hs: 1, as: 0 });
  assert.match(league([4, 4], {}, T).error, /結果が入っている/);
});

test('予選：1日に入りきらなければ、次の日の同じ開始時刻から続ける', () => {
  assert.match(league([8, 8], { courts: 1 }).error, /収まりません/);
  const r = league([4, 4], { courts: 1, start: '09:00', until: '11:00' }, empty(D2)), rows = r.T.schedule.days;
  assert.deepEqual([rows[D1].length, rows[D1].at(-1).t, rows[D2].length, rows[D2][0].t], [5, '10:40', 7, '09:00']);
  assert.equal(r.endDate, D2);
});

test('予選：入力がおかしければ理由を返す', () => {
  assert.match(league([4], { start: '' }).error, /開始時刻/);
  assert.match(league([4], { minutes: 0 }).error, /試合形式/);
  assert.match(league([4], { gap: NaN }).error, /0〜120/);
  assert.match(league([1]).error, /2〜12/);
});

const finals = (T, start, opts = {}) => {
  const items = Object.entries(L.buildPlacement(T, 'b', 'same', 1).matches).map(([id, m]) => ({ id, ...m }));
  return { items, ...P.planFinals(T, items, { date: D1, start, minutes: 33, gap: 7, ...opts }) };
};
const withFinals = start => {
  const { T } = league([5, 5]), r = finals(T, start);
  return { ...T, brackets: { b: { name: '決勝', fmt: 'place', size: 10, start: 1, play: { kind: 'half', min: 15, brk: 3 } } }, schedule: r.schedule, matches: { ...T.matches, ...Object.fromEntries(r.items.map(m => [m.id, { ...m, ...r.placed[m.id] }])) } };
};

test('決勝：決めた時刻から始まり、予選の最後の試合より前にはできない', () => {
  const { T } = league([5, 5]), r = finals(T, '14:00');
  assert.deepEqual([r.last, r.end], ['15:20', '15:53']);
  assert.deepEqual(r.schedule.days[D1].filter(x => x.k === 'b').map(x => x.t), ['14:00', '14:40', '15:20']);
  assert.equal(r.schedule.days[D1].filter(x => x.k === 'g').length, 10);
  assert.match(finals(T, '13:25').error, /13:25/);
});

test('決勝：開始時刻を変えると、試合も同じだけずれる', () => {
  const T = withFinals('14:00'), r = P.moveFinals(T, D1, '14:30'), X = apply(T, r.patch);
  assert.deepEqual([P.timeOf(X, 'b').from, P.timeOf(X, 'b').last, P.timeOf(X, 'b').n], ['14:30', '15:50', 5]);
  assert.equal(P.timeOf(X, 'g').last, '13:25');
  assert.match(P.moveFinals(T, D1, '13:00').error, /13:25/);
  assert.match(P.moveFinals(T, D1, '23:00').error, /収まりません/);
});

test('予選を組み直して決勝と重なるなら、保存しない', () => {
  const T = withFinals('14:00');
  assert.match(league([5, 5], { start: '11:00' }, T).error, /14:00 からの決勝/);
  const X = league([5, 5], { start: '09:00' }, T).T;
  assert.deepEqual([P.timeOf(X, 'g').last, P.timeOf(X, 'b').from], ['12:45', '14:00']);
});

// ---------- 組んだ後の変更 ----------

// null を「消す」として当てる
function change(T, patch) {
  const X = apply(T, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== null)));
  for (const [path, v] of Object.entries(patch)) {
    if (v !== null) continue;
    const keys = path.split('.'), last = keys.pop();
    delete keys.reduce((o, k) => o[k], X)[last];
  }
  return X;
}
const byName = (T, name) => L.list(T.teams).find(t => t.name === name).id;
// 対戦が過不足なく、同じ時刻に同じチームやコートが重ならない
function sound(T) {
  const seen = new Set();
  for (const m of L.list(T.matches)) {
    if (!L.isSet(m)) continue;
    for (const x of [m.h, m.a, m.court].filter(x => !/^[GWL]:/.test(x))) {
      assert.ok(!seen.has(m.time + x), `${m.time} ${x}`);
      seen.add(m.time + x);
    }
  }
  for (const g of L.list(T.groups)) {
    const n = L.list(T.teams).filter(t => t.g === g.id).length;
    assert.equal(L.missingPairs(T, g.id).length, 0);
    assert.equal(L.groupMatches(T, g.id).length, n * (n - 1) / 2);
  }
}
const places = T => L.list(T.matches).filter(m => m.k === 'g').map(m => [m.id, m.date, m.time, m.court]);

test('入れ替え：別のリーグのチームと、枠・対戦・審判が入れ替わり、時刻は変わらない', () => {
  const { T } = league([5, 5]), x = byName(T, 'チームA3'), y = byName(T, 'チームB2');
  const m = L.list(T.matches).find(m => m.h !== `T:${x}` && m.a !== `T:${x}`);
  T.matches[m.id].ref = `T:${x}`;
  const r = P.swapTeams(T, x, y), X = change(T, r.patch);
  sound(X);
  assert.deepEqual([r.count, r.lost], [8, 0]);
  assert.deepEqual(places(X), places(T));
  assert.equal(X.matches[m.id].ref, `T:${y}`);
  assert.deepEqual(L.list(X.teams).map(t => t.name), ['チームA1', 'チームA2', 'チームB2', 'チームA4', 'チームA5', 'チームB1', 'チームA3', 'チームB3', 'チームB4', 'チームB5']);
});

test('入れ替え：相手が変わる試合の結果だけ消し、2チームの直接対決の結果は残す', () => {
  const { T } = league([3]), [a, b] = L.list(T.teams).map(t => t.id);
  for (const m of L.list(T.matches)) Object.assign(T.matches[m.id], { hs: 2, as: 1 });
  const duel = L.list(T.matches).find(m => [m.h, m.a].includes(`T:${a}`) && [m.h, m.a].includes(`T:${b}`));
  const r = P.swapTeams(T, a, b), X = change(T, r.patch);
  sound(X);
  assert.equal(r.lost, 2);
  assert.deepEqual([X.matches[duel.id].h, X.matches[duel.id].hs], [duel.h, 2]);
  assert.equal(L.list(X.matches).filter(L.played).length, 1);
});

test('入れ替え：グループなしのチームを、代わりに入れられる', () => {
  const { T } = league([4]), x = byName(T, 'チームA2');
  T.teams.sub = { name: '代わり', g: '', order: 1 };
  const X = change(T, P.swapTeams(T, x, 'sub').patch);
  sound(X);
  assert.deepEqual([X.teams.sub.g !== '', X.teams[x].g], [true, '']);
});

test('移動：ほかの試合は動かさず、移した先の対戦を空いたマスと最後の行に入れる', () => {
  for (const [sizes, courts] of [[[5, 5], 2], [[4, 4, 4, 4], 3], [[6, 4], 2]]) {
    const { T } = league(sizes, { courts }), gb = L.list(T.groups)[1], x = L.list(T.teams)[0].id;
    const r = P.moveTeam(T, x, gb.id), X = change(T, r.patch), stay = places(T).filter(([id]) => !r.removed[id]);
    sound(X);
    assert.deepEqual([Object.keys(r.removed).length, r.added, r.rest], [sizes[0] - 1, sizes[1], 0]);
    for (const [id, ...at] of stay) assert.deepEqual([X.matches[id].date, X.matches[id].time, X.matches[id].court], at);
    assert.equal(r.end, P.timeOf(X, 'g').end);
  }
});

test('移動：グループなしへ移すと対戦だけがなくなる。予選を組む前なら対戦は作らない', () => {
  const { T } = league([4, 4]), x = L.list(T.teams)[0].id, r = P.moveTeam(T, x, ''), X = change(T, r.patch);
  sound(X);
  assert.deepEqual([Object.keys(r.removed).length, r.added], [3, 0]);
  const empty2 = { ...T, matches: {} };
  assert.equal(P.moveTeam(empty2, x, L.list(T.groups)[1].id).added, 0);
});

test('移動：終わった時刻と決勝トーナメントの時間には入れず、入りきらなければ未定にする', () => {
  const T = withFinals('14:00'), gb = L.list(T.groups)[1].id, x = byName(T, 'チームA1');
  for (const m of L.list(T.matches)) if (m.k === 'g' && m.time <= '12:35') Object.assign(T.matches[m.id], { hs: 1, as: 0 });
  const r = P.moveTeam(T, x, gb), X = change(T, r.patch);
  sound(X);
  assert.ok(r.lost > 0 && r.rest > 0);
  for (const m of L.list(X.matches)) if (m.k === 'g' && !T.matches[m.id] && L.isSet(m)) assert.ok(m.time > '12:35' && m.time < '14:00', m.time);
});

test('試合を動かす：空いたマスへ移すか、入っている試合と入れ替える', () => {
  const { T } = league([5, 5]), [a, b, ...ms] = L.list(T.matches).sort(L.byTime);
  const c = ms.find(m => m.time !== a.time && !P.moveMatch(T, a.id, { id: m.id }).error), X = change(T, P.moveMatch(T, a.id, { id: c.id }).patch);
  sound(X);
  assert.deepEqual([X.matches[a.id].time, X.matches[c.id].time], [c.time, a.time]);
  const Y = change(T, P.moveMatch(T, b.id, { date: D1, time: '13:50', court: 'A' }).patch);
  assert.deepEqual([Y.matches[b.id].time, Y.matches[b.id].court], ['13:50', 'A']);
  assert.equal(P.moveMatch(T, a.id, { date: b.date, time: b.time, court: b.court }).other.id, b.id);
});

test('試合を動かす：同じ時刻の同じチーム、前の試合との順番、予選と決勝の順番を守る', () => {
  const { T } = league([4]), ms = L.list(T.matches).sort(L.byTime), one = ms[0], other = ms.find(m => m.time !== one.time && [m.h, m.a].some(x => [one.h, one.a].includes(x)));
  T.schedule.courts.push('C');
  assert.match(P.moveMatch(T, other.id, { date: D1, time: one.time, court: 'C' }).error, /2試合になります/);
  const F = withFinals('14:00');
  assert.match(P.moveMatch(F, L.list(F.matches).find(m => m.k === 'g').id, { date: D1, time: '15:20', court: 'B' }).error, /決勝トーナメントが始まる前/);
  const C = { ...T, matches: { s: { k: 'b', b: 'x', no: 1, h: '', a: '', date: D1, time: '14:00', court: 'A' }, f: { k: 'b', b: 'x', no: 2, h: 'W:s', a: '', date: D1, time: '15:00', court: 'A' } } };
  assert.match(P.moveMatch(C, 'f', { date: D1, time: '13:00', court: 'A' }).error, /より後の時刻/);
  assert.match(P.moveMatch(C, 's', { id: 'f' }).error, /の時刻にしてください/);
});
