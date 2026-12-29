// 予選と決勝トーナメントの日程を、チーム数・コート数・開始時刻・試合時間から組む計算と、
// 組んだ後のチームの移動・入れ替え、試合の移動の計算（画面や保存には触れない）

import { MAX_COURTS, list, uid, played, isSet, isOut, toMin, toStr, cupDates, courtsOf, dayRows, blocksOf, planSlots, roundRobin, missingPairs, resolver, groupLetters, COLORS } from './logic.js';
import { planTeamDeletion } from './remove.js';
import { isTempName } from './suggest.js';

export const DEFAULT_GAP = 5;   // 次の試合までの間（分）の初期値
export const MAX_LEAGUES = 8;
export const MAX_TEAMS = 12;    // 1リーグのチーム数の上限
const DAY = 24 * 60;

// 時刻を5分単位に切り上げる（決勝の開始時刻の初期値に使う）
export const roundUp = t => toStr(Math.min(DAY - 5, Math.ceil(toMin(t) / 5) * 5));

// 試合形式から、1試合にかかる分数。未設定なら 0
export const playMinutes = p => !p ? 0 : p.kind === 'half' ? p.min * 2 + p.brk : p.min;

// コート名を n 面分にそろえる。足りない分は、数字なら続きの数字、それ以外は A, B, C…
export function courtNames(names, n) {
  const out = names.slice(0, n);
  while (out.length < n) {
    if (out.length && out.every(c => /^\d+$/.test(c))) out.push(String(Math.max(...out.map(Number)) + 1));
    else for (let i = out.length; ; i++) {
      const c = String.fromCharCode(65 + i % 26);
      if (!out.includes(c)) { out.push(c); break; }
    }
  }
  return out;
}

const leagueMatches = T => list(T.matches).filter(m => m.k === 'g');
const setMatches = (T, k) => list(T.matches).filter(m => m.k === k && isSet(m) && !isOut(m));

// 予選（k は 'g'）か決勝トーナメント（'b'）の時間。戻り値は { n, date, from, lastDate, last, end }。試合が表になければ null
// end は最後の試合が終わる時刻。試合形式が未設定なら、表の間隔を1試合の時間とみなす
export function timeOf(T, k) {
  const ms = setMatches(T, k).sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
  if (!ms.length) return null;
  const a = ms[0], z = ms[ms.length - 1];
  const last = ms.filter(m => m.date === z.date && m.time === z.time);
  const min = Math.max(...last.map(m => playMinutes(k === 'g' ? T.leaguePlay : T.brackets?.[m.b]?.play)))
    || blocksOf(dayRows(T, z.date).filter(r => r.k === k)).pop()?.step || 30;
  return { n: ms.length, date: a.date, from: a.time, lastDate: z.date, last: z.time, end: toStr(Math.min(DAY - 1, toMin(z.time) + min)) };
}

// ---------- 準備の順番と、グループの枠 ----------

// グループが決まっているか（どのグループにも、枠が2つ以上ある）
export const groupsReady = T => groupLetters(T).length > 0 && groupLetters(T).every(g => g.n >= 2);
// まだチームを置いていない枠（仮の名前のチーム）が、グループにあるか
export const hasEmptySlot = T => list(T.teams).some(t => T.groups?.[t.g] && isTempName(t.name));

// 次にやることを、画面の操作の名前（data-act）で返す。なければ ''
// カップ戦の設定 → チームと組み合わせ → 予選を作る → 決勝トーナメントを作る、の順
// 置くチームが残っていない空きの枠は、ほかにやることがなくなるまで後回しにする（チームが決まるのを待っていることがある）
export function nextAct(T) {
  const ms = list(T.matches), empty = hasEmptySlot(T), cups = list(T.brackets).length > 0;
  const league = ms.some(m => m.k === 'g'), fresh = !league && !cups; // fresh は、まだ予選も決勝も作っていない
  if (!cupDates(T).length) return 'cup-info';
  if ((fresh && !groupsReady(T)) || (empty && list(T.teams).some(t => !isTempName(t.name) && !T.groups[t.g]))) return 'board';
  if (fresh) return 'league';
  if (courtsOf(T).length && ms.some(m => !isOut(m) && !isSet(m))) return 'fill';
  if (league && list(T.groups).some(g => missingPairs(T, g.id).length)) return 'robin';
  if (!cups) return 'bracket';
  return empty ? 'board' : '';
}

// グループを n 個にしたときの { id, name, letter, n } の並び。足りないグループは、id のない新しい名前で足す（登録済みのグループの呼び方に合わせる）
export function groupNames(T, n) {
  const had = groupLetters(T), kind = had.some(g => g.name.endsWith('リーグ')) ? 'リーグ' : 'グループ';
  const free = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter(c => !had.some(g => g.letter === c));
  return Array.from({ length: n }, (_, i) => had[i] || { name: `${free[i - had.length]}${kind}`, letter: free[i - had.length], n: 0 });
}

// グループと枠を、sizes（グループごとのチーム数）になるまで増やす。足りない枠は、仮の名前のチームで作る
// 戻り値は { patch, groups, teams: 増やした後のデータ, added: 増えた枠の数 } または { error }
function addSlots(T, sizes) {
  const patch = {}, groups = { ...T.groups }, teams = { ...T.teams }, all = groupNames(T, sizes.length);
  const now = Math.max(Date.now(), ...[...list(T.groups), ...list(T.teams)].map(x => (x.order ?? 0) + 1)); // 足した枠が、いつもいちばん後ろに来るようにする
  let added = 0;
  for (const [i, n] of sizes.entries()) {
    let g = all[i];
    if (!g.id) {
      g = { ...g, id: uid('g') };
      groups[g.id] = patch[`groups.${g.id}`] = { name: g.name, order: now + i };
    }
    if (!(Number.isInteger(n) && n >= 2 && n <= MAX_TEAMS)) return { error: `「${g.name}」のチーム数は2〜${MAX_TEAMS}で入力してください` };
    for (let k = g.n + 1; k <= n; k++, added++) {
      const id = uid('t');
      teams[id] = patch[`teams.${id}`] = { name: `チーム${g.letter}${k}`, g: g.id, color: COLORS[(list(T.teams).length + added) % COLORS.length], order: now + added };
    }
  }
  return { patch, groups, teams, added };
}

// グループを作る・枠の数を変える。sizes はグループごとのチーム数。戻り値は { patch, added, cut: 減った枠の数, games: なくなる対戦の数 } または { error }（patch の null は「消す」）
// 減らすのは、チームを置いていない枠だけ。グループの数は、対戦を作る前だけ減らせる
export function planGroups(T, sizes) {
  const cut = [], gone = {}, all = list(T.teams);
  for (const [i, g] of groupLetters(T).entries()) {
    const mine = all.filter(t => t.g === g.id), empty = mine.filter(t => isTempName(t.name)), here = mine.length - empty.length, n = sizes[i] ?? 0;
    if (i >= sizes.length && list(T.matches).length) return { error: '対戦を作った後は、グループの数を減らせません。「チーム」の「名前の変更・削除」で削除してください' };
    if (here > n) return { error: `「${g.name}」には${here}チームいます。減らすときは、先に、チームを枠から外してください` };
    if (i >= sizes.length) gone[g.id] = true;
    if (mine.length > n) cut.push(...empty.slice(n - mine.length).map(t => t.id));
  }
  // 枠を減らすときだけ、枠の番号（A1 など）で決めた審判をいまのチームに置き換える（増やすだけなら、番号はずれない）
  const del = cut.length ? planTeamDeletion(T, cut) : { patch: {}, matches: [] }, rest = (map, out) => Object.fromEntries(Object.entries(map || {}).filter(([id]) => !out(id)));
  const r = addSlots({ ...T, groups: rest(T.groups, id => gone[id]), teams: rest(T.teams, id => cut.includes(id)) }, sizes);
  if (r.error) return r;
  return { patch: { ...del.patch, ...Object.fromEntries(Object.keys(gone).map(id => [`groups.${id}`, null])), ...r.patch }, added: r.added, cut: cut.length, games: del.matches.length };
}

const badTime = ({ start, minutes, gap }) =>
  !/^([01]\d|2[0-3]):[0-5]\d$/.test(start || '') ? '開始時刻を入力してください'
  : !(minutes > 0) ? '試合形式を選んでください'
  : !(Number.isInteger(gap) && gap >= 0 && gap <= 120) ? '次の試合までの間は0〜120分で入力してください' : '';

// 連戦（続けて2試合）の数
function backToBack(times, placed, ms) {
  const at = new Map(times.map((t, i) => [t, i])), seen = {};
  for (const m of ms) for (const r of [m.h, m.a]) (seen[r] ??= []).push(at.get(`${placed[m.id].date} ${placed[m.id].time}`));
  return Object.values(seen).reduce((n, xs) => n + xs.sort((a, b) => a - b).filter((x, i) => i && x - xs[i - 1] === 1).length, 0);
}

// 予選の日程を組む。戻り値は { patch, count, added, end, … } または { error }
//   sizes:   グループごとのチーム数。省くと、いまのグループのまま。足りないグループと枠は、仮の名前で作る
//   courts:  コートの数
//   start:   毎日の開始時刻
//   minutes: 1試合の分数 / gap: 次の試合までの間（分）
//   until:   2日以上のときの、1日の終わり。入りきらない試合は次の日へ回す（最後の日には使わない）
// 登録済みの予選の試合は、審判を残したまま時刻とコートだけを組み直す。結果が入っていれば組み直さない
export function planLeague(T, { sizes = groupLetters(T).map(g => g.n), courts, start, minutes, gap, until }) {
  const bad = badTime({ start, minutes, gap });
  if (bad) return { error: bad };
  if (!(courts >= 1 && courts <= MAX_COURTS)) return { error: `コートは1〜${MAX_COURTS}面で決めてください` };
  if (leagueMatches(T).some(played)) return { error: '予選の結果が入っているため、組み直せません' };
  const over = groupLetters(T).find((g, i) => sizes[i] < g.n);
  if (over) return { error: `「${over.name}」には${over.n}チーム登録されています。減らすときは、先に「チーム」で削除してください` };
  const grown = addSlots(T, sizes);
  if (grown.error) return grown;
  const { patch, groups, teams, added } = grown;
  const names = courtNames(courtsOf(T), courts), cups = setMatches(T, 'b');
  const lost = cups.find(m => !names.includes(m.court));
  if (lost) return { error: `${lost.court}コートに決勝トーナメントの試合が入っています。先に別のコートへ移してください` };

  // 総当たりの全試合。登録済みの対戦はその試合を使い、なければ新しく作る。組み合わせの順番はいつも同じにする
  const old = leagueMatches(T).map(m => ({ ...m, date: '', time: '', court: '' })), used = new Set();
  const pairs = list(groups).map(g => roundRobin(list(teams).filter(t => t.g === g.id).map(t => `T:${t.id}`)).map(([h, a]) => {
    const m = old.find(x => x.g === g.id && !used.has(x.id) && [x.h, x.a].includes(h) && [x.h, x.a].includes(a)) || { id: uid('m'), k: 'g', g: g.id, h, a };
    used.add(m.id);
    return m;
  }));
  // リーグを交互に並べ、片方だけが後ろに固まらないようにする
  const mixed = [];
  for (let i = 0; i < Math.max(0, ...pairs.map(p => p.length)); i++) for (const p of pairs) if (p[i]) mixed.push(p[i]);
  const items = [...mixed, ...old.filter(m => !used.has(m.id))], step = minutes + gap;
  const U = { ...T, groups, teams, matches: {} };

  const dates = cupDates({ ...T, matches: {} });
  if (!dates.length) return { error: '先に開催日を決めてください' };
  const days = Object.fromEntries(dates.map((date, i) => {
    const limit = until && i < dates.length - 1 ? toMin(until) : DAY, rows = [];
    for (let t = toMin(start); t + minutes <= limit && t < DAY; t += step) rows.push({ t: toStr(t), k: 'g' });
    return [date, rows];
  }));
  const full = { error: until && dates.length > 1 ? '開催日のうちに収まりません。コートを増やすか、試合時間を短くするか、1日の終わりを遅くしてください' : 'その日のうちに収まりません。コートを増やすか、試合時間を短くしてください' };
  if (items.length > Object.values(days).flat().length * names.length) return full;

  // 並べ方を変えて試し、いちばん早く終わるもの、同じなら連戦の少ないものを選ぶ
  const times = dates.flatMap(d => days[d].map(r => `${d} ${r.t}`));
  let best = null;
  for (const order of [items, [...items].reverse(), [...pairs.flat(), ...items.slice(mixed.length)]]) {
    const { placed, rest } = planSlots({ ...U, schedule: { courts: names, days } }, order);
    if (rest.length) continue;
    const last = Object.values(placed).map(p => `${p.date} ${p.time}`).sort().pop(), tight = backToBack(times, placed, items);
    if (!best || last < best.last || (last === best.last && tight < best.tight)) best = { placed, last, tight };
  }
  if (!best) return full;

  const saved = {}, [endDate, endTime] = best.last.split(' ');
  for (const date of new Set([...dates, ...Object.keys(T.schedule?.days || {})])) {
    const rows = (days[date] || []).filter(r => `${date} ${r.t}` <= best.last && Object.values(best.placed).some(p => p.date === date && p.time >= r.t));
    const over = rows.length ? toStr(Math.min(DAY - 1, toMin(rows[rows.length - 1].t) + minutes)) : '';
    const hit = cups.filter(m => m.date === date && m.time < over).map(m => m.time).sort()[0];
    if (hit) return { error: `予選が ${over} まで続き、${hit} からの決勝トーナメントと重なります。先に決勝トーナメントの開始時刻を遅くしてください` };
    // 試合の入っていない決勝の行は、予選と重なるなら消す
    const keep = (T.schedule?.days?.[date] || []).filter(r => r.k === 'b' && r.t >= over);
    if (rows.length || keep.length) saved[date] = [...rows, ...keep.map(({ t, k }) => ({ t, k }))];
  }
  for (const m of items) {
    if (T.matches?.[m.id]) for (const k of ['date', 'time', 'court']) patch[`matches.${m.id}.${k}`] = best.placed[m.id][k];
    else { const { id, ...v } = m; patch[`matches.${id}`] = { ...v, ...best.placed[id] }; }
  }
  patch.schedule = { courts: names, days: saved };
  return { patch, count: items.length, added, tight: best.tight, date: dates[0], endDate, last: endTime, end: toStr(Math.min(DAY - 1, toMin(endTime) + minutes)) };
}

// 決勝トーナメントの試合（items は id つき）を、開始時刻から順に入れる。戻り値は { placed, schedule, last, end } または { error }
// その日にもう決勝の行があれば、それを先に使う
export function planFinals(T, items, { date, start, minutes, gap, courts }) {
  const bad = badTime({ start, minutes, gap });
  if (bad) return { error: bad };
  const names = courts ? courtNames(courtsOf(T), courts) : courtsOf(T), all = dayRows(T, date), step = minutes + gap;
  if (!names.length) return { error: 'コートの数を決めてください' };
  const g = all.filter(r => r.k === 'g').pop();
  if (g && start <= g.t) return { error: `予選の最後の試合が ${g.t} に始まります。それより後の時刻にしてください` };
  const have = all.filter(r => r.k === 'b' && r.t >= start).map(r => toMin(r.t)), rows = [...have];
  let t = toMin(start);
  if (have.length) {
    for (; t + step <= have[0]; t += step) rows.push(t);
    t = have[have.length - 1] + step;
  }
  for (; t + minutes <= DAY && t < DAY; t += step) rows.push(t);
  const V = {
    ...T, start: date, end: date,
    matches: Object.fromEntries(setMatches(T, 'b').filter(m => m.date === date && m.time >= start).map(m => [m.id, m])),
    schedule: { courts: names, days: { [date]: rows.sort((a, b) => a - b).map(n => ({ t: toStr(n), k: 'b' })) } },
  };
  const { placed, rest } = planSlots(V, items);
  if (rest.length) return { error: 'その日のうちに収まりません。開始時刻を早くするか、試合時間を短くしてください' };
  const last = Object.values(placed).map(p => p.time).sort().pop() || start, known = new Set(all.map(r => r.t));
  const day = [...all.map(({ t, k }) => ({ t, k })), ...rows.map(toStr).filter(x => x <= last && !known.has(x)).map(x => ({ t: x, k: 'b' }))];
  return {
    placed, last, end: toStr(Math.min(DAY - 1, toMin(last) + minutes)),
    schedule: { courts: names, days: { ...T.schedule?.days, [date]: day.sort((a, b) => (a.t < b.t ? -1 : 1)) } },
  };
}

// 決勝トーナメントの開始時刻を変える。その日の決勝の行と試合を、同じだけずらす。戻り値は { patch } または { error }
export function moveFinals(T, date, start) {
  if (!start) return { error: '開始時刻を入力してください' };
  const all = dayRows(T, date), b = all.filter(r => r.k === 'b'), g = all.filter(r => r.k === 'g').pop();
  if (!b.length) return { error: 'この日に決勝トーナメントはありません' };
  if (g && start <= g.t) return { error: `予選の最後の試合が ${g.t} に始まります。それより後の時刻にしてください` };
  const by = toMin(start) - toMin(b[0].t);
  if (toMin(b[b.length - 1].t) + by >= DAY) return { error: 'その日のうちに収まりません' };
  const to = t => toStr(toMin(t) + by);
  const rows = all.map(({ t, k }) => ({ t: k === 'b' ? to(t) : t, k })).sort((x, y) => (x.t < y.t ? -1 : 1));
  const patch = { schedule: { courts: courtsOf(T), days: { ...T.schedule?.days, [date]: rows } } };
  const moved = new Set(b.map(r => r.t));
  for (const m of list(T.matches)) if (isSet(m) && !isOut(m) && m.date === date && moved.has(m.time)) patch[`matches.${m.id}.time`] = to(m.time);
  return { patch };
}

// ---------- 組んだ後の変更 ----------
// ここから下の patch では、null が「消す」を表す

const slotOf = m => ({ date: m.date || '', time: m.time || '', court: m.court || '' });

// 予選の新しい試合を、ほかの試合を動かさずに入れる。戻り値は { placed, rest: [入りきらない試合のid], schedule }
// 空いているマスを先に使い、足りなければ予選の最後に行を足す（決勝トーナメントの前まで）。結果が入っている時刻より前には入れない
export function addLeague(T, items) {
  const now = timeOf(T, 'g'), schedule = { courts: courtsOf(T), days: { ...T.schedule?.days } };
  if (!now) return { placed: {}, rest: items.map(m => m.id), schedule };
  const rows = dayRows(T, now.lastDate), done = leagueMatches(T).filter(m => played(m) && isSet(m)).map(m => `${m.date} ${m.time}`).sort().pop() || '';
  const g = rows.filter(r => r.k === 'g'), step = blocksOf(g).pop().step, from = toMin(g[g.length - 1].t);
  const next = rows.find(r => r.k === 'b' && toMin(r.t) > from), limit = next ? toMin(next.t) : DAY, minutes = toMin(now.end) - toMin(now.last);
  const more = [];
  for (let t = from + step; t + minutes <= limit && t < DAY && more.length < items.length; t += step) more.push(toStr(t));
  const days = Object.fromEntries(cupDates(T).map(d => [d, dayRows(T, d).map(({ t, k }) => ({ t, k }))]));
  days[now.lastDate] = [...days[now.lastDate], ...more.map(t => ({ t, k: 'g' }))].sort((a, b) => (a.t < b.t ? -1 : 1));
  // もう終わった時刻の空きマスは、仮の試合でふさぐ
  const matches = { ...T.matches };
  for (const [date, xs] of Object.entries(days)) for (const { t } of xs) for (const court of schedule.courts) {
    if (`${date} ${t}` <= done) matches[`x ${date} ${t} ${court}`] = { k: 'g', h: '', a: '', date, time: t, court };
  }
  const { placed, rest } = planSlots({ ...T, matches, schedule: { courts: schedule.courts, days } }, items);
  const last = Object.values(placed).filter(p => p.date === now.lastDate).map(p => p.time).sort().pop() || '';
  if (more.some(t => t <= last)) schedule.days[now.lastDate] = days[now.lastDate].filter(r => !more.includes(r.t) || r.t <= last);
  return { placed, rest, schedule };
}

// チーム x と y の場所を入れ替える。リーグ、枠（A1 など）、予選の対戦・時刻・審判が、そのまま相手のものになる
// 結果が入っている2チームの試合は、相手が変わるので結果を消す。戻り値は { patch, count: 変わる試合の数, lost: 消える結果の数 }
export function swapTeams(T, x, y) {
  const a = T.teams[x], b = T.teams[y], X = `T:${x}`, Y = `T:${y}`, patch = {};
  const flip = r => r === X ? Y : r === Y ? X : r;
  // 枠の番号は登録順で決まるので、順番も入れ替える。順番が同じ値なら、並びが変わらないよう少しだけずらす
  const same = (a.order ?? 0) === (b.order ?? 0);
  Object.assign(patch, { [`teams.${x}.g`]: b.g || '', [`teams.${y}.g`]: a.g || '', [`teams.${x}.order`]: (b.order ?? 0) + (same && x < y ? .5 : 0), [`teams.${y}.order`]: (a.order ?? 0) + (same && y < x ? .5 : 0) });
  let count = 0, lost = 0;
  for (const m of leagueMatches(T)) {
    for (const k of ['h', 'a', 'ref']) if (flip(m[k]) !== m[k]) patch[`matches.${m.id}.${k}`] = flip(m[k]);
    if (![m.h, m.a].some(r => r === X || r === Y)) continue;
    count++;
    // 2チームの直接対決は、組み合わせが同じなので、結果も含めてそのまま残す
    if ([X, Y].includes(m.h) && [X, Y].includes(m.a)) {
      delete patch[`matches.${m.id}.h`];
      delete patch[`matches.${m.id}.a`];
    } else if (played(m)) {
      lost++;
      for (const k of ['hs', 'as']) patch[`matches.${m.id}.${k}`] = null;
    }
  }
  return { patch, count, lost };
}

// チームを別のリーグ（g。'' ならグループなし）へ移す。前のリーグの対戦を消し、移した先のチームとの対戦を作って入れる
// 戻り値は { patch, removed: { 試合id: true }, lost: 消える結果の数, added, rest: 時刻が未定の試合の数, end: 予選が終わる時刻 }
export function moveTeam(T, id, g) {
  const patch = {}, me = `T:${id}`, all = leagueMatches(T), gone = all.filter(m => [m.h, m.a].includes(me));
  const order = Math.max(Date.now(), ...list(T.teams).map(t => (t.order ?? 0) + 1));
  const removed = Object.fromEntries(gone.map(m => [m.id, true]));
  const U = { ...T, teams: { ...T.teams, [id]: { ...T.teams[id], g, order } }, matches: Object.fromEntries(Object.entries(T.matches).filter(([k]) => !removed[k])) };
  Object.assign(patch, { [`teams.${id}.g`]: g, [`teams.${id}.order`]: order });
  for (const m of gone) patch[`matches.${m.id}`] = null;
  const items = !g || !all.length ? [] : missingPairs(U, g).map(([h, a]) => [`T:${h}`, `T:${a}`]).filter(p => p.includes(me)).map(([h, a]) => ({ id: uid('m'), k: 'g', g, h, a }));
  // 空いた行も使えるよう、行は元の日程のまま残す
  const V = { ...U, schedule: { courts: courtsOf(T), days: Object.fromEntries(cupDates(T).map(d => [d, dayRows(T, d).map(({ t, k }) => ({ t, k }))])) } };
  const { placed, rest, schedule } = addLeague(V, items);
  for (const { id: mid, ...m } of items) patch[`matches.${mid}`] = { ...m, date: '', time: '', court: '', ...placed[mid] };
  if (all.length) patch.schedule = schedule;
  const W = { ...V, schedule, matches: { ...U.matches, ...Object.fromEntries(items.map(m => [m.id, patch[`matches.${m.id}`]])) } };
  return { patch, removed, lost: gone.filter(played).length, added: items.length, rest: rest.length, end: timeOf(W, 'g')?.end || '' };
}

// 試合を別のマス（to は { date, time, court }）へ動かす。試合が入っていれば、場所を入れ替える。戻り値は { patch, other } または { error }
export function moveMatch(T, id, to) {
  const ms = list(T.matches).filter(m => !isOut(m)), m = ms.find(x => x.id === id), from = slotOf(m);
  const other = to.id ? ms.find(x => x.id === to.id) : ms.find(x => x.id !== id && isSet(x) && x.date === to.date && x.time === to.time && x.court === to.court);
  const at = { [id]: other ? slotOf(other) : slotOf(to), ...(other ? { [other.id]: from } : {}) };
  const after = ms.map(x => ({ ...x, ...at[x.id] })), R = resolver(T), when = x => `${x.date} ${x.time}`;
  for (const x of after.filter(y => at[y.id] && isSet(y))) {
    const mine = [x.h, x.a].map(r => R.side(r).id).filter(Boolean);
    const hit = after.filter(y => y.id !== x.id && isSet(y) && when(y) === when(x)).flatMap(y => [y.h, y.a]).map(r => R.side(r).id).find(t => t && mine.includes(t));
    if (hit) return { error: `「${T.teams[hit].name}」が、${x.time} に2試合になります` };
    // 「試合1の勝者」などの枠がある試合は、元の試合より後でなければならない
    const source = after.find(y => isSet(y) && [x.h, x.a].some(r => r === `W:${y.id}` || r === `L:${y.id}`) && when(y) >= when(x));
    const next = after.find(y => isSet(y) && [y.h, y.a].some(r => r === `W:${x.id}` || r === `L:${x.id}`) && when(y) <= when(x));
    if (source) return { error: `試合${x.no}は、試合${source.no}の結果で相手が決まるため、それより後の時刻にしてください` };
    if (next) return { error: `試合${next.no}は、試合${x.no}の結果で相手が決まるため、試合${x.no}はそれより前の時刻にしてください` };
  }
  // 予選は、順位で相手が決まる決勝の試合より前に終わらなければならない
  const crossed = xs => {
    const g = xs.filter(x => x.k === 'g' && isSet(x)).map(when).sort().pop();
    return !!g && xs.some(x => x.k === 'b' && isSet(x) && [x.h, x.a].some(r => r.startsWith('G:')) && when(x) <= g);
  };
  if (crossed(after) && !crossed(ms)) return { error: '予選の試合は、決勝トーナメントが始まる前の時刻にしてください' };
  const patch = Object.fromEntries(Object.entries(at).flatMap(([k, v]) => Object.entries(v).map(([p, x]) => [`matches.${k}.${p}`, x])));
  return { patch, other };
}
