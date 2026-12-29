// 実行: node --test
// 準備の順番（カップ戦の設定 → チームを追加 → グループを作る → 組み合わせを決める）と、公開しているURL
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { list, groupLetters } from '../js/logic.js';
import { nextAct, planGroups, planLeague } from '../js/plan.js';
import { boardOf, arrangeTeams } from '../js/board.js';
import { PUBLIC_BASE_URL } from '../js/poster.js';
import { TEST_TOURNAMENTS } from '../js/testdata.js';

// 保存と同じように、変更を入れたデータを作る（null は「消す」）
function apply(T, patch) {
  const X = structuredClone(T);
  for (const [path, v] of Object.entries(patch)) {
    const keys = path.split('.'), last = keys.pop(), at = keys.reduce((o, k) => o[k] ??= {}, X);
    if (v === null) delete at[last]; else at[last] = structuredClone(v);
  }
  return X;
}
const cup = n => ({ name: '大会', start: '2027-01-10', end: '2027-01-10', groups: {}, brackets: {}, matches: {}, teams: Object.fromEntries(Array.from({ length: n }, (_, i) => [`t${i}`, { name: `クラブ${i}`, g: '', color: '#112233', order: i }])) });
const TIME = { courts: 2, start: '09:00', minutes: 15, gap: 5 };
// 置いていないチームを、空きの枠へ順番に置く
function fill(T) {
  const slots = boardOf(T).groups.flatMap(g => g.slots), rest = list(T.teams).filter(t => !T.groups[t.g]).map(t => t.id);
  for (const s of slots) if (!s.now) s.now = rest.shift() || '';
  return apply(T, arrangeTeams(T, slots).patch);
}

test('準備の順番：設定 → チーム → グループ → 組み合わせ → 予選 → 決勝', () => {
  assert.equal(nextAct({ ...cup(0), start: '', end: '' }), 'cup-info');
  assert.equal(nextAct(cup(0)), 'add-team');
  assert.equal(nextAct(cup(1)), 'add-team');
  let T = cup(8);
  assert.equal(nextAct(T), 'group');
  T = apply(T, planGroups(T, [4, 4]).patch);
  assert.deepEqual(groupLetters(T).map(g => [g.name, g.n]), [['Aグループ', 4], ['Bグループ', 4]]);
  assert.equal(nextAct(T), 'board');
  T = fill(T);
  assert.equal(list(T.teams).length, 8); // 仮の名前の枠は残らない
  assert.equal(nextAct(T), 'league');
  const r = planLeague(T, TIME);
  assert.equal(r.count, 12);
  T = apply(T, r.patch);
  assert.equal(nextAct(T), 'bracket');
  T.brackets.b = { name: '決勝' };
  assert.equal(nextAct(T), '');
});

test('準備の順番：チームの決まらない枠が残っていても、予選を先に作れる', () => {
  let T = apply(cup(7), planGroups(cup(7), [4, 4]).patch);
  T = fill(T);
  assert.equal(nextAct(T), 'league');
  T = apply(T, planLeague(T, TIME).patch);
  assert.equal(nextAct(T), 'bracket');
  T.brackets.b = { name: '決勝' };
  assert.equal(nextAct(T), 'board');
});

test('準備の順番：もう試合のあるカップ戦を、最初の準備へ戻さない', () => {
  for (const T of Object.values(TEST_TOURNAMENTS)) assert.ok(!['cup-info', 'add-team', 'group', 'league'].includes(nextAct(T)), nextAct(T));
  assert.equal(nextAct({ ...cup(4), brackets: { b: { name: '決勝だけの大会' } } }), '');
});

test('グループ：枠を増やす・減らす。置いてあるチームは変えない', () => {
  let T = fill(apply(cup(6), planGroups(cup(6), [4, 4]).patch));
  assert.match(planGroups(T, [3, 4]).error, /Aグループ.*4チームいます/);
  assert.match(planGroups(T, [8]).error, /Bグループ.*2チームいます/);
  assert.match(planGroups(T, [4, 13]).error, /2〜12/);
  const less = planGroups(T, [4, 3]);
  assert.deepEqual([less.cut, less.added, less.games], [1, 0, 0]);
  const X = apply(T, less.patch);
  assert.deepEqual(groupLetters(X).map(g => g.n), [4, 3]);
  assert.deepEqual(list(X.teams).map(t => t.name).filter(n => /^クラブ/.test(n)).length, 6);
  const more = apply(T, planGroups(T, [4, 4, 4]).patch);
  assert.deepEqual(groupLetters(more).map(g => [g.name, g.n]), [['Aグループ', 4], ['Bグループ', 4], ['Cグループ', 4]]);
});

test('グループ：対戦を作る前なら、空のグループを減らせる。作った後は減らせない', () => {
  let T = apply(cup(8), planGroups(cup(8), [4, 4]).patch);
  const one = apply(T, planGroups(T, [8]).patch);
  assert.deepEqual(groupLetters(one).map(g => g.n), [8]);
  assert.equal(list(one.teams).length, 16); // 登録した8チームと、枠8つ
  T = apply(T, planLeague(T, TIME).patch);
  assert.match(planGroups(T, [8]).error, /減らせません/);
  // 対戦のある枠を減らすと、その枠の対戦だけがなくなる
  const r = planGroups(T, [4, 3]), X = apply(T, r.patch);
  assert.deepEqual([r.cut, r.games, list(X.matches).length], [1, 3, 9]);
});

test('グループ：前からの「Aリーグ」には、「Cリーグ」のように同じ呼び方で足す', () => {
  const T = { ...cup(0), groups: { a: { name: 'Aリーグ', order: 1 }, b: { name: 'Bリーグ', order: 2 } } };
  assert.equal(groupLetters(apply(T, planGroups(T, [2, 2, 2]).patch))[2].name, 'Cリーグ');
});

test('公開しているURL：どのファイルも新しいURLで、検索サイトに載せない印がある', () => {
  const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), html = read('index.html');
  assert.equal(PUBLIC_BASE_URL, 'https://cup.refre-sc.workers.dev/');
  assert.ok(html.includes(`property="og:url" content="${PUBLIC_BASE_URL}"`));
  for (const name of ['property="og:image"', 'name="twitter:image"']) assert.ok(html.includes(`${name} content="${PUBLIC_BASE_URL}og-image.jpg"`), name);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  for (const f of ['index.html', 'js/app.js', 'js/poster.js', 'README.md']) assert.ok(!read(f).includes('rscom8000.github.io'), f);
});
