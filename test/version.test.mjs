// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url), html = readFileSync(new URL('index.html', root), 'utf8');
const DIRECT = ['./js/app.js', './js/card.js', './js/tools.js']; // index.html が直接読み込むファイル

test('index.html の番号は、すべて同じ', () => {
  const numbers = [...html.matchAll(/\?v=([\w.-]+)/g)].map(m => m[1]);
  assert.ok(numbers.length > 2);
  assert.equal(new Set(numbers).size, 1);
});

test('js フォルダのファイルと、見た目のファイル（css）は、すべて番号を付けて読み込む', () => {
  const [, v] = html.match(/\?v=([\w.-]+)/), { imports } = JSON.parse(html.match(/<script type="importmap">([^]*?)<\/script>/)[1]);
  const files = readdirSync(new URL('js/', root), { recursive: true }).map(f => `./js/${f.replaceAll('\\', '/')}`).filter(f => f.endsWith('.js') && !DIRECT.includes(f));
  assert.deepEqual(imports, Object.fromEntries(files.map(f => [f, `${f}?v=${v}`])));
  for (const link of [...readdirSync(root).filter(f => f.endsWith('.css')).map(f => `href="${f}?v=${v}"`), ...DIRECT.map(f => `src="${f.slice(2)}?v=${v}"`)]) assert.ok(html.includes(link), link);
  assert.ok(html.indexOf('type="importmap"') < html.indexOf('type="module"')); // 一覧は、最初のファイルを読むより前に置く
});
