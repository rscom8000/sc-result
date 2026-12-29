// チームのロゴ
//
//   チームの logo は画像のid。画像は logos/{id} に1枚ずつ保存する（同じ画像は何チームで使っても1枚）
//   idは画像の中身から作るので、同じidの画像が後から変わることはない
//   リフレのチームは、登録していなければサイトの logo.png を使う

import { nameKey, isTempName } from './suggest.js';
import { DEL } from './store.js';

export const isLogoId = v => typeof v === 'string' && /^l[0-9a-f]{16}$/.test(v);
// 保存してある画像として使ってよい文字列か
export const isLogoData = v => typeof v === 'string' && /^data:image\/(webp|png);base64,[A-Za-z0-9+/=]+$/.test(v);

// 登録しなくても使えるロゴ。TEAM re-F-re SC、TEAMリフレSC A など
export const ownLogo = name => /^(team)?(リフレ|refre)sc/.test(nameKey(name)) ? 'logo.png' : '';

// 同じクラブか比べるための形。「FCアビリスタ M」と「FCアビリスタ H」のような、最後の1文字だけの区別をなくす
export function clubKey(name) {
  const all = nameKey(name), club = nameKey(String(name ?? '').normalize('NFKC').trim().replace(/[\s・\-‐_]+[A-Za-z]$/, ''));
  return club.length >= 3 ? club : all;
}

// 「自動」で別のグループに分けるために、ほとんど同じ名前のチームをまとめる形。後ろの「A」「B」「Aチーム」「1」「U-12」「ホワイト」「Jr」などをなくす
const TAIL = [/チーム$/, /(^|[^A-Za-z])team$/i, /(^|[^A-Za-z])(?:I{1,3}|IV)$/, /(^|[^A-Za-z])[A-Za-z]$/, /(FC|SC)[A-E]$/, /(^|[^A-Za-z])U-?\d{1,2}$/i, /()\d{1,2}(?:st|nd|rd|th)?$/i, /(^|[^A-Za-z])jr$/i, /ジュニア$/,
  /(?:トップ|ファースト|セカンド|サード|ホワイト|ブルー|レッド|イエロー|ブラック|グリーン|オレンジ|ピンク|ネイビー|ゴールド|シルバー)$/, /(^|[^A-Za-z])(?:white|blue|red|yellow|black|green|orange|pink|navy|gold|silver)$/i, /\s[赤青白黄黒緑紅紺]$/];
export function familyKey(name) {
  if (ownLogo(name)) return 'リフレ'; // 「TEAM re-F-re SC」と「TEAMリフレSC A」も同じ
  const trim = s => s.replace(/[\s・.\-‐_/]+$/, ''), few = s => /^(?:fc|sc|jfc|jsc)?$/.test(nameKey(s)); // few は、名前として残らないもの
  let s = trim(String(name ?? '').normalize('NFKC').replace(/[()[\]「」『』【】<>《》≪≫"']/g, ' '));
  for (let again = true; again;) {
    again = false;
    for (const tail of TAIL) {
      const next = trim(s.replace(tail, (all, before) => typeof before === 'string' ? before : ''));
      if (next !== s && !few(next)) { s = next; again = true; }
    }
  }
  return nameKey(s) || nameKey(name);
}

// 確認済みのカップ戦のデータ T に、元のデータ raw からロゴのidを足す
export function withLogos(T, raw) {
  for (const [id, t] of Object.entries(T?.teams || {})) if (isLogoId(raw.teams[id].logo)) t.logo = raw.teams[id].logo;
  return T;
}

// 過去のカップ戦から、チームを新しい順に取り出す。戻り値は [{ name, logo }]（ロゴがなければ logo は ''）。仮の名前は除く
export const pastTeams = cups => [...cups].sort((a, b) => String(b?.start || '').localeCompare(String(a?.start || '')))
  .flatMap(c => Object.values(c?.teams || {})).filter(t => typeof t?.name === 'string' && nameKey(t.name) && !isTempName(t.name))
  .map(({ name, logo }) => ({ name: name.trim(), logo: isLogoId(logo) ? logo : '' }));
// 書き方だけが違う名前を1つにまとめる。先にあるほうを残し、ロゴがなければ、後のもののロゴを使う
export function mergeTeams(teams) {
  const out = new Map();
  for (const t of teams) {
    const key = nameKey(t.name), had = out.get(key);
    if (!had) out.set(key, { name: t.name, logo: t.logo || '' }); else had.logo ||= t.logo || '';
  }
  return [...out.values()];
}

// 名前からロゴを探す。同じ名前がなければ、同じクラブのロゴを使う。なければ ''
export function findLogo(known, name) {
  const has = key => known.find(t => t.logo && key(t.name) && key(t.name) === key(name))?.logo;
  return has(nameKey) || has(clubKey) || '';
}

// チームの登録や名前の変更（patch）に、知っているロゴを足す。teams は変更する前のチーム、known は [{ name, logo }]
// 別のクラブの名前に変えたのにロゴが見つからないときは、前のクラブのロゴを外す
export function addKnownLogos(patch, teams, known) {
  const out = { ...patch };
  for (const [path, v] of Object.entries(patch)) {
    const [, id, name] = path.match(/^teams\.([^.]+)(\.name)?$/) || [], at = `teams.${id}.logo`;
    if (!id || typeof v !== (name ? 'string' : 'object') || at in patch) continue;
    const old = teams[id], logo = findLogo(known, name ? v : v.name);
    if (!name) { if (logo && !v.logo) out[path] = { ...v, logo }; continue; }
    if (!old || old.name === v) continue;
    const a = nameKey(old.name), b = nameKey(v);
    if (logo && logo !== old.logo) out[at] = logo;
    else if (!logo && old.logo && !a.includes(b) && !b.includes(a)) out[at] = DEL;
  }
  return out;
}

// ---------- 画像 ----------

const SIZE = 128; // 保存する画像の、長いほうの辺（ピクセル）

// 画像のまわりの余白を除いた範囲 { x, y, w, h }。四隅が同じ色（か透明）のときだけ、その色を余白とみなす
export function trimBox(px, w, h) {
  const at = (x, y) => (y * w + x) * 4;
  const same = (i, j) => (px[i + 3] < 16 && px[j + 3] < 16) || [0, 1, 2, 3].every(k => Math.abs(px[i + k] - px[j + k]) <= 16);
  const all = { x: 0, y: 0, w, h };
  if (![at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)].every(i => same(0, i))) return all;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!same(0, at(x, y))) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return x1 < 0 ? all : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// 選んだ画像ファイルを、余白を除いて小さくする。戻り値は { id, data }。画像として読めなければエラーになる
export async function readLogo(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode();
    const draw = (w, h, ...from) => {
      const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }), g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      g.drawImage(...from, 0, 0, c.width, c.height);
      return [c, g];
    };
    // 大きさの書かれていないSVGは 512 とみなす
    const w = img.naturalWidth || 512, h = img.naturalHeight || 512, k = Math.min(1, 1024 / Math.max(w, h));
    const [big, g] = draw(w * k, h * k, img);
    const b = trimBox(g.getImageData(0, 0, big.width, big.height).data, big.width, big.height), s = Math.min(1, SIZE / Math.max(b.w, b.h));
    const [small] = draw(b.w * s, b.h * s, big, b.x, b.y, b.w, b.h);
    // WebPで保存できないブラウザー（Safari）では、自動でPNGになる
    const data = small.toDataURL('image/webp', .9);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)));
    return { id: `l${Array.from(hash.slice(0, 8), n => n.toString(16).padStart(2, '0')).join('')}`, data };
  } finally { URL.revokeObjectURL(url); }
}

// 保存してある画像を、img の src に使えるURLにする
export const logoUrl = async data => URL.createObjectURL(await (await fetch(data)).blob());
