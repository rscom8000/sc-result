// これまでに登録したチーム名を、一覧で候補に出す。入力すると、その文字を含むものに絞る
//
// 使い方: チーム名の入力欄（input か、1行に1チームの textarea）に data-suggest を付け、
// 入力画面（dialog）に wireSuggest を1回だけつなぐ

const MAX = 200; // 一度に出す候補の数

// 比べるための形。全角と半角、大文字と小文字、ひらがなとカタカナ、空白と「.」「・」「-」の違いをなくす
export const nameKey = text => String(text ?? '').normalize('NFKC').toLowerCase()
  .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60)).replace(/[\s.・\-‐_]/g, '');

// 予選を作ったときに自動で付ける仮の名前（チームA1 など）か。チームが決まっていない枠の目印で、画面には出さない
export const isTempName = name => /^チーム[A-Z]\d+$/.test(name || '');
// 表に出す名前。決まっていない枠は空白
export const shownName = name => isTempName(name) ? '' : name;
// 選択欄や確認の文に出す名前。決まっていない枠は「A1」のような枠の番号だけ（「A1 チームA1」も「A1」にする）
export const briefName = name => String(name ?? '').replace(/^(?:[A-Z]\d+ )?チーム([A-Z]\d+)$/, '$1');

// 削除するカップ戦から、候補に残す分（チーム名とロゴのid）だけを取り出す。なければ null
export function keepTeams(cup) {
  const teams = Object.entries(cup?.teams || {}).filter(([, t]) => typeof t?.name === 'string' && t.name.trim() && !isTempName(t.name));
  return teams.length ? { start: String(cup.start || ''), teams: Object.fromEntries(teams.map(([id, t]) => [id, { name: t.name, ...(t.logo ? { logo: t.logo } : {}) }])) } : null;
}

// 登録したチーム名の控え。カップ戦からチームを消したり、名前を変えたりしても残る。{ 比べるための形: { name, start, logo } }
// js/store.js が保存し、内容が変わるたびに setKept で知らせる（ほかの端末で登録した名前も、すぐに入る）
let kept = {};
export const setKept = names => { kept = names || {}; };
// 控えを、pastNames などで使えるカップ戦の形の並びにする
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

// 1行に1チームの欄を、n チーム分の名前にする。足りない行は ''。多すぎれば null
export function nameLines(text, n) {
  let lines = text.trimEnd().split('\n').map(s => s.trim().slice(0, 40));
  if (lines.length > n) lines = lines.filter(Boolean); // 途中の空いた行で多くなっただけなら、詰める
  return lines.length > n ? null : [...lines, ...Array(n - lines.length).fill('')];
}

// カップ戦のデータの並びから、チーム名を新しいカップ戦の順（同じカップ戦の中は名前順）に取り出す
// 書き方だけが違う名前は、新しいほうを1つだけ残す。自動で付けた仮の名前（チームA1 など）は除く
export function pastNames(cups) {
  const seen = new Map();
  for (const cup of [...cups].sort((a, b) => String(b?.start || '').localeCompare(String(a?.start || '')))) {
    const names = Object.values(cup?.teams || {}).map(t => typeof t?.name === 'string' ? t.name.trim() : '');
    for (const name of names.sort((a, b) => a.localeCompare(b, 'ja'))) {
      const key = nameKey(name);
      if (key && !isTempName(name) && !seen.has(key)) seen.set(key, name);
    }
  }
  return [...seen.values()];
}

// 入力した文字（text）を含む名前を選ぶ。文字で始まる名前が先。空白なら、すべての名前。taken はもう使っている名前で、候補に出さない
export function matchNames(names, text, taken = []) {
  const key = nameKey(text), used = new Set(taken.map(nameKey));
  if (!key && text.trim()) return [];
  const hits = names.filter(n => n !== text.trim() && !used.has(nameKey(n)) && nameKey(n).includes(key));
  return [...hits.filter(n => nameKey(n).startsWith(key)), ...hits.filter(n => !nameKey(n).startsWith(key))].slice(0, MAX);
}

// value の中で、カーソル（at）がある行の範囲
export function lineAt(value, at) {
  const from = value.lastIndexOf('\n', at - 1) + 1, end = value.indexOf('\n', at);
  return { from, to: end < 0 ? value.length : end };
}

// 入力欄の、カーソルがある行の上端と下端（画面の上からの位置）
function lineBox(field, { from, to }) {
  const box = field.getBoundingClientRect();
  if (field.tagName !== 'TEXTAREA') return { top: box.top, bottom: box.bottom, left: box.left, width: box.width };
  // 長い名前は折り返すので、同じ幅と文字の見えない箱に入れて高さを測る
  const s = getComputedStyle(field), copy = document.createElement('div');
  for (const k of ['font', 'letterSpacing', 'lineHeight', 'padding']) copy.style[k] = s[k];
  Object.assign(copy.style, { position: 'fixed', visibility: 'hidden', boxSizing: 'border-box', width: `${field.clientWidth}px`, whiteSpace: 'pre-wrap', overflowWrap: 'break-word' });
  field.after(copy);
  const height = text => { copy.textContent = `${text}\u200b`; return copy.offsetHeight - parseFloat(s.paddingBottom); };
  const pad = parseFloat(s.paddingTop), y = box.top + field.clientTop - field.scrollTop;
  const top = y + (from ? height(field.value.slice(0, from - 1)) : pad), bottom = y + height(field.value.slice(0, to));
  copy.remove();
  const within = v => Math.min(box.bottom, Math.max(box.top, v));
  return { top: within(top), bottom: within(bottom), left: box.left, width: box.width };
}

// dialog の中の data-suggest が付いた入力欄に、候補を出す
//   load():       過去のチーム名の並びを返す（Promise）。欄を選ぶたびに呼ぶ。登録したチーム名の控えは、ここで足す
//   taken(field): もう登録してある名前の並び。同じ画面の別の欄や別の行に入力した名前は、書かなくても入る。一覧の最後に「登録済み」と出し、選べない
// 空白の行を選ぶと、すべての名前が出る。候補を選ぶと、入力欄で 'suggest' のイベントが起きる
export function wireSuggest(dialog, { load, taken }) {
  let loaded = [], failed = false, field = null, box = null, active = -1;

  const blank = () => { const { from, to } = lineAt(field.value, field.selectionStart); return !field.value.slice(from, to).trim(); };
  const options = () => [...box.querySelectorAll('[role=option]')];
  const hide = () => { box?.remove(); box = null; active = -1; field?.removeAttribute('aria-activedescendant'); };
  const place = () => {
    if (!box) return;
    // スマホのキーボードで隠れないよう、見えている範囲の広いほう（ふつうは下）に出す
    const view = window.visualViewport, start = view?.offsetTop ?? 0, end = start + (view?.height ?? innerHeight);
    const line = lineBox(field, lineAt(field.value, field.selectionStart)), below = end - line.bottom - 8, above = line.top - start - 8;
    const up = below < Math.min(box.scrollHeight, 180) && above > below;
    Object.assign(box.style, { left: `${line.left}px`, width: `${line.width}px`, maxHeight: `${Math.min(340, Math.max(92, up ? above : below))}px` });
    box.style.top = `${up ? line.top - 4 - box.offsetHeight : line.bottom + 4}px`;
  };
  const show = () => {
    hide();
    if (!field) return;
    const { from, to } = lineAt(field.value, field.selectionStart);
    const others = [...dialog.querySelectorAll('[data-suggest]')].filter(x => !x.hidden).flatMap(x => (x === field ? `${x.value.slice(0, from)}\n${x.value.slice(to)}` : x.value).split('\n'));
    const names = pastNames([...keptCups(kept), { teams: Object.fromEntries(loaded.map((name, i) => [i, { name }])) }]), text = field.value.slice(from, to);
    const hits = matchNames(names, text, [...taken(field), ...others]), used = matchNames(names, text).filter(n => !hits.includes(n));
    if (!hits.length && !used.length && !(failed && blank())) return;
    const button = (text, more) => Object.assign(document.createElement('button'), { type: 'button', tabIndex: -1, textContent: text, ...more });
    const items = document.createElement('div');
    items.setAttribute('role', 'listbox');
    items.setAttribute('aria-label', '過去のチーム名');
    items.append(...hits.map((name, i) => button(name, { id: `suggest-${i}`, role: 'option' })));
    const head = Object.assign(document.createElement('p'), { className: 'sub', textContent: failed ? '一部のチーム名を読み込めませんでした。電波を確かめて、入力欄をもう一度押してください' : hits.length ? `これまでのチーム名（${hits.length}件）` : '選べるチーム名はありません' });
    head.style.padding = '6px 12px';
    box = Object.assign(document.createElement('div'), { className: 'suggest' });
    box.style.overscrollBehavior = 'contain';
    box.append(head, items, ...used.map(name => { const b = button(`${name}（登録済み）`, { disabled: true }); b.style.opacity = .55; return b; }), button('候補を閉じる', { className: 'close' }));
    dialog.append(box);
    place();
  };
  const choose = i => {
    active = i;
    const items = options();
    items.forEach((b, n) => b.setAttribute('aria-selected', String(n === i)));
    if (i < 0) return field.removeAttribute('aria-activedescendant');
    field.setAttribute('aria-activedescendant', items[i].id);
    items[i].scrollIntoView({ block: 'nearest' });
  };
  // カーソルがある行を、選んだ名前に置き換える
  const pick = name => {
    const f = field;
    f.blur(); // 変換中の文字を先に確定させ、二重に入らないようにする
    const { from, to } = lineAt(f.value, f.selectionStart);
    // 「チームを追加」のように行を増やしていく欄では、次の行へ進み、続けて選べるようにする
    const more = f.tagName === 'TEXTAREA' && f.dataset.suggest !== 'all' && to === f.value.length;
    f.setRangeText(more ? `${name}\n` : name, from, to, 'end');
    f.focus();
    f.dispatchEvent(new Event('input', { bubbles: true }));
    hide();
    delete f.dataset.typed;
    f.dispatchEvent(new Event('suggest'));
    if (f === field && blank()) show();
  };

  dialog.addEventListener('focusin', e => {
    if (!e.target.matches('[data-suggest]')) return;
    field = e.target;
    load().then(x => { loaded = x; failed = false; }, e => { failed = true; console.error(e); }).then(() => {
      if (field && field === document.activeElement && (field.dataset.typed || blank())) show();
    });
  });
  dialog.addEventListener('focusout', e => { if (e.target === field) { hide(); delete field.dataset.typed; field = null; } });
  dialog.addEventListener('input', e => { if (e.target === field) { field.dataset.typed = '1'; show(); } });
  // 候補を押したときに、入力欄からカーソルが外れないようにする。入力欄の別の場所を押したら閉じる
  dialog.addEventListener('mousedown', e => { if (box?.contains(e.target)) e.preventDefault(); else hide(); });
  dialog.addEventListener('click', e => {
    if (e.target === field && !box && blank()) show();
    const b = box?.contains(e.target) && e.target.closest('button');
    if (b) b.id ? pick(b.textContent) : hide();
  });
  dialog.addEventListener('keydown', e => {
    if (!box || e.isComposing) return;
    const items = options(), n = items.length;
    if (e.key === 'ArrowDown') choose(active + 1 < n ? active + 1 : -1);
    else if (e.key === 'ArrowUp') choose(active < 0 ? n - 1 : active - 1);
    else if (e.key === 'Enter' && active >= 0) pick(items[active].textContent);
    else if (e.key === 'Escape') hide();
    else return;
    e.preventDefault();
  });
  dialog.addEventListener('close', hide);
  dialog.addEventListener('scroll', place);
  addEventListener('resize', place);
  window.visualViewport?.addEventListener('resize', place);
  window.visualViewport?.addEventListener('scroll', place);
}
