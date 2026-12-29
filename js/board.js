// 「チームと組み合わせ」の画面：リーグの枠（A1・A2…）と、枠に置くチーム
// 前半は計算だけ、後半はチームを指やマウスで動かす操作

import { list, uid, played, groupLetters } from './logic.js';
import { planGroups } from './plan.js';
import { pinReferees } from './referee.js';
import { isTempName } from './suggest.js';

// 登録済みのデータから、画面の最初の状態を作る。戻り値は { groups: [{ name, slots }], items: { チームid: { name, color } } }
//   slots は [{ name: 'A1', was: いま枠にいるチームのid, now: 置いてあるチームのid }]。仮の名前（チームA1 など）の枠は、空き（now が ''）とみなす
//   items は仮の名前を除くすべてのチーム
export function boardOf(T) {
  const teams = list(T.teams), temp = t => isTempName(t.name);
  return {
    groups: groupLetters(T).map(g => ({ name: g.name, slots: teams.filter(t => t.g === g.id).map((t, i) => ({ name: `${g.letter}${i + 1}`, was: t.id, now: temp(t) ? '' : t.id })) })),
    items: Object.fromEntries(teams.filter(t => !temp(t)).map(t => [t.id, { name: t.name, color: t.color }])),
  };
}

// 置いた結果を、保存用の変更にする（patch の null は「消す」）。戻り値は { patch, lost: 消える結果の数 }
//   slots はすべてのリーグの枠
// 枠にいたチームの予選の対戦・時刻・審判を、新しく置いたチームが引き継ぐ。時刻とコートは変わらない
// 枠から外したチームは「グループなし」に残り、空いた枠には仮の名前のチームを入れる
export function arrangeTeams(T, slots) {
  const patch = {}, to = {}, placed = new Set(slots.map(s => s.now)), temp = id => isTempName(T.teams[id]?.name);
  for (const s of slots) {
    const was = T.teams[s.was], order = was.order ?? 0;
    if (s.now === s.was || (!s.now && temp(s.was))) continue;
    const id = to[s.was] = s.now || uid('t');
    if (s.now) Object.assign(patch, { [`teams.${id}.g`]: was.g, [`teams.${id}.order`]: order });
    else patch[`teams.${id}`] = { name: `チーム${s.name}`, color: was.color, g: was.g, order };
  }
  for (const id of Object.keys(to)) {
    if (temp(id)) patch[`teams.${id}`] = null;
    else if (!placed.has(id)) patch[`teams.${id}.g`] = '';
  }

  // 決勝トーナメントでは、枠で決めた審判も直接選んだ対戦も、いまのチームのまま変えない（仮の名前のチームだけは、置いたチームに替える）
  for (const [path, ref] of Object.entries(pinReferees(T))) {
    const id = ref.slice(2);
    if (T.matches[path.split('.')[1]].k === 'b' && to[id] && !temp(id)) patch[path] = ref;
  }
  let lost = 0;
  for (const m of list(T.matches)) {
    const id = r => (r || '').startsWith('T:') ? r.slice(2) : '', moves = r => to[id(r)] && (m.k === 'g' || temp(id(r)));
    const next = r => moves(r) ? `T:${to[id(r)]}` : r, h = next(m.h), a = next(m.a);
    if (next(m.ref) !== m.ref) patch[`matches.${m.id}.ref`] = next(m.ref);
    // 2チームの場所が入れ替わっただけの直接対決は、組み合わせが同じなので、結果も含めてそのまま残す
    if ((h === m.h && a === m.a) || (h === m.a && a === m.h)) continue;
    if (h !== m.h) patch[`matches.${m.id}.h`] = h;
    if (a !== m.a) patch[`matches.${m.id}.a`] = a;
    if (played(m) && [m.h, m.a].some(r => moves(r) && !temp(id(r)))) {
      lost++;
      for (const k of ['hs', 'as']) patch[`matches.${m.id}.${k}`] = null;
    }
  }
  return { patch, lost };
}

// 変更を入れたデータを作る（元のデータは変えない）
export function applyPatch(T, patch) {
  const X = structuredClone(T);
  for (const [path, v] of Object.entries(patch)) {
    const keys = path.split('.'), last = keys.pop(), at = keys.reduce((o, k) => o[k] ??= {}, X);
    if (v === null) delete at[last]; else at[last] = structuredClone(v);
  }
  return X;
}

// 変更 a の後に変更 b を行うのと同じ変更を、1つにまとめる。Firestore は、親と子（teams.t1 と teams.t1.name）を同時に変えられないため
// T は a を行う前のデータ。まだ保存していないものを作って消すだけの変更は、なくなる
export function joinPatches(T, a, b) {
  const out = structuredClone(a), has = path => path.split('.').reduce((o, k) => o?.[k], T) !== undefined;
  for (const [path, v] of Object.entries(b)) {
    const parent = Object.keys(out).find(p => path.startsWith(`${p}.`));
    if (parent) {
      if (out[parent]) out[parent] = applyPatch(out[parent], { [path.slice(parent.length + 1)]: v });
      continue;
    }
    for (const p of Object.keys(out)) if (p.startsWith(`${path}.`)) delete out[p];
    if (v === null && !has(path)) delete out[path]; else out[path] = structuredClone(v);
  }
  return out;
}

// 「チームと組み合わせ」の画面で決めた内容を、保存用の変更にする。rows[グループの番号][枠の番号] は、置いたチームのid（空きは ''）
// 枠を増やす → チームを置く → 余った枠を減らす、の順に計算する。戻り値は { patch, lost: 消える結果の数, games: 減らした枠のなくなる対戦の数 } または { error }
export function planBoard(T, rows) {
  const had = groupLetters(T), sizes = rows.map(r => r.length);
  const full = Array.from({ length: Math.max(rows.length, had.length) }, (_, i) => Math.max(2, rows[i]?.length ?? 0, had[i]?.n ?? 0));
  const a = planGroups(T, full);
  if (a.error) return a;
  const A = applyPatch(T, a.patch), slots = boardOf(A).groups.flatMap((g, i) => g.slots.map((s, k) => ({ ...s, now: rows[i]?.[k] || '' })));
  const b = arrangeTeams(A, slots), B = applyPatch(A, b.patch), c = planGroups(B, sizes);
  if (c.error) return c;
  return { patch: joinPatches(T, joinPatches(T, a.patch, b.patch), c.patch), lost: b.lost, games: c.games };
}

// 同じグループにいる、ほとんど同じ名前のチームの組の数。0 なら、きれいに分かれている
export const clashes = (rows, family) => rows.reduce((sum, row) => {
  const keys = row.filter(Boolean).map(family);
  return sum + keys.filter((k, i) => keys.indexOf(k) < i).reduce((n, k, i, dup) => n + dup.slice(0, i + 1).filter(x => x === k).length, 0);
}, 0);

// 自動：チーム ids を、空きの枠へランダムに置いた rows を返す（元の rows は変えない）。もう置いてあるチームは動かさない
//   枠が余るときは、グループのチーム数がなるべく同じになるように、上の枠から使う。足りないときは、選ばれなかったチームが残る
//   ほとんど同じ名前（family(id) が同じ）のチームは、同じグループに入れない。グループの数より多くて分けられないときだけ、なるべく均等に入れる
export function shuffleBoard(rows, ids, family = id => id, random = Math.random) {
  const mix = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // 使う枠。seats は、グループごとの枠の番号
  const open = rows.map(r => r.flatMap((id, k) => id ? [] : [k])), seats = rows.map(() => []), filled = g => rows[g].filter(Boolean).length + seats[g].length;
  for (let n = 0; n < ids.length && open.some(ks => ks.length); n++) {
    const g = open.flatMap((ks, g) => ks.length ? [g] : []).reduce((a, b) => filled(b) < filled(a) ? b : a);
    seats[g].push(open[g].shift());
  }
  const n = seats.flat().length, placed = rows.flat().filter(Boolean);
  const attempt = () => {
    const out = rows.map(r => [...r]), put = rows.map(() => []), picked = mix(ids).slice(0, n);
    const size = Object.fromEntries([...picked, ...placed].map(id => [family(id), 0]));
    for (const id of [...picked, ...placed]) size[family(id)]++;
    // 同じ名前のチームが多いものから決める
    for (const id of picked.sort((a, b) => size[family(b)] - size[family(a)])) {
      const same = g => [...rows[g].filter(Boolean), ...put[g]].filter(x => family(x) === family(id)).length;
      const free = put.flatMap((p, g) => p.length < seats[g].length ? [g] : []), least = Math.min(...free.map(same));
      const from = free.filter(g => same(g) === least).flatMap(g => Array(seats[g].length - put[g].length).fill(g)); // 残りの枠が多いグループほど、選ばれやすくする
      put[from[Math.floor(random() * from.length)]].push(id);
    }
    put.forEach((p, g) => mix(p).forEach((id, i) => { out[g][seats[g][i]] = id; }));
    return out;
  };
  // きれいに分かれるまで引き直す。どうしても分けられないときは、いちばんましなものを使う
  // floor は、どう置いてもこれより減らせない重なりの数（グループの数より多いチームを、均等に入れたとき）
  const all = [...ids, ...placed].map(family), G = rows.length;
  const floor = ids.length > n ? 0 : [...new Set(all)].reduce((sum, k) => { const t = all.filter(x => x === k).length, q = Math.floor(t / G), r = t % G; return sum + (q * (q - 1) / 2) * (G - r) + (q * (q + 1) / 2) * r; }, 0);
  let best = attempt();
  for (let i = 0; i < 300 && clashes(best, family) > floor; i++) { const next = attempt(); if (clashes(next, family) < clashes(best, family)) best = next; }
  return best;
}

// ---------- 動かす操作 ----------

const HOLD = 200; // 指で押さえてから動かせるようになるまでの時間（ミリ秒）。すぐに動かした指は、画面のスクロールになる

// root の中の data-item（動かすもの）を、data-drop（置く場所）へ動かせるようにする
//   onDrop(item, drop): 置いたとき。それぞれ data-item と data-drop の値
//   onTap(el):          動かさずに押したとき
export function wireDrag(root, { onDrop, onTap }) {
  const view = root.closest('dialog');
  let now = null, skip = false; // now は、押さえているもの（ghost は動かしているあいだの見本、over は真下の置く場所）

  const aim = () => {
    const at = document.elementFromPoint(now.x, now.y)?.closest('[data-drop]'), over = at && root.contains(at) ? at : null;
    if (over !== now.over) { now.over?.classList.remove('over'); over?.classList.add('over'); now.over = over; }
    now.ghost.style.translate = `${now.x - now.dx}px ${now.y - now.dy}px`;
  };
  // 画面の上と下の端に近づけたら、少しずつスクロールする
  const scroll = () => {
    if (!now?.ghost) return;
    const box = view.getBoundingClientRect(), by = now.y > box.bottom - 48 ? 8 : now.y < box.top + 40 ? -8 : 0;
    if (by) { view.scrollBy(0, by); aim(); }
    requestAnimationFrame(scroll);
  };
  const lift = () => {
    const box = now.el.getBoundingClientRect(), ghost = now.el.cloneNode(true);
    Object.assign(now, { ghost, dx: now.x - box.left, dy: now.y - box.top });
    ghost.classList.add('ghost');
    ghost.removeAttribute('data-item');
    ghost.style.width = `${box.width}px`;
    view.append(ghost);
    now.el.classList.add('lifted');
    if (!now.touch) now.el.setPointerCapture(now.id);
    aim();
    requestAnimationFrame(scroll);
  };
  const finish = drop => {
    const { el, timer, ghost, over } = now;
    clearTimeout(timer);
    now = null;
    if (!ghost) return;
    ghost.remove();
    el.classList.remove('lifted');
    over?.classList.remove('over');
    // 指を離した直後の「押した」は、動かした後の余りなので使わない
    skip = true;
    setTimeout(() => { skip = false; }, 50);
    if (drop && over) onDrop(el.dataset.item, over.dataset.drop);
  };

  root.addEventListener('pointerdown', e => {
    const el = e.target.closest('[data-item]');
    if (!el || e.button || now) return;
    now = { el, id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' };
    if (now.touch) now.timer = setTimeout(lift, HOLD);
  });
  root.addEventListener('pointermove', e => {
    if (!now || e.pointerId !== now.id) return;
    if (!now.ghost) {
      if (Math.hypot(e.clientX - now.x, e.clientY - now.y) <= (now.touch ? 8 : 5)) return;
      if (now.touch) return finish(false);
      lift();
    }
    Object.assign(now, { x: e.clientX, y: e.clientY });
    aim();
  });
  root.addEventListener('pointerup', e => { if (now?.id === e.pointerId) finish(true); });
  root.addEventListener('pointercancel', e => { if (now?.id === e.pointerId) finish(false); });
  // 動かしているあいだは、画面のスクロールと長押しのメニューを止める
  root.addEventListener('touchmove', e => { if (now?.ghost) e.preventDefault(); }, { passive: false });
  root.addEventListener('contextmenu', e => { if (now?.touch) e.preventDefault(); });
  root.addEventListener('click', e => { if (!skip) onTap(e.target); });
}
