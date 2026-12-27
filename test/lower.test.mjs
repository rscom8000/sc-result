import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

test('CITY WORLD 下位は1回戦の隣どうし（⑨と⑩、⑪と⑫）の勝者・敗者で進む', () => {
  const T = { groups: {}, teams: {}, brackets: {}, matches: {} };
  ['A', 'B', 'C', 'D'].forEach((g, i) => {
    T.groups['g' + g] = { name: g + 'グループ', order: i + 1 };
    for (let r = 1; r <= 4; r++) T.teams[g + r] = { name: g + r, g: 'g' + g, order: r };
  });
  const lo = L.buildPlacement(T, 'bl', 'cw-lower', 9);
  const ms = Object.values(lo.matches).sort((a, b) => a.no - b.no);
  const id = n => Object.keys(lo.matches).find(k => lo.matches[k].no === n);
  assert.deepEqual([ms[4].h, ms[4].a], [`W:${id(1)}`, `W:${id(2)}`]);
  assert.deepEqual([ms[5].h, ms[5].a], [`W:${id(3)}`, `W:${id(4)}`]);
  assert.deepEqual([ms[6].h, ms[6].a], [`L:${id(1)}`, `L:${id(2)}`]);
  assert.deepEqual([ms[7].h, ms[7].a], [`L:${id(3)}`, `L:${id(4)}`]);
});
