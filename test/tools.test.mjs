// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('日程・結果のボタンには、すべてメニューの絵柄がある', () => {
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8'), tools = readFileSync(new URL('../js/tools.js', import.meta.url), 'utf8');
  const games = app.slice(app.indexOf('  games(T, R) {'), app.indexOf('  league(T, R) {')), bars = games.split('\n').filter(l => /const steps? =|class="bar/.test(l)).join('\n');
  const acts = [...new Set([...bars.matchAll(/data-act="([\w-]+)"|step\('([\w-]+)'/g)].map(m => m[1] || m[2]))];
  assert.ok(acts.length >= 7, acts.join());
  for (const act of acts) assert.match(tools, new RegExp(`^  '?${act}'?: \\{`, 'm'), act);
});
