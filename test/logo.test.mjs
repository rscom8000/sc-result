// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { ownLogo, clubKey, withLogos, pastTeams, mergeTeams, findLogo, addKnownLogos, isLogoId, isLogoData, trimBox } from '../js/logo.js';
import { cleanCup } from '../js/logic.js';
import { DEL } from '../js/store.js';

const [A, B] = ['l0123456789abcdef', 'lfedcba9876543210'];

test('ロゴ：リフレのチームには、登録しなくてもサイトのロゴが付く', () => {
  for (const n of ['TEAM re-F-re SC', 'TEAMリフレSC A', 'TEAMリフレSC B', 'リフレSC', 'ＴＥＡＭ りふれＳＣ Ｃ']) assert.equal(ownLogo(n), 'logo.png', n);
  for (const n of ['リフレッシュFC', 'JSC GRANT', 'FCリフレSC', '', undefined]) assert.equal(ownLogo(n), '', n);
});

test('ロゴ：最後の1文字だけが違うチームは、同じクラブとみなす', () => {
  assert.equal(clubKey('FCアビリスタ M'), clubKey('FCアビリスタ　Ｈ'));
  assert.equal(clubKey('FCアビリスタ M'), clubKey('FCアビリスタ'));
  assert.notEqual(clubKey('FC A'), clubKey('FC B'));
  assert.notEqual(clubKey('NEOS FC'), clubKey('NEOS'));
});

test('ロゴ：形の正しいidと画像だけを使う', () => {
  const raw = { teams: { a: { name: 'NEOS', logo: A }, b: { name: 'VEGA', logo: 'https://example.com/x.png' }, c: { name: 'JSC' } } }, T = withLogos(cleanCup(raw), raw);
  assert.deepEqual(Object.values(T.teams).map(t => t.logo), [A, undefined, undefined]);
  assert.equal(withLogos(null, null), null);
  assert.deepEqual([A, 'l01', '', undefined].map(isLogoId), [true, false, false, false]);
  assert.deepEqual(['data:image/png;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,A"onload', ''].map(isLogoData), [true, false, false, false]);
});

test('ロゴ：過去のカップ戦から、同じ名前、同じクラブの順に、新しいものを探す', () => {
  const known = pastTeams([{ start: '2025-01-01', teams: { a: { name: 'VEGA.jr', logo: A }, b: { name: 'アビリスタ H', logo: A } } }, null, { start: '2026-01-01', teams: { c: { name: 'VEGA jr', logo: B }, d: { name: 'アビリスタ M', logo: B }, e: { name: 'NEOS' } } }]);
  assert.equal(known.length, 5);
  // 候補用：書き方だけが違う名前は新しいほうを1つ。ロゴは、あるものを使う
  assert.deepEqual(mergeTeams([{ name: 'ＶＥＧＡ．ｊｒ', logo: '' }, ...known]).map(t => [t.name, t.logo]), [['ＶＥＧＡ．ｊｒ', B], ['アビリスタ M', B], ['NEOS', ''], ['アビリスタ H', A]]);
  assert.deepEqual(['vega.jr', 'アビリスタ H', 'アビリスタ', 'NEOS', ''].map(n => findLogo(known, n)), [B, A, B, '', '']);
});

test('ロゴ：チームの登録と名前の変更に、知っているロゴを足す', () => {
  const known = [{ name: 'VEGA.jr', logo: A }], teams = { a: { name: 'チームA1' }, b: { name: 'NEOS', logo: B }, c: { name: 'VEGA.jr', logo: A } };
  const add = p => addKnownLogos(p, teams, known);
  assert.deepEqual(add({ 'teams.x': { name: 'VEGA.jr', g: 'g' }, 'teams.y': { name: 'JSC' }, 'matches.m.hs': 1 }), { 'teams.x': { name: 'VEGA.jr', g: 'g', logo: A }, 'teams.y': { name: 'JSC' }, 'matches.m.hs': 1 });
  assert.deepEqual(add({ 'teams.a.name': 'VEGA.jr' }), { 'teams.a.name': 'VEGA.jr', 'teams.a.logo': A });
  // 書き直しただけならロゴは残し、別のクラブに変えたら外す
  assert.deepEqual(add({ 'teams.b.name': 'NEOS FC' }), { 'teams.b.name': 'NEOS FC' });
  assert.deepEqual(add({ 'teams.b.name': 'JSC' }), { 'teams.b.name': 'JSC', 'teams.b.logo': DEL });
  // 名前が同じとき、ロゴも一緒に決めたとき、削除のときは、何も足さない
  for (const p of [{ 'teams.c.name': 'VEGA.jr' }, { 'teams.b.name': 'VEGA.jr', 'teams.b.logo': DEL }, { 'teams.b': DEL }, { 'teams.b.g': 'g' }]) assert.deepEqual(add(p), p);
});

test('ロゴ：画像のまわりの余白を除く。四隅の色が違えば除かない', () => {
  const image = (w, h, back, dots) => { const px = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) px.set(back, i * 4); for (const [x, y] of dots) px.set([200, 0, 0, 255], (y * w + x) * 4); return px; };
  assert.deepEqual(trimBox(image(6, 5, [255, 255, 255, 255], [[2, 1], [3, 3]]), 6, 5), { x: 2, y: 1, w: 2, h: 3 });
  assert.deepEqual(trimBox(image(6, 5, [0, 0, 0, 0], [[4, 2]]), 6, 5), { x: 4, y: 2, w: 1, h: 1 });
  assert.deepEqual(trimBox(image(6, 5, [255, 255, 255, 255], [[0, 0], [2, 2]]), 6, 5), { x: 0, y: 0, w: 6, h: 5 });
  assert.deepEqual(trimBox(image(3, 3, [9, 9, 9, 255], []), 3, 3), { x: 0, y: 0, w: 3, h: 3 });
});
