import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

// 4リーグ×各n チーム。リーグ戦は全試合終了とし、順位は登録順（order）になるようにする
function cup(letters, n) {
  const T = { groups: {}, teams: {}, brackets: {}, matches: {}, win: 3, draw: 1, loss: 0 };
  letters.forEach((g, gi) => {
    T.groups['g' + g] = { name: g + 'リーグ', order: gi + 1 };
    for (let r = 1; r <= n; r++) T.teams[g + r] = { name: `${g}${r}チーム`, g: 'g' + g, order: r };
  });
  for (const g of letters) {
    L.roundRobin(Array.from({ length: n }, (_, i) => g + (i + 1))).forEach(([h, a], i) => {
      const rh = +h.slice(1), ra = +a.slice(1);
      T.matches[`${g}m${i}`] = { k: 'g', g: 'g' + g, h: 'T:' + h, a: 'T:' + a, hs: rh < ra ? 1 : 0, as: rh < ra ? 0 : 1 };
    });
  }
  return T;
}
const byNo = (T, bid) => L.bracketMatches(T, bid).sort((a, b) => a.no - b.no);
const label = (T, ref) => { const R = L.resolver(T); return R.side(ref).label; };

test('同じ順位どうしの順位決定戦（re-Fre Cup）', () => {
  const T = cup(['A', 'B'], 5);
  const b = L.buildPlacement(T, 'bp', 'same');
  assert.equal(Object.keys(b.matches).length, 5);
  Object.assign(T.matches, b.matches);
  T.brackets.bp = { name: '順位決定戦', fmt: 'place', size: b.size, start: 1 };
  const ms = byNo(T, 'bp');
  assert.deepEqual(ms.map(m => [label(T, m.h), label(T, m.a), m.pw, m.pl]), [1, 2, 3, 4, 5].map(r => [`A${r}チーム`, `B${r}チーム`, 2 * r - 1, 2 * r]));
  // A側が全部勝つ
  ms.forEach(m => Object.assign(T.matches[m.id], { hs: 1, as: 0 }));
  const fin = L.finalRanks(T);
  assert.deepEqual(fin.map(x => [x.rank, x.id]), [[1, 'A1'], [2, 'B1'], [3, 'A2'], [4, 'B2'], [5, 'A3'], [6, 'B3'], [7, 'A4'], [8, 'B4'], [9, 'A5'], [10, 'B5']]);
});

test('CITY WORLD 上位・下位：敗者も進み、5〜8位と9〜16位が決まる', () => {
  const T = cup(['A', 'B', 'C', 'D'], 4);
  const up = L.buildPlacement(T, 'bu', 'cw-upper');
  const lo = L.buildPlacement(T, 'bl', 'cw-lower', 9);
  assert.equal(Object.keys(up.matches).length, 12);
  assert.equal(Object.keys(lo.matches).length, 12);
  Object.assign(T.matches, up.matches, lo.matches);
  T.brackets.bu = { name: '上位', fmt: 'place', size: 8, start: 1 };
  T.brackets.bl = { name: '下位', fmt: 'place', size: 8, start: 9 };
  const u = byNo(T, 'bu'), l = byNo(T, 'bl');
  assert.deepEqual(u.slice(0, 4).map(m => [m.h, m.a]), [['G:gA:1', 'G:gB:2'], ['G:gA:2', 'G:gB:1'], ['G:gC:1', 'G:gD:2'], ['G:gC:2', 'G:gD:1']]);
  assert.deepEqual(l.slice(0, 4).map(m => [m.h, m.a]), [['G:gA:3', 'G:gB:4'], ['G:gC:3', 'G:gD:4'], ['G:gA:4', 'G:gB:3'], ['G:gC:4', 'G:gD:3']]);
  // 上位：①上勝ち ②下勝ち ③上勝ち ④下勝ち
  const set = (m, hs, as, hp, ap) => Object.assign(T.matches[m.id], { hs, as, ...(hp != null ? { hp, ap } : {}) });
  set(u[0], 5, 1); set(u[1], 2, 3); set(u[2], 3, 0); set(u[3], 2, 3);
  // 勝者戦：①勝者 vs ③勝者、②勝者 vs ④勝者 ／ 敗者戦：①敗者 vs ③敗者、②敗者 vs ④敗者
  assert.deepEqual([label(T, u[4].h), label(T, u[4].a)], ['A1チーム', 'C1チーム']);
  assert.deepEqual([label(T, u[5].h), label(T, u[5].a)], ['B1チーム', 'D1チーム']);
  assert.deepEqual([label(T, u[6].h), label(T, u[6].a)], ['B2チーム', 'D2チーム']);
  assert.deepEqual([label(T, u[7].h), label(T, u[7].a)], ['A2チーム', 'C2チーム']);
  set(u[4], 4, 0); set(u[5], 3, 1); set(u[6], 2, 2, 1, 2); set(u[7], 6, 1);
  // 5,6位 = 敗者戦どうしの勝者、7,8位 = 敗者戦どうしの敗者
  assert.deepEqual([label(T, u[10].h), label(T, u[10].a)], ['D2チーム', 'A2チーム']);
  assert.deepEqual([label(T, u[11].h), label(T, u[11].a)], ['B2チーム', 'C2チーム']);
  set(u[8], 1, 0); set(u[9], 2, 0); set(u[10], 0, 4); set(u[11], 1, 0);
  const fin = L.finalRanks(T);
  const got = Object.fromEntries(fin.map(x => [x.rank, x.id]));
  assert.deepEqual([got[1], got[2], got[3], got[4]], ['A1', 'B1', 'C1', 'D1']);
  assert.deepEqual([got[5], got[6], got[7], got[8]], ['A2', 'D2', 'B2', 'C2']);
  assert.equal(fin.filter(x => x.rank <= 8).length, 8);
});

test('4リーグ×4チームの順位別トーナメントは写真と同じ24試合', () => {
  const T = cup(['A', 'B', 'C', 'D'], 4);
  const b = L.buildPlacement(T, 'bq', 'quad');
  assert.equal(Object.keys(b.matches).length, 24);
  Object.assign(T.matches, b.matches);
  T.brackets.bq = { name: '順位別', fmt: 'place', size: 16, start: 1 };
  const ms = byNo(T, 'bq');
  const id = n => ms[n - 1].id;
  const pair = n => [ms[n - 1].h, ms[n - 1].a];
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(pair), [
    ['G:gA:3', 'G:gB:4'], ['G:gC:3', 'G:gD:4'], ['G:gB:3', 'G:gA:4'], ['G:gA:1', 'G:gB:2'],
    ['G:gC:1', 'G:gD:2'], ['G:gD:3', 'G:gC:4'], ['G:gB:1', 'G:gA:2'], ['G:gD:1', 'G:gC:2']]);
  assert.deepEqual(pair(9), [`L:${id(1)}`, `L:${id(2)}`]);
  assert.deepEqual(pair(10), [`W:${id(1)}`, `W:${id(2)}`]);
  assert.deepEqual(pair(11), [`W:${id(3)}`, `W:${id(6)}`]);
  assert.deepEqual(pair(12), [`L:${id(3)}`, `L:${id(6)}`]);
  assert.deepEqual(pair(13), [`W:${id(4)}`, `W:${id(5)}`]);
  assert.deepEqual(pair(14), [`L:${id(4)}`, `L:${id(5)}`]);
  assert.deepEqual(pair(15), [`L:${id(7)}`, `L:${id(8)}`]);
  assert.deepEqual(pair(16), [`W:${id(7)}`, `W:${id(8)}`]);
  assert.deepEqual(pair(17), [`W:${id(9)}`, `W:${id(12)}`]);
  assert.deepEqual(pair(18), [`L:${id(9)}`, `L:${id(12)}`]);
  assert.deepEqual(pair(19), [`W:${id(10)}`, `W:${id(11)}`]);
  assert.deepEqual(pair(20), [`L:${id(10)}`, `L:${id(11)}`]);
  assert.deepEqual(pair(21), [`L:${id(14)}`, `L:${id(15)}`]);
  assert.deepEqual(pair(22), [`W:${id(13)}`, `W:${id(16)}`]);
  assert.deepEqual(pair(23), [`L:${id(13)}`, `L:${id(16)}`]);
  assert.deepEqual(pair(24), [`W:${id(14)}`, `W:${id(15)}`]);
  // 上に書いたチームが全部勝つと、16チームすべてに1つずつ順位が付く
  ms.forEach(m => Object.assign(T.matches[m.id], { hs: 2, as: 0 }));
  const fin = L.finalRanks(T);
  assert.deepEqual(fin.map(x => x.rank), Array.from({ length: 16 }, (_, i) => i + 1));
  assert.equal(new Set(fin.map(x => x.id)).size, 16);
  assert.ok(fin.every(x => x.id));
});

test('従来のトーナメントの最終順位は変わらない', () => {
  const T = cup(['A', 'B'], 2);
  T.brackets.b1 = { name: '決勝T', size: 4, start: 1 };
  Object.assign(T.matches, L.buildBracket('b1', 4, true, ['G:gA:1', 'G:gB:2', 'G:gB:1', 'G:gA:2']));
  const ms = L.bracketMatches(T, 'b1');
  ms.filter(m => m.r === 0).forEach(m => Object.assign(T.matches[m.id], { hs: 1, as: 0 }));
  const fin = ms.find(m => m.r === 1 && !m.third), third = ms.find(m => m.third);
  Object.assign(T.matches[fin.id], { hs: 0, as: 3 });
  Object.assign(T.matches[third.id], { hs: 1, as: 2 });
  assert.deepEqual(L.finalRanks(T).map(x => [x.rank, x.id]), [[1, 'B1'], [2, 'A1'], [3, 'A2'], [4, 'B2']]);
});

test('審判の表示：チーム・枠・自由入力', () => {
  const T = cup(['A', 'B'], 4);
  assert.equal(L.refereeLabel(T, 'T:A1'), 'A1チーム');
  assert.equal(L.refereeLabel(T, 'S:B4'), 'B4');
  assert.equal(L.refereeLabel(T, '本部'), '本部');
  assert.equal(L.refereeLabel(T, ''), '');
  assert.equal(L.refereeLabel(T, 'T:none'), '');
  assert.deepEqual(L.groupLetters(T).map(g => [g.letter, g.n]), [['A', 4], ['B', 4]]);
});

test('リーグが足りないときはエラー', () => {
  assert.ok(L.buildPlacement(cup(['A'], 4), 'x', 'same').error);
  assert.ok(L.buildPlacement(cup(['A', 'B'], 4), 'x', 'quad').error);
});
