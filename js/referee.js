// 審判の表示。試合の ref は次のどれか
//   M:h / M:a   この試合の上・下のチーム
//   T:チームid   チーム
//   S:A1 など    リーグの枠（グループの文字と、チームの登録順）
//   当該         この試合の両チーム。前半は上（日程表の左）、後半は下（右）のチーム
//   それ以外     入力した文字そのまま（「本部」など）

import { list, groupLetters, refereeLabel, isOut } from './logic.js';

export const BOTH = '当該';

// チームid → 枠（A1 など）。同じ文字のグループが複数あるときは、どのチームか決められないので入れない
export function teamSlots(T) {
  const gs = groupLetters(T), out = {};
  for (const g of gs) {
    if (gs.some(x => x !== g && x.letter === g.letter)) continue;
    list(T.teams).filter(t => t.g === g.id).forEach((t, i) => { out[t.id] = `${g.letter}${i + 1}`; });
  }
  return out;
}

// 枠（S:A1 など）に、いま入っているチームのid。なければ ''
const teamIn = (slots, ref) => (ref || '').startsWith('S:') && Object.keys(slots).find(id => slots[id] === ref.slice(2)) || '';

// 審判の表示に使う { half, slot, name, id } の一覧。審判なしと不戦勝の試合は []
// half は「前半」「後半」（当該のときだけ）、slot は枠、name はチーム名か入力した文字、id はチームのid（どれもなければ ''）
// R は logic.js の resolver(T)
export function referees(T, R, m) {
  const ref = m.ref || '', slots = teamSlots(T);
  const side = (k, half = '') => {
    const s = R.side(m[k]);
    if (s.id) return { half, slot: s.from || slots[s.id] || '', name: s.label, id: s.id };
    return { half, slot: '', name: s.label === '未定' ? `${k === 'h' ? '上' : '下'}のチーム` : s.label, id: '' };
  };
  if (isOut(m)) return [];
  if (ref === BOTH) return [side('h', '前半'), side('a', '後半')];
  if (ref === 'M:h' || ref === 'M:a') return [side(ref.slice(2))];
  const id = ref.startsWith('T:') ? ref.slice(2) : teamIn(slots, ref), t = T.teams?.[id];
  const name = t ? t.name : refereeLabel(T, ref);
  return name ? [{ half: '', slot: t && slots[id] || '', name, id: t ? id : '' }] : [];
}

// 審判の選択欄に出すチーム。[値, 表示] をグループの順に並べる。cur は登録済みの ref
// 枠で登録済みのチームは値を枠のままにして、開いて保存しただけでは変わらないようにする
export function refereeTeams(T, cur) {
  const slots = teamSlots(T), now = teamIn(slots, cur), teams = list(T.teams);
  return [...list(T.groups).flatMap(g => teams.filter(t => t.g === g.id)), ...teams.filter(t => !T.groups?.[t.g])]
    .map(t => [t.id === now ? cur : `T:${t.id}`, `${slots[t.id] ? `${slots[t.id]} ` : ''}${t.name}`]);
}

// チームの移動・削除やグループの変更で枠がずれると、審判が別のチームに変わってしまう。
// そうならないよう、枠で登録した審判を、いまその枠にいるチームへ置き換える変更を作る。skip は一緒に削除する試合 { id: true }
export function pinReferees(T, skip = {}) {
  const slots = teamSlots(T);
  return Object.fromEntries(list(T.matches).map(m => [m.id, teamIn(slots, m.ref)]).filter(([id, t]) => t && !skip[id])
    .map(([id, t]) => [`matches.${id}.ref`, `T:${t}`]));
}
