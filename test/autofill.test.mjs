// 実行: node --test
// iPhone の Safari が、入力欄に連絡先の候補を出さないようにする印
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../js/', import.meta.url), app = readFileSync(new URL('app.js', root), 'utf8');
const SAFE = /type="(?:date|time|color|checkbox|radio|file)"/; // 連絡先の候補が出ない種類

test('文字や数字の入力欄には、すべて連絡先の候補を出さない印がある', () => {
  assert.match(app, /const quiet = key => `name="search" data-key="\$\{key\}" autocomplete="off"`;/);
  const tags = [...app.matchAll(/<(?:input|textarea)\b[^\n]*/g)].map(m => m[0].split(/<\/(?:label|textarea)>|<button/)[0]);
  assert.ok(tags.length > 10);
  for (const tag of tags) assert.ok(SAFE.test(tag) || tag.includes('quiet(') || /name="search" autocomplete="off"/.test(tag), tag.slice(0, 160));
  for (const f of readdirSync(root).filter(f => f.endsWith('.js') && f !== 'app.js')) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /<(?:input|textarea)\b|createElement\('(?:input|textarea)'\)|el\('(?:input|textarea)'/, f);
});

test('autocomplete は、ほかの場所で別の値にしない（off 以外だと、印が効かなくなる）', () => {
  assert.deepEqual([...new Set([...app.matchAll(/autocomplete="([^"]*)"/g)].map(m => m[1]))], ['off']);
});
