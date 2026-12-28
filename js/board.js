// 組み合わせを決める画面：リーグの枠（A1・A2…）と、枠に置くチーム
// 前半は計算だけ、後半はチームを指やマウスで動かす操作

import { list, uid, played, groupLetters } from './logic.js';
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
//   slots はすべてのリーグの枠。added は画面で新しく登録したチーム { id: { name, color } }
// 枠にいたチームの予選の対戦・時刻・審判を、新しく置いたチームが引き継ぐ。時刻とコートは変わらない
// 枠から外したチームは「グループなし」に残り、空いた枠には仮の名前のチームを入れる
export function arrangeTeams(T, slots, added = {}) {
  const patch = {}, to = {}, placed = new Set(slots.map(s => s.now)), temp = id => isTempName(T.teams[id]?.name);
  for (const s of slots) {
    const was = T.teams[s.was], order = was.order ?? 0, fresh = added[s.now];
    if (s.now === s.was || (!s.now && temp(s.was))) continue;
    // 仮の名前の枠に新しいチームを置いたときは、名前を変えるだけでよい
    if (fresh && temp(s.was)) {
      Object.assign(patch, { [`teams.${s.was}.name`]: fresh.name, [`teams.${s.was}.color`]: fresh.color });
      continue;
    }
    const id = to[s.was] = s.now || uid('t');
    if (s.now && !fresh) Object.assign(patch, { [`teams.${id}.g`]: was.g, [`teams.${id}.order`]: order });
    else patch[`teams.${id}`] = { ...(fresh || { name: `チーム${s.name}`, color: was.color }), g: was.g, order };
  }
  for (const id of Object.keys(to)) {
    if (temp(id)) patch[`teams.${id}`] = null;
    else if (!placed.has(id)) patch[`teams.${id}.g`] = '';
  }
  Object.entries(added).filter(([id]) => !placed.has(id)).forEach(([id, t], i) => { patch[`teams.${id}`] = { ...t, g: '', order: Date.now() + i }; });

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
