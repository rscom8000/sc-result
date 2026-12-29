// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextStep } from '../js/tools.js';

test('次にやること：いまあるボタンの中から、1つだけ選ぶ', () => {
  const pick = (...acts) => nextStep(acts)?.[0];
  const make = ['league', '予選を作る'], again = ['league', '予選を組み直す'], time = ['schedule', 'コートと時間の設定'], cup = ['bracket', '決勝トーナメントを作る'], board = ['board', '組み合わせを決める'];
  assert.equal(pick(make, cup, time), 'league');
  assert.equal(pick(again, board, cup, time), 'bracket');
  assert.equal(pick(again, board, ['finals', '決勝の開始時刻'], time), 'board');
  assert.equal(pick(cup, time, ['robin', '足りない対戦を追加（3試合）'], ['fill', '未定の3試合を表に入れる']), 'fill');
  assert.equal(pick(again, ['finals', '決勝の開始時刻'], time, ['cup-info', 'カップ戦の設定']), undefined);
  assert.equal(pick(), undefined);
});

test('日程・結果のボタンには、すべてメニューの絵柄がある', () => {
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8'), tools = readFileSync(new URL('../js/tools.js', import.meta.url), 'utf8');
  const games = app.slice(app.indexOf('  games(T, R) {'), app.indexOf('  league(T, R) {')), bars = games.split('\n').filter(l => /const steps? =|class="bar/.test(l)).join('\n');
  const acts = [...new Set([...bars.matchAll(/data-act="([\w-]+)"|step\('([\w-]+)'/g)].map(m => m[1] || m[2]))];
  assert.ok(acts.length >= 7, acts.join());
  for (const act of acts) assert.match(tools, new RegExp(`^  '?${act}'?: \\{`, 'm'), act);
});
