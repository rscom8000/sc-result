// チームの削除。そのチームを、順位表・日程・トーナメント・最終順位・審判のすべてから消す変更を作る
//
//   予選の対戦     そのチームの試合を消す（結果も消える）
//   決勝の枠       まだの試合は「未定」、終わった試合は相手の不戦勝（BYE）にして、得点を消す
//   ほかのチーム   決勝の相手と結果は変えない。予選の順位が繰り上がって、終わった試合の相手が変わってしまう枠は、実際に戦ったチームに固定する
//   審判           そのチーム（名前を直接入力したものも）を外す

import { list, played, isOut, resolver } from './logic.js';
import { pinReferees } from './referee.js';
import { nameKey, isTempName } from './suggest.js';

const SIDES = ['h', 'a'];

// 一緒に消すチームのid。同じ名前のチームが二重に登録されていれば、それも入れる
export function sameTeams(T, id) {
  const { name } = T.teams[id], key = nameKey(name);
  return key && !isTempName(name) ? list(T.teams).filter(t => nameKey(t.name) === key).map(t => t.id) : [id];
}

// ids のチームを消す変更。戻り値は { patch, matches: 消す予選の試合のid, walkovers: 相手の不戦勝になる決勝の試合の数 }（patch の null は「消す」）
export function planTeamDeletion(T, ids) {
  const gone = new Set(ids), out = ref => (ref || '').startsWith('T:') && gone.has(ref.slice(2)), all = list(T.matches);
  const dropped = all.filter(m => m.k === 'g' && (out(m.h) || out(m.a))), skip = Object.fromEntries(dropped.map(m => [m.id, true]));
  const patch = { ...Object.fromEntries(ids.map(id => [`teams.${id}`, null])), ...Object.fromEntries(dropped.map(m => [`matches.${m.id}`, null])) };

  // 審判。枠（A1 など）で決めた審判は、枠がずれても変わらないよう、先にいまのチームに置き換える
  const pins = pinReferees(T, skip), names = new Set(ids.map(id => nameKey(T.teams[id].name)));
  for (const m of all) {
    const at = `matches.${m.id}.ref`, ref = pins[at] || m.ref || '';
    if (skip[m.id] || !ref) continue;
    if (out(ref) || (!/^[MST]:/.test(ref) && names.has(nameKey(ref)))) patch[at] = null;
    else if (pins[at]) patch[at] = ref;
  }

  // 決勝の枠。X は、変更した後のデータ
  const X = { ...T, teams: { ...T.teams }, matches: Object.fromEntries(Object.entries(T.matches).map(([id, m]) => [id, { ...m }])) };
  for (const id of ids) delete X.teams[id];
  for (const m of dropped) delete X.matches[m.id];
  const R = resolver(T), cups = all.filter(m => m.k === 'b' && !isOut(m)), was = (m, k) => R.side(m[k]).id;
  const set = (m, k, v) => { patch[`matches.${m.id}.${k}`] = v; if (v === null) delete X.matches[m.id][k]; else X.matches[m.id][k] = v; };
  let walkovers = 0;
  for (const m of cups) {
    const mine = SIDES.filter(k => gone.has(was(m, k)));
    if (played(m) && mine.length) {
      walkovers++;
      for (const k of mine) set(m, k, 'BYE');
      for (const k of ['hs', 'as', 'hp', 'ap']) if (m[k] !== undefined) set(m, k, null);
    } else for (const k of SIDES) if (out(m[k])) set(m, k, '');
  }
  // 決勝がもう始まっているグループ。その順位の枠は、まだの試合でも繰り上げない
  const group = ref => (ref || '').startsWith('G:') ? ref.split(':')[1] : '', begun = new Set(cups.filter(played).flatMap(m => SIDES.map(k => group(m[k]))).filter(Boolean));
  for (let again = true; again;) {
    again = false;
    const now = resolver(X);
    for (const m of cups) for (const k of SIDES) {
      const id = was(m, k), ref = X.matches[m.id][k];
      if (!id || ref === 'BYE' || ref === '' || now.side(ref).id === id || !(played(m) || begun.has(group(ref)))) continue;
      set(m, k, gone.has(id) ? '' : `T:${id}`);
      again = true;
    }
  }
  return { patch, matches: dropped.map(m => m.id), walkovers };
}
