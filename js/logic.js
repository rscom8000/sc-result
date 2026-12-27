// 順位・トーナメントの計算だけを行うファイル（画面や保存には触れない）
//
// 大会データ T の形
//   teams:    { id: { name, color, g, order } }            g = 所属グループのid
//   groups:   { id: { name, order } }
//   brackets: { id: { name, size, start, order } }         start = 最終順位の始まり
//   matches:  { id: { k:'g', g, h, a, ... } }              リーグ戦
//             { id: { k:'b', b, r, i, no, third, h, a } }  トーナメント戦
//   対戦枠 h / a は文字列
//     T:チームid / G:グループid:順位 / W:試合id（勝者） / L:試合id（敗者） / BYE（不戦勝） / ''（未定）

export const uid = p => p + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => (b % 36).toString(36)).join('');

export const list = map => Object.entries(map || {})
  .map(([id, v]) => ({ id, ...v }))
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.id < b.id ? -1 : 1));

const isNum = v => typeof v === 'number' && Number.isFinite(v);
export const played = m => isNum(m.hs) && isNum(m.as);
const teamOf = ref => (ref || '').startsWith('T:') ? ref.slice(2) : null;

export const byTime = (a, b) =>
  (a.date || '9999').localeCompare(b.date || '9999') ||
  (a.time || '99:99').localeCompare(b.time || '99:99') ||
  String(a.court || '').localeCompare(String(b.court || ''), 'ja', { numeric: true }) ||
  (a.no ?? 0) - (b.no ?? 0) || (a.id < b.id ? -1 : 1);

export const groupMatches = (T, gid) =>
  list(T.matches).filter(m => m.k === 'g' && m.g === gid);

// ---------- 順位表 ----------

function tally(ids, matches, pt) {
  const rows = new Map(ids.map(id => [id, { id, n: 0, pts: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, form: [] }]));
  for (const m of matches) {
    const h = rows.get(teamOf(m.h)), a = rows.get(teamOf(m.a));
    if (!h || !a || h === a || !played(m)) continue;
    for (const [me, f, g] of [[h, m.hs, m.as], [a, m.as, m.hs]]) {
      const res = f > g ? 'w' : f < g ? 'l' : 'd';
      me.n++; me[res]++; me.gf += f; me.ga += g; me.gd = me.gf - me.ga;
      me.pts += pt[res]; me.form.push(res);
    }
  }
  return [...rows.values()];
}

const compare = (a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf;

function clusters(rows) {
  const out = [];
  for (const r of [...rows].sort(compare)) {
    const last = out[out.length - 1];
    if (last && compare(last[0], r) === 0) last.push(r); else out.push([r]);
  }
  return out;
}

// 勝点・得失点差・総得点が並んだチーム同士の試合だけで比べ直す
function headToHead(ids, matches, pt) {
  if (ids.length < 2) return [ids];
  const sub = clusters(tally(ids, matches, pt));
  if (sub.length === 1) return [ids];
  return sub.flatMap(c => headToHead(c.map(r => r.id), matches, pt));
}

export function standings(T, gid) {
  const ids = list(T.teams).filter(t => t.g === gid).map(t => t.id);
  const matches = groupMatches(T, gid).sort(byTime);
  const pt = { w: T.win ?? 3, d: T.draw ?? 1, l: T.loss ?? 0 };
  const all = tally(ids, matches, pt);
  const byId = new Map(all.map(r => [r.id, r]));
  const rows = [];
  for (const c of clusters(all)) {
    for (const same of headToHead(c.map(r => r.id), matches, pt)) {
      const rank = rows.length + 1;
      for (const id of same) rows.push({ ...byId.get(id), rank, tie: same.length > 1 });
    }
  }
  const left = matches.filter(m => !played(m)).length;
  return { rows, left, total: matches.length, done: matches.length > 0 && left === 0 };
}

// ---------- トーナメント ----------

// 1回の描画のあいだ使い回す計算結果つきの参照係
export function resolver(T) {
  const st = {}, seen = {};
  const table = gid => st[gid] ??= standings(T, gid);

  function side(ref) {
    if (!ref) return { id: null, label: '未定' };
    if (ref === 'BYE') return { id: null, bye: true, label: '不戦勝' };
    const [kind, key, rank] = ref.split(':');
    if (kind === 'T') return T.teams?.[key] ? { id: key, label: T.teams[key].name } : { id: null, label: '未定' };
    if (kind === 'G') {
      const g = T.groups?.[key];
      if (!g) return { id: null, label: '未定' };
      const label = `${g.name} ${rank}位`;
      const s = table(key);
      if (!s.done) return { id: null, label };
      const row = s.rows.find(r => r.rank === +rank && !r.tie);
      if (row) return { id: row.id, label: T.teams[row.id].name, from: label };
      const tied = s.rows[+rank - 1]?.tie;
      return { id: null, label: tied ? `${label}（同順位）` : label, tied };
    }
    if (kind === 'W' || kind === 'L') {
      const m = T.matches?.[key];
      if (!m) return { id: null, label: '未定' };
      const label = `試合${m.no}の${kind === 'W' ? '勝者' : '敗者'}`;
      const o = outcome(key);
      const r = o && (kind === 'W' ? o.win : o.lose);
      return r ? { ...r, from: label } : { id: null, label };
    }
    return { id: null, label: '未定' };
  }

  function outcome(mid) {
    if (mid in seen) return seen[mid];
    seen[mid] = null; // 循環した参照で止まらなくなるのを防ぐ
    const m = T.matches[mid], h = side(m.h), a = side(m.a);
    let r = null;
    if (h.bye || a.bye) {
      const win = h.bye ? a : h;
      if (win.id || win.bye) r = { win, lose: h.bye ? h : a, w: h.bye ? 'a' : 'h', walk: true };
    } else if (played(m)) {
      const d = m.hs - m.as || (isNum(m.hp) && isNum(m.ap) ? m.hp - m.ap : 0);
      if (d) r = d > 0 ? { win: h, lose: a, w: 'h' } : { win: a, lose: h, w: 'a' };
    }
    return seen[mid] = r;
  }

  return { side, outcome, table };
}

export const bracketMatches = (T, bid) =>
  list(T.matches).filter(m => m.k === 'b' && m.b === bid).sort((a, b) => a.no - b.no);

export function roundName(size, r, third) {
  if (third) return '3位決定戦';
  const n = size / 2 ** r;
  return n === 2 ? '決勝' : n === 4 ? '準決勝' : n === 8 ? '準々決勝' : `${r + 1}回戦`;
}

// 強い順の番号が決勝まで当たりにくい並び（8なら 1-8, 4-5, 2-7, 3-6）
export function seedOrder(size) {
  let o = [1];
  while (o.length < size) {
    const n = o.length * 2 + 1;
    o = o.flatMap(s => [s, n - s]);
  }
  return o;
}

// グループの順位から枠を自動で並べる。足りない枠は不戦勝にする
export function autoSlots(T, size, fromRank = 1) {
  const groups = list(T.groups).map(g => ({ id: g.id, n: list(T.teams).filter(t => t.g === g.id).length }));
  const max = Math.max(0, ...groups.map(g => g.n));
  const seeds = [];
  for (let r = fromRank; r <= max && seeds.length < size; r++)
    for (const g of groups) if (g.n >= r && seeds.length < size) seeds.push(`G:${g.id}:${r}`);
  if (seeds.length < 2) return Array(size).fill('');
  const slots = seedOrder(size).map(s => seeds[s - 1] || 'BYE');
  // 参加が半分以下だと不戦勝同士になるので、その場合は手で選んでもらう
  return slots.map((s, i) => s === 'BYE' && slots[i ^ 1] === 'BYE' ? '' : s);
}

export function buildBracket(bid, size, third, slots) {
  const out = {}, ids = [];
  let no = 1, rounds = Math.log2(size);
  for (let r = 0; r < rounds; r++) {
    ids[r] = [];
    const n = size / 2 ** (r + 1);
    if (r === rounds - 1 && third) {
      const [x, y] = ids[r - 1];
      out[uid('m')] = { k: 'b', b: bid, r, i: 1, third: true, no: no++, h: `L:${x}`, a: `L:${y}` };
    }
    for (let i = 0; i < n; i++) {
      const id = uid('m');
      ids[r].push(id);
      out[id] = {
        k: 'b', b: bid, r, i, no: no++,
        h: r ? `W:${ids[r - 1][i * 2]}` : slots[i * 2] || '',
        a: r ? `W:${ids[r - 1][i * 2 + 1]}` : slots[i * 2 + 1] || '',
      };
    }
  }
  return out;
}

// ---------- 最終順位 ----------

export function finalRanks(T, R = resolver(T)) {
  const brackets = list(T.brackets);
  const out = [];
  if (!brackets.length) {
    const groups = list(T.groups);
    if (groups.length !== 1) return out;
    const s = R.table(groups[0].id);
    return s.rows.map(r => ({ rank: r.rank, tie: r.tie, id: s.done ? r.id : null, label: '未定', src: groups[0].name }));
  }
  for (const b of brackets) {
    const ms = bracketMatches(T, b.id), start = b.start || 1;
    if (isPlace(b)) {
      // 順位別トーナメント：順位が決まる試合ごとに、勝者・敗者の順位を入れる
      for (const m of ms) {
        if (!m.pw) continue;
        const o = R.outcome(m.id);
        for (const [rank, s] of [[m.pw, o?.win], [m.pl, o?.lose]]) {
          if (!s?.bye) out.push({ rank, tie: false, id: s?.id || null, label: s?.label || '未定', src: m.rn || b.name });
        }
      }
      continue;
    }
    const hasThird = ms.some(m => m.third);
    const put = (rank, s, tie) => {
      if (!s?.bye) out.push({ rank: start + rank - 1, tie, id: s?.id || null, label: s?.label || '未定', src: b.name });
    };
    for (const m of ms) {
      const o = R.outcome(m.id);
      // 相手が不戦勝枠なら、勝者が未定でも敗者の順位は存在しない
      const bye = [m.h, m.a].includes('BYE') ? { bye: true } : null;
      const n = b.size / 2 ** (m.r + 1);
      if (m.third) { put(3, o?.win); put(4, o?.lose); }
      else if (n === 1) { put(1, o?.win); put(2, o?.lose); }
      else if (n === 2 && hasThird) continue;
      else put(n + 1, o?.lose || bye, true);
    }
  }
  return out.sort((a, b) => a.rank - b.rank);
}

// ---------- 総当たりと時間割 ----------

export function roundRobin(ids) {
  const t = [...ids];
  if (t.length % 2) t.push(null);
  const pairs = [];
  for (let r = 0; r < t.length - 1; r++) {
    for (let i = 0; i < t.length / 2; i++) {
      const x = t[i], y = t[t.length - 1 - i];
      if (x && y) pairs.push(r % 2 ? [y, x] : [x, y]);
    }
    t.splice(1, 0, t.pop());
  }
  return pairs;
}

export function missingPairs(T, gid) {
  const key = (a, b) => [a, b].sort().join();
  const have = new Set(groupMatches(T, gid).map(m => key(teamOf(m.h), teamOf(m.a))));
  return roundRobin(list(T.teams).filter(t => t.g === gid).map(t => t.id)).filter(p => !have.has(key(...p)));
}

const toMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const toStr = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

// 空いているコートへ順に割り当てる。同じ時刻に同じチームは入れず、連戦もできるだけ避ける
export function assignTimes(T, pairs, { date, from, last, step, courts }) {
  const queue = pairs.map(([h, a]) => ({ h, a })), out = [];
  const existing = list(T.matches).filter(m => m.date === date && m.time);
  const busyAt = t => new Set(existing.filter(m => m.time === t).flatMap(m => [teamOf(m.h), teamOf(m.a)]).filter(Boolean));
  let prev = new Set();
  for (let t = toMin(from); t <= toMin(last) && queue.length; t += step) {
    const time = toStr(t), busy = busyAt(time);
    for (const court of courts) {
      if (existing.some(m => m.time === time && String(m.court) === court)) continue;
      const free = q => !busy.has(q.h) && !busy.has(q.a);
      let i = queue.findIndex(q => free(q) && !prev.has(q.h) && !prev.has(q.a));
      if (i < 0) i = queue.findIndex(free);
      if (i < 0) break;
      const [q] = queue.splice(i, 1);
      busy.add(q.h).add(q.a);
      out.push({ ...q, date, time, court });
    }
    prev = busy;
  }
  return { placed: out, rest: queue };
}

// チームの色の候補
export const COLORS = ['#d7263d', '#1b6ca8', '#f2b705', '#2e8b57', '#7b3fa0', '#e8731a', '#17a2a2', '#5b4636', '#c2185b', '#3d4f9f', '#8aa61d', '#4a4a4a'];

// ---------- 閲覧モードと編集モードのURL ----------
// 編集モード（従来のURL）: #<カップ戦ID>/<タブ>
// 閲覧モード（公開用・編集不可）: #v または #v/<カップ戦ID>/<タブ>
export const VIEW_PREFIX = 'v';

export function parseRoute(hash) {
  const parts = String(hash || '').replace(/^#/, '').split('/');
  const view = parts[0] === VIEW_PREFIX;
  const rest = view ? parts.slice(1) : parts;
  let tid = rest[0] || '';
  try { tid = decodeURIComponent(tid); } catch { /* そのまま使う */ }
  return { view, tid, tab: rest[1] || '' };
}

// 画面内リンク用のハッシュ。閲覧モードでは必ず v/ を付けて、閲覧モードのまま移動する
export function routeHash(view, tid = '', tab = '') {
  const segs = view ? [VIEW_PREFIX] : [];
  if (tid) segs.push(encodeURIComponent(tid), tab || 'games');
  return segs.length ? '#' + segs.join('/') : '';
}

// 編集操作（登録・編集・削除・QRポスター作成）ができるのは、編集モードで、Googleログイン済みの編集者だけ
export function canEditInMode(viewMode, admin) {
  return !viewMode && !!admin;
}

// 編集モードと閲覧モードを切り替えられるのは編集者だけ（閲覧モードでも、編集者なら編集モードへ戻れる）
export function canSwitchMode(admin) {
  return !!admin;
}

// 切り替えた先のハッシュ。同じカップ戦・同じタブのまま、モードだけを変える
export function switchModeHash(hash) {
  const { view, tid, tab } = parseRoute(hash);
  return routeHash(!view, tid, tab) || '#';
}

// ---------- 順位別トーナメント ----------
//
// 順位別トーナメント（brackets[id].fmt === 'place'）は、試合ごとに
//   rn: 試合の呼び名（例「5・6位決定戦」）
//   pw / pl: 勝者と敗者に決まる最終順位（順位が決まらない試合では付けない）
// を持つ。従来の4/8/16チームのトーナメントには fmt がなく、計算も表示も変わらない。

export const isPlace = b => b?.fmt === 'place';

export const PLACE_PRESETS = [
  ['same', '同じ順位どうしの順位決定戦（2リーグ：1位どうし、2位どうし…）'],
  ['cw-upper', '8チーム・5〜8位も決定（CITY WORLD 上位）'],
  ['cw-lower', '8チーム下位・9〜16位を決定（CITY WORLD 下位）'],
  ['quad', '4リーグ×4チーム・24試合で1〜16位を決定'],
];

// グループ名の頭の文字（Aリーグ → A）。英字がなければ並び順で A, B, C…
export function groupLetters(T) {
  return list(T.groups).map((g, i) => {
    const m = String(g.name || '').normalize('NFKC').match(/[A-Za-z]/);
    return { id: g.id, name: g.name, letter: m ? m[0].toUpperCase() : String.fromCharCode(65 + i), n: list(T.teams).filter(t => t.g === g.id).length };
  });
}

// 順位決定戦の組み合わせを作る。戻り値は { matches } または { error }
// start は最終順位の始まり（下位トーナメントなら 9）
export function buildPlacement(T, bid, preset, start = 1) {
  const gs = groupLetters(T);
  const G = (gi, r) => gs[gi] ? `G:${gs[gi].id}:${r}` : '';
  const out = {};
  let no = 1;
  const add = (rn, h, a, pw, pl) => {
    const id = uid('m');
    out[id] = { k: 'b', b: bid, no: no++, rn, h, a, ...(pw ? { pw, pl } : {}) };
    return id;
  };
  const S = start;
  if (preset === 'same') {
    if (gs.length < 2) return { error: 'リーグ（グループ）が2つ以上必要です' };
    const max = Math.max(...gs.map(g => g.n));
    for (let r = 1; r <= max; r++) {
      const has = gs.map((g, i) => i).filter(i => gs[i].n >= r);
      for (let k = 0; k + 1 < has.length; k += 2) {
        const [x, y] = [has[k], has[k + 1]];
        // 2リーグなら 1位どうしが1・2位、2位どうしが3・4位…
        const base = S + (r - 1) * (has.length - (has.length % 2)) + k * 2;
        add(`${r}位決定戦`, G(x, r), G(y, r), base, base + 1);
      }
    }
    if (!no || no === 1) return { error: '順位決定戦を作れる組み合わせがありません' };
    return { matches: out, size: Object.keys(out).length * 2 };
  }
  if (preset === 'cw-upper' || preset === 'cw-lower') {
    if (gs.length < 4) return { error: 'リーグ（グループ）が4つ必要です' };
    const lower = preset === 'cw-lower';
    const first = lower
      ? [[G(0, 3), G(1, 4)], [G(2, 3), G(3, 4)], [G(0, 4), G(1, 3)], [G(2, 4), G(3, 3)]]
      : [[G(0, 1), G(1, 2)], [G(0, 2), G(1, 1)], [G(2, 1), G(3, 2)], [G(2, 2), G(3, 1)]];
    const q = first.map(([h, a], i) => add('1回戦', h, a));
    const tag = lower ? '下位' : '上位';
    // 上位は①と③、②と④の勝者・敗者どうし。下位（写真2）は⑨と⑩、⑪と⑫の勝者・敗者どうし
    const [x, y] = lower ? [1, 2] : [2, 1];
    const w1 = add(`${tag} 勝者戦`, `W:${q[0]}`, `W:${q[x]}`);
    const w2 = add(`${tag} 勝者戦`, `W:${q[y]}`, `W:${q[3]}`);
    const l1 = add(`${tag} 敗者戦`, `L:${q[0]}`, `L:${q[x]}`);
    const l2 = add(`${tag} 敗者戦`, `L:${q[y]}`, `L:${q[3]}`);
    add(`${S}・${S + 1}位決定戦`, `W:${w1}`, `W:${w2}`, S, S + 1);
    add(`${S + 2}・${S + 3}位決定戦`, `L:${w1}`, `L:${w2}`, S + 2, S + 3);
    add(`${S + 4}・${S + 5}位決定戦`, `W:${l1}`, `W:${l2}`, S + 4, S + 5);
    add(`${S + 6}・${S + 7}位決定戦`, `L:${l1}`, `L:${l2}`, S + 6, S + 7);
    return { matches: out, size: 8 };
  }
  if (preset === 'quad') {
    if (gs.length < 4) return { error: 'リーグ（グループ）が4つ必要です' };
    // 写真4・5の「順位別トーナメント」と同じ試合番号・組み合わせ
    const m = {};
    m[1] = add('9〜16位 1回戦', G(0, 3), G(1, 4));   // A3 vs B4
    m[2] = add('9〜16位 1回戦', G(2, 3), G(3, 4));   // C3 vs D4
    m[3] = add('9〜16位 1回戦', G(1, 3), G(0, 4));   // B3 vs A4
    m[4] = add('1〜8位 1回戦', G(0, 1), G(1, 2));    // A1 vs B2
    m[5] = add('1〜8位 1回戦', G(2, 1), G(3, 2));    // C1 vs D2
    m[6] = add('9〜16位 1回戦', G(3, 3), G(2, 4));   // D3 vs C4
    m[7] = add('1〜8位 1回戦', G(1, 1), G(0, 2));    // B1 vs A2
    m[8] = add('1〜8位 1回戦', G(3, 1), G(2, 2));    // D1 vs C2
    m[9] = add('13〜16位 準決勝', `L:${m[1]}`, `L:${m[2]}`);
    m[10] = add('9〜12位 準決勝', `W:${m[1]}`, `W:${m[2]}`);
    m[11] = add('9〜12位 準決勝', `W:${m[3]}`, `W:${m[6]}`);
    m[12] = add('13〜16位 準決勝', `L:${m[3]}`, `L:${m[6]}`);
    m[13] = add('1〜4位 準決勝', `W:${m[4]}`, `W:${m[5]}`);
    m[14] = add('5〜8位 準決勝', `L:${m[4]}`, `L:${m[5]}`);
    m[15] = add('5〜8位 準決勝', `L:${m[7]}`, `L:${m[8]}`);
    m[16] = add('1〜4位 準決勝', `W:${m[7]}`, `W:${m[8]}`);
    add(`${S + 12}・${S + 13}位決定戦`, `W:${m[9]}`, `W:${m[12]}`, S + 12, S + 13);
    add(`${S + 14}・${S + 15}位決定戦`, `L:${m[9]}`, `L:${m[12]}`, S + 14, S + 15);
    add(`${S + 8}・${S + 9}位決定戦`, `W:${m[10]}`, `W:${m[11]}`, S + 8, S + 9);
    add(`${S + 10}・${S + 11}位決定戦`, `L:${m[10]}`, `L:${m[11]}`, S + 10, S + 11);
    add(`${S + 6}・${S + 7}位決定戦`, `L:${m[14]}`, `L:${m[15]}`, S + 6, S + 7);
    add(`${S}・${S + 1}位決定戦（決勝）`, `W:${m[13]}`, `W:${m[16]}`, S, S + 1);
    add(`${S + 2}・${S + 3}位決定戦`, `L:${m[13]}`, `L:${m[16]}`, S + 2, S + 3);
    add(`${S + 4}・${S + 5}位決定戦`, `W:${m[14]}`, `W:${m[15]}`, S + 4, S + 5);
    return { matches: out, size: 16 };
  }
  return { error: '形式を選んでください' };
}

// 審判の表示名。T:チームid / S:枠（A1など） / それ以外は入力した文字そのまま
export function refereeLabel(T, ref) {
  if (!ref) return '';
  if (ref.startsWith('T:')) return T.teams?.[ref.slice(2)]?.name || '';
  if (ref.startsWith('S:')) return ref.slice(2);
  return ref;
}

// ---------- グループの削除 ----------
//
// グループを削除すると、そのグループのチームと、そのグループのリーグ戦・それらのチームが出るリーグ戦をすべて削除する。
// 残る試合については、削除するチームを指す T:チームid の枠を「未定」に、削除するグループの G:グループid:順位 の枠を「未定」にし、
// 削除するチームが審判（ref が T:チームid）なら審判を外す。
// 審判の枠 S:A1 などはグループのidではなく文字（groupLetters）で決まるため、削除後に同じ文字が
// 別のグループを指すようになる場合や、どのグループの文字でもなくなる場合は審判を外す。
// 削除前から同じ文字のグループが複数あるときは、どのグループの枠か決められないので残す（ambiguousSlots で知らせる）。
//
// 戻り値: { patch, teams, matches, ambiguousSlots }
//   patch は { 'teams.t1': null, 'matches.m1.h': '' } のような形。null は削除（呼び出し側で DEL に置き換える）
const slotLetter = ref => {
  const m = /^S:([A-Z])\d+$/.exec(ref || '');
  return m ? m[1] : null;
};

export function planGroupDeletion(T, gid) {
  const patch = {}, ambiguousSlots = [];
  if (!T.groups?.[gid]) return { patch, teams: [], matches: [], ambiguousSlots };
  const teams = list(T.teams).filter(t => t.g === gid).map(t => t.id);
  const inGroup = new Set(teams);
  const teamRef = ref => (ref || '').startsWith('T:') && inGroup.has(ref.slice(2));
  const all = list(T.matches);
  const dropped = all.filter(m => m.k === 'g' && (m.g === gid || teamRef(m.h) || teamRef(m.a)));
  const dropIds = new Set(dropped.map(m => m.id));

  patch['groups.' + gid] = null;
  for (const id of teams) patch['teams.' + id] = null;
  for (const m of dropped) patch['matches.' + m.id] = null;

  // 削除後のグループの文字
  const groupsAfter = { ...T.groups };
  delete groupsAfter[gid];
  const before = groupLetters(T), after = groupLetters({ ...T, groups: groupsAfter });
  const owners = (gs, letter) => gs.filter(g => g.letter === letter).map(g => g.id);
  const clearSlot = ref => {
    const letter = slotLetter(ref);
    if (!letter) return false;
    const was = owners(before, letter);
    if (!was.length) return false;
    if (was.length > 1) {
      if (was.includes(gid) && !ambiguousSlots.includes(letter)) ambiguousSlots.push(letter);
      return false;
    }
    if (was[0] === gid) return true; // 持ち主のグループが消えた（残った文字はなくなるか別のグループのもの）
    // 持ち主が残っていても、並び順が変わって文字がずれたら外す
    return after.find(g => g.id === was[0])?.letter !== letter;
  };

  for (const m of all) {
    if (dropIds.has(m.id)) continue; // 削除する試合には項目の変更を書かない
    if (m.k === 'b') {
      for (const k of ['h', 'a']) {
        const r = m[k] || '';
        if (teamRef(r) || r.startsWith('G:' + gid + ':')) patch['matches.' + m.id + '.' + k] = '';
      }
    }
    if (m.ref && (teamRef(m.ref) || clearSlot(m.ref))) patch['matches.' + m.id + '.ref'] = null;
  }
  return { patch, teams, matches: dropped.map(m => m.id), ambiguousSlots };
}

// ---------- 試合形式とルール備考 ----------
//
// 任意の設定。未設定なら何も表示せず、これまでのカップ戦の見た目は変わらない。
//   予選（リーグ）: T.leaguePlay = { kind: 'one', min } または { kind: 'half', min, brk }、T.leagueRules = ルール備考
//   トーナメント:   brackets[id].play と brackets[id].rules（同じ形）
// 表示だけに使い、順位やトーナメントの計算には使わない。

export const PLAY_MINUTES = [10, 12, 15, 20, 25, 30];
export const PLAY_BREAKS = [3, 5, 10];
export const RULES_MAX = 500;
const PLAY_MIN_LIMIT = 120, BREAK_LIMIT = 60;

// 入力（kind: '' | 'one' | 'half'、分数は文字列）を確かめる。戻り値は { value } または { error }
// value は保存する形。未設定なら null
export function parsePlayFormat(kind, min, brk) {
  if (!kind) return { value: null };
  if (kind !== 'one' && kind !== 'half') return { error: '試合形式を選んでください' };
  const m = String(min ?? '').trim();
  if (!/^\d{1,3}$/.test(m) || +m < 1 || +m > PLAY_MIN_LIMIT) return { error: `試合時間は1〜${PLAY_MIN_LIMIT}分で入力してください` };
  if (kind === 'one') return { value: { kind: 'one', min: +m } };
  const b = String(brk ?? '').trim();
  if (!/^\d{1,2}$/.test(b) || +b > BREAK_LIMIT) return { error: `休憩は0〜${BREAK_LIMIT}分で入力してください` };
  return { value: { kind: 'half', min: +m, brk: +b } };
}

// 表示用の文字。例「20分1本」「15分ハーフ（休憩3分）」
export function playFormatLabel(p) {
  if (!p || typeof p !== 'object') return '';
  if (p.kind === 'one' && Number.isFinite(p.min)) return `${p.min}分1本`;
  if (p.kind === 'half' && Number.isFinite(p.min) && Number.isFinite(p.brk)) return `${p.min}分ハーフ（休憩${p.brk}分）`;
  return '';
}

// ルール備考。改行は残し、前後の空白だけ取る。長すぎれば { error }
export function parseRules(text) {
  const s = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  if (s.length > RULES_MAX) return { error: `ルール備考は${RULES_MAX}文字以内で入力してください` };
  return { value: s };
}

// 新しく作るカップ戦（予選リーグ）とトーナメントの試合形式の初期値。15分ハーフ（休憩3分）
export const DEFAULT_PLAY_FORMAT = Object.freeze({ kind: 'half', min: 15, brk: 3 });
