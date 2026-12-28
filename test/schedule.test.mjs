// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const D1 = '2026-12-27', D2 = '2026-12-28';
const times = (k, from, to, step) => L.blockTimes({ from, to, step }).map(t => ({ t, k }));

// リーグごとのチーム数を決めたカップ戦（A1, A2 … はチームid）
function cup(sizes, schedule) {
  const T = { start: D1, end: D1, groups: {}, teams: {}, brackets: {}, matches: {}, schedule };
  sizes.forEach((n, i) => {
    const g = 'ABCDEF'[i];
    T.groups['g' + g] = { name: g + 'リーグ', order: i };
    for (let r = 1; r <= n; r++) T.teams[g + r] = { name: g + r, g: 'g' + g, order: r };
  });
  return T;
}
const items = matches => Object.entries(matches).map(([id, m]) => ({ id, ...m })).sort((a, b) => a.no - b.no);
const add = (T, id, h, a, time, court, date = D1) => { T.matches[id] = { k: 'g', g: 'gA', h: 'T:' + h, a: 'T:' + a, date, time, court }; };

test('日程の表：行は決めた時刻と試合のある時刻、列は決めたコートと使っているコート', () => {
  const T = cup([4], { courts: ['A', 'B'], days: { [D1]: [...times('g', '09:00', '10:00', 30), ...times('b', '13:00', '13:00', 30)] } });
  add(T, 'm1', 'A1', 'A2', '09:30', 'C');
  add(T, 'm2', 'A3', 'A4', '11:15', 'A');
  assert.deepEqual(L.courtsOf(T), ['A', 'B', 'C']);
  assert.deepEqual(L.dayRows(T, D1).map(r => [r.t, r.k, r.n]), [['09:00', 'g', 0], ['09:30', 'g', 1], ['10:00', 'g', 0], ['11:15', 'g', 1], ['13:00', 'b', 0]]);
});

test('日程の表：設定がない以前のカップ戦も、試合から表を作れる', () => {
  const T = cup([2]);
  add(T, 'm1', 'A1', 'A2', '09:00', '2');
  assert.deepEqual(L.courtsOf(T), ['2']);
  assert.deepEqual(L.dayRows(T, D1), [{ t: '09:00', k: 'g', n: 1 }]);
  assert.deepEqual(L.cupDates({ ...T, end: D2 }), [D1, D2]);
});

test('区切り：昼休みと、途中からの決勝トーナメントで分かれ、時刻は元どおりに戻る', () => {
  const rows = [...times('g', '09:00', '11:00', 30), ...times('g', '13:00', '14:00', 30), ...times('b', '14:30', '15:30', 30)];
  const blocks = L.blocksOf(rows);
  assert.deepEqual(blocks.map(b => [b.k, b.from, b.to, b.step]), [['g', '09:00', '11:00', 30], ['g', '13:00', '14:00', 30], ['b', '14:30', '15:30', 30]]);
  assert.deepEqual(blocks.flatMap(b => L.blockTimes(b)), rows.map(r => r.t));
});

test('コートと時間の設定：時刻とコート名を変えると、入っている試合も移る', () => {
  const T = cup([4], { courts: ['A', 'B'], days: { [D1]: times('g', '09:00', '10:00', 30) } });
  add(T, 'm1', 'A1', 'A2', '09:30', 'B');
  const { patch } = L.planSchedule(T, ['A', '第2', 'C'], { [D1]: [
    { k: 'g', from: '09:10', to: '10:30', step: 40, times: ['09:00', '09:30', '10:00'] },
    { k: 'b', from: '13:00', to: '13:30', step: 30, times: [] }] });
  assert.equal(patch['matches.m1.time'], '09:50');
  assert.equal(patch['matches.m1.court'], '第2');
  assert.deepEqual(patch.schedule, { courts: ['A', '第2', 'C'], days: { [D1]: [{ t: '09:10', k: 'g' }, { t: '09:50', k: 'g' }, { t: '10:30', k: 'g' }, { t: '13:00', k: 'b' }, { t: '13:30', k: 'b' }] } });
});

test('コートと時間の設定：試合が消える変更、重なる区切り、同じ名前のコートは保存しない', () => {
  const T = cup([4], { courts: ['A', 'B'], days: { [D1]: times('g', '09:00', '10:00', 30) } });
  add(T, 'm1', 'A1', 'A2', '10:00', 'B');
  const g = { k: 'g', from: '09:00', to: '10:00', step: 30, times: ['09:00', '09:30', '10:00'] };
  const err = (courts, blocks) => L.planSchedule(T, courts, { [D1]: blocks }).error;
  assert.match(err(['A'], [g]), /Bコートに1試合/);
  assert.match(err(['A', 'A'], [g]), /同じ名前/);
  assert.match(err(['A', 'B'], []), /消せません/);
  assert.match(err(['A', 'B'], [{ ...g, to: '09:30' }]), /収まりません/);
  assert.match(err(['A', 'B'], [g, { k: 'b', from: '10:00', to: '11:00', step: 30, times: [] }]), /重なって/);
  assert.equal(err(['A', 'B'], [g]), undefined);
});

test('時刻の変更：後の時刻もずらす、ここから後を決勝トーナメントにする', () => {
  const rows = times('g', '09:00', '10:30', 30);
  const a = L.editRow(rows, '09:30', { to: '09:40', shift: true, k: 'g', follow: true });
  assert.deepEqual(a.rows.map(r => r.t), ['09:00', '09:40', '10:10', '10:40']);
  assert.deepEqual(a.moves, { '09:30': '09:40', '10:00': '10:10', '10:30': '10:40' });
  assert.ok(a.rows.every(r => r.k === 'g'));
  const b = L.editRow(rows, '10:00', { to: '10:00', shift: false, k: 'b', follow: true });
  assert.deepEqual(b.rows.map(r => r.k), ['g', 'g', 'b', 'b']);
  assert.deepEqual(b.moves, {});
  assert.ok(L.editRow(rows, '09:00', { to: '09:30', shift: false, k: 'g' }).error);
  assert.ok(L.editRow(rows, '09:00', { to: '23:30', shift: true, k: 'g' }).error);
});

test('マスの確認：同じマスと、同じ時刻の同じチームを知らせる', () => {
  const T = cup([4]), R = L.resolver(T);
  add(T, 'm1', 'A1', 'A2', '09:00', 'A');
  const at = { date: D1, time: '09:00' };
  assert.match(L.slotProblem(T, R, { ...at, court: 'A', h: 'T:A3', a: 'T:A4' }), /もう試合が/);
  assert.match(L.slotProblem(T, R, { ...at, court: 'B', h: 'T:A3', a: 'T:A1' }), /「A1」/);
  assert.equal(L.slotProblem(T, R, { ...at, court: 'B', h: 'T:A3', a: 'T:A4' }), '');
  assert.equal(L.slotProblem(T, R, { ...at, id: 'm1', court: 'A', h: 'T:A1', a: 'T:A2' }), '');
});

test('自動割り当て：どの形式・何コートでも、前の試合が終わってから次の試合になる', () => {
  for (const preset of ['same', 'cw-upper', 'cw-lower', 'quad']) for (let n = 1; n <= 8; n++) {
    const T = cup([4, 4, 4, 4], { courts: [...'ABCDEFGH'].slice(0, n), days: { [D1]: [...times('g', '08:00', '09:00', 30), ...times('b', '09:30', '23:30', 30)] } });
    const ms = items(L.buildPlacement(T, 'b', preset, 1).matches), { placed, rest } = L.planSlots(T, ms);
    assert.deepEqual(rest, [], `${preset} ${n}面`);
    assert.equal(new Set(Object.values(placed).map(p => p.time + p.court)).size, ms.length);
    for (const m of ms) {
      assert.ok(placed[m.id].time >= '09:30');
      for (const r of [m.h, m.a]) if (/^[WL]:/.test(r)) assert.ok(placed[r.slice(2)].time < placed[m.id].time, `${preset} ${n}面 試合${m.no}`);
    }
  }
});

test('自動割り当て：予選と決勝トーナメントは、それぞれの区切りにだけ入る（2日目の途中から決勝）', () => {
  const T = cup([4, 4], { courts: ['A', 'B'], days: { [D1]: times('g', '09:00', '10:00', 30), [D2]: [...times('g', '09:00', '10:30', 30), ...times('b', '11:00', '13:00', 30)] } });
  T.end = D2;
  add(T, 'm1', 'A1', 'A2', '09:00', 'A');
  const league = ['gA', 'gB'].flatMap(g => L.missingPairs(T, g).map(([h, a]) => ({ id: h + a, k: 'g', g, h: 'T:' + h, a: 'T:' + a })));
  const cupMs = items(L.buildPlacement(T, 'b', 'same', 1).matches);
  const { placed, rest } = L.planSlots(T, [...league, ...cupMs]);
  assert.deepEqual(rest, []);
  for (const m of league) assert.ok(placed[m.id].date === D1 || placed[m.id].time <= '10:30');
  for (const m of cupMs) assert.ok(placed[m.id].date === D2 && placed[m.id].time >= '11:00');
  assert.ok(!Object.values(placed).some(p => p.date === D1 && p.time === '09:00' && p.court === 'A'));
});

test('自動割り当て：入りきらない試合は未定のまま残る', () => {
  const T = cup([4], { courts: ['A'], days: { [D1]: times('g', '09:00', '09:30', 30) } });
  const { placed, rest } = L.planSlots(T, L.missingPairs(T, 'gA').map(([h, a]) => ({ id: h + a, k: 'g', g: 'gA', h: 'T:' + h, a: 'T:' + a })));
  assert.equal(Object.keys(placed).length, 2);
  assert.equal(rest.length, 4);
});

test('同じ順位どうし：人数が違っても順位が重ならず、相手がいない順位は不戦勝になる', () => {
  for (const sizes of [[5, 4], [5, 5, 4, 4], [5, 5, 5, 4], [6, 6, 4, 4]]) {
    const T = cup(sizes), b = L.buildPlacement(T, 'b', 'same', 1), total = sizes.reduce((x, y) => x + y);
    const ranks = items(b.matches).flatMap(m => m.a === 'BYE' ? [m.pw] : [m.pw, m.pl]);
    assert.deepEqual(ranks.sort((x, y) => x - y), Array.from({ length: total }, (_, i) => i + 1), sizes.join());
    assert.equal(b.size, total);
  }
  assert.match(L.buildPlacement(cup([4, 4, 4]), 'b', 'same').error, /偶数/);
});

test('4チーム必要な形式は、足りないリーグがあれば作らない', () => {
  const T = cup([4, 4, 4, 3]);
  assert.ok(L.buildPlacement(T, 'b', 'quad').error);
  assert.ok(L.buildPlacement(T, 'b', 'cw-lower', 9).error);
  assert.equal(L.buildPlacement(T, 'b', 'cw-upper').error, undefined);
});

test('最終順位の始まりを変えると、各試合の順位と呼び名も変わる', () => {
  const T = cup([4, 4, 4, 4]);
  T.matches = L.buildPlacement(T, 'b', 'cw-upper', 9).matches;
  T.brackets.b = { name: '上位', fmt: 'place', size: 8, start: 9 };
  assert.equal(L.placeStart(T, 'b'), 9);
  assert.deepEqual(L.shiftPlacement(T, 'b', 9), {});
  for (const [path, v] of Object.entries(L.shiftPlacement(T, 'b', 1))) { const [, id, k] = path.split('.'); T.matches[id][k] = v; }
  assert.deepEqual(L.finalRanks(T).map(r => r.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(L.bracketMatches(T, 'b').filter(m => m.pw).map(m => m.rn), ['1・2位決定戦', '3・4位決定戦', '5・6位決定戦', '7・8位決定戦']);
});

test('グループの文字：U12 や Group の英字ではなく、1文字だけの英字を使う', () => {
  const letters = (...names) => L.groupLetters({ groups: Object.fromEntries(names.map((name, i) => ['g' + i, { name, order: i }])) }).map(g => g.letter);
  assert.deepEqual(letters('U12 Aリーグ', 'U-12 Bリーグ'), ['A', 'B']);
  assert.deepEqual(letters('Group A', 'Group B'), ['A', 'B']);
  assert.deepEqual(letters('予選Ｃ', 'Dグループ'), ['C', 'D']);
  assert.deepEqual(letters('U12予選', 'きいろ'), ['A', 'B']);
});

test('読み込んだデータの確認：想定外の値があっても、計算と表示に使える形にする', () => {
  const T = L.cleanCup({ name: 5, start: 5, win: '<b>', teams: { t: { name: 'x', g: 'g' }, bad: 3 }, groups: { g: { name: 'A' } }, brackets: null,
    matches: { m: { k: 'g', g: 'g', h: 5, a: 'T:t', hs: '<b>', as: 1, date: D1, time: '9時', pw: 1 }, empty: {}, b: { k: 'b', b: 'x', pw: '<b>', no: 1 } }, schedule: { courts: 'A', days: { x: 1, [D1]: [{ t: '09:00' }, 4] } } });
  assert.deepEqual([T.name, T.start, T.win, T.draw, T.loss], ['5', '', 3, 1, 0]);
  assert.deepEqual(Object.keys(T.teams), ['t']);
  assert.deepEqual(Object.keys(T.matches), ['m', 'b']);
  assert.deepEqual([T.matches.m.h, T.matches.m.hs, T.matches.m.time, T.matches.b.pw], ['5', undefined, '', undefined]);
  assert.deepEqual(T.schedule, { courts: [], days: { [D1]: [{ t: '09:00', k: 'g' }] } });
  assert.equal(L.standings(T, 'g').rows.length, 1);
  assert.equal(L.cleanCup(null), null);
  assert.deepEqual(L.cleanIndex({ a: { name: 'x', start: 5 }, b: 1 }), { a: { name: 'x', start: '', end: '', venue: '', category: '' } });
});
