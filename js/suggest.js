// チーム名の比べ方と、登録したチーム名の控えと、入力の候補
//
// 控えは、チームやカップ戦を消しても残る。次に同じ名前のチームを登録するときの候補と、ロゴを自動で付けるために使う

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
// 控えを、pastTeams（js/logo.js）で使えるカップ戦の形の並びにする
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

// ---------- 入力の候補 ----------

const MAX = 50; // 一度に出す候補の数

// 入力した文字（text）を含むチームを選ぶ。past は過去のチーム [{ name, logo }]。文字で始まる名前が先。空白なら、何も出さない
// taken はもう登録してある名前。戻り値は { hits: 選べるチーム, used: 登録済みのチーム }
export function matchTeams(past, text, taken = []) {
  const key = nameKey(text), used = new Set(taken.map(nameKey));
  if (!key) return { hits: [], used: [] };
  const all = past.filter(t => nameKey(t.name).includes(key)), head = t => nameKey(t.name).startsWith(key);
  const sorted = [...all.filter(head), ...all.filter(t => !head(t))].slice(0, MAX), out = t => used.has(nameKey(t.name));
  return { hits: sorted.filter(t => !out(t)), used: sorted.filter(out) };
}

// dialog の中の data-suggest が付いた入力欄に、これまでに登録したチームの候補を、ロゴと一緒に出す
//   load():             過去のチームを読む（Promise）。欄を選ぶたびに呼ぶ
//   past():             過去のチームの並び [{ name, logo }]
//   taken():            もう登録してある名前の並び。候補の最後に「登録済み」と出し、選べない
//   mark(team, redraw): チームの印（ロゴか色）のHTML。ロゴを後から読めたら redraw を呼ぶ
// 欄を押しただけでは出さず、文字を入力したときだけ出す。候補を選ぶと、名前が入り、入力欄で 'suggest' のイベントが起きる
export function wireSuggest(dialog, { load, past, taken, mark }) {
  let field = null, box = null, active = -1, failed = false;

  const options = () => [...box.querySelectorAll('[role=option]')];
  const hide = () => { box?.remove(); box = null; active = -1; field?.removeAttribute('aria-activedescendant'); };
  const place = () => {
    if (!box) return;
    // スマホのキーボードで隠れないよう、見えている範囲の広いほう（ふつうは下）に出す
    const view = window.visualViewport, start = view?.offsetTop ?? 0, end = start + (view?.height ?? innerHeight);
    const at = field.getBoundingClientRect(), below = end - at.bottom - 8, above = at.top - start - 8;
    const up = below < Math.min(box.scrollHeight, 180) && above > below;
    Object.assign(box.style, { left: `${at.left}px`, width: `${at.width}px`, maxHeight: `${Math.min(340, Math.max(92, up ? above : below))}px` });
    box.style.top = `${up ? at.top - 4 - box.offsetHeight : at.bottom + 4}px`;
  };
  const show = () => {
    const from = box?.scrollTop || 0;
    hide();
    if (!field?.value.trim()) return;
    const { hits, used } = matchTeams(past(), field.value, taken());
    if (!hits.length && !used.length && !failed) return;
    const button = (text, team, more) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', tabIndex: -1, ...more }), span = document.createElement('span');
      if (team) b.innerHTML = mark(team, () => { if (box) show(); });
      span.textContent = text;
      b.append(span);
      return b;
    };
    const items = document.createElement('div');
    items.setAttribute('role', 'listbox');
    items.setAttribute('aria-label', 'これまでのチーム名');
    for (const [i, t] of hits.entries()) {
      const b = button(t.name, t, { id: `suggest-${i}` });
      b.setAttribute('role', 'option');
      items.append(b);
    }
    const head = Object.assign(document.createElement('p'), { className: 'sub', textContent: failed ? 'これまでのチーム名を読み込めませんでした。電波を確かめて、入力欄をもう一度押してください' : hits.length ? `これまでのチーム名（${hits.length}件）` : '選べるチーム名はありません' });
    box = Object.assign(document.createElement('div'), { className: 'suggest' });
    box.append(head, items, ...used.map(t => button(`${t.name}（登録済み）`, t, { disabled: true })), button('候補を閉じる', null, { className: 'close' }));
    dialog.append(box);
    place();
    box.scrollTop = from;
  };
  const choose = i => {
    active = i;
    const items = options();
    items.forEach((b, n) => b.setAttribute('aria-selected', String(n === i)));
    if (i < 0) return field.removeAttribute('aria-activedescendant');
    field.setAttribute('aria-activedescendant', items[i].id);
    items[i].scrollIntoView({ block: 'nearest' });
  };
  const pick = name => {
    const f = field;
    f.blur(); // 変換中の文字を先に確定させ、二重に入らないようにする
    f.value = name;
    f.focus();
    f.dispatchEvent(new Event('input', { bubbles: true }));
    hide();
    delete f.dataset.typed;
    f.dispatchEvent(new Event('suggest'));
  };

  dialog.addEventListener('focusin', e => {
    if (!e.target.matches('[data-suggest]')) return;
    const f = field = e.target;
    load().then(() => { failed = false; }, e => { failed = true; console.error(e); }).then(() => { if (field === f && f === document.activeElement && f.dataset.typed) show(); });
  });
  dialog.addEventListener('focusout', e => { if (e.target === field) { hide(); delete field.dataset.typed; field = null; } });
  dialog.addEventListener('input', e => { if (e.target === field) { field.dataset.typed = '1'; show(); } });
  // 候補を押したときに、入力欄からカーソルが外れないようにする。ほかの場所を押したら閉じる
  dialog.addEventListener('mousedown', e => { if (box?.contains(e.target)) e.preventDefault(); else hide(); });
  dialog.addEventListener('click', e => {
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
