// チーム名の比べ方と、登録したチーム名の控え
//
// 控えは、チームやカップ戦を消しても残る。次に同じ名前のチームを登録したとき、ロゴを自動で付けるために使う（入力の候補には出さない）

// 比べるための形。全角と半角、大文字と小文字、ひらがなとカタカナ、空白と「.」「・」「-」の違いをなくす
export const nameKey = text => String(text ?? '').normalize('NFKC').toLowerCase()
  .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60)).replace(/[\s.・\-‐_]/g, '');

// 予選を作ったときに自動で付ける仮の名前（チームA1 など）か。チームが決まっていない枠の目印で、画面には出さない
export const isTempName = name => /^チーム[A-Z]\d+$/.test(name || '');
// 表に出す名前。決まっていない枠は空白
export const shownName = name => isTempName(name) ? '' : name;
// 選択欄や確認の文に出す名前。決まっていない枠は「A1」のような枠の番号だけ（「A1 チームA1」も「A1」にする）
export const briefName = name => String(name ?? '').replace(/^(?:[A-Z]\d+ )?チーム([A-Z]\d+)$/, '$1');

// 削除するカップ戦から、控えに残す分（チーム名とロゴのid）だけを取り出す。なければ null
export function keepTeams(cup) {
  const teams = Object.entries(cup?.teams || {}).filter(([, t]) => typeof t?.name === 'string' && t.name.trim() && !isTempName(t.name));
  return teams.length ? { start: String(cup.start || ''), teams: Object.fromEntries(teams.map(([id, t]) => [id, { name: t.name, ...(t.logo ? { logo: t.logo } : {}) }])) } : null;
}

// 登録したチーム名の控え。カップ戦からチームを消したり、名前を変えたりしても残る。保存は js/store.js。{ 比べるための形: { name, start, logo } }
// 控えを、pastLogos（js/logo.js）で使えるカップ戦の形の並びにする
export const keptCups = names => Object.values(names || {}).filter(Boolean).map(({ name, start, logo }) => ({ start, teams: { t: { name, logo } } }));

// チームの並びから、控えに書く内容を作る。同じ名前は、後のほうが残る
export const toKeep = (teams, start) => Object.fromEntries(teams.filter(t => typeof t?.name === 'string' && nameKey(t.name) && !isTempName(t.name))
  .map(t => [nameKey(t.name), { name: t.name.trim(), start: String(start || ''), ...(typeof t.logo === 'string' && t.logo ? { logo: t.logo } : {}) }]));

// カップ戦 cup に変更（patch）を保存するとき、控えに書く内容。消す名前・変える前の名前・新しい名前のすべて
export function changedNames(cup, patch) {
  const before = [], after = [];
  for (const [path, v] of Object.entries(patch)) {
    const [, id, key] = path.match(/^teams\.([^.]+)(?:\.(name|logo))?$/) || [], old = cup?.teams?.[id];
    if (!id) continue;
    if (old) before.push(old);
    if (!key) after.push(v); // 消すときの値は、チームの形ではないので toKeep で除かれる
    else if (key === 'name' || !(`teams.${id}.name` in patch)) after.push({ name: old?.name, logo: patch[`teams.${id}.logo`], ...(key === 'name' ? { name: v } : {}) });
  }
  return toKeep([...before, ...after], cup?.start);
}
