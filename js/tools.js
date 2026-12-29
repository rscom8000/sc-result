// 「日程・結果」の画面のボタンを、「絞り込み」と「メニュー」の2つにまとめる。見た目は tools.css
//
// js/app.js が画面を描くたびに、出ているボタンを探してメニューの項目を作る。元のボタンは画面から隠すだけで、消さない
// 項目を押したときは、元のボタンと同じ data-act を js/app.js が受け取る。知らないボタンが増えても、名前のままメニューに入る

const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const FILTER = icon('M3 6h18M7 12h10M10 18h4'), MENU = icon('M4 7h16M4 12h16M4 17h16');

// 項目の { 絵柄, 名前, 説明 }。名前がなければ、元のボタンの名前を使う
const ITEMS = {
  league: { d: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', note: '対戦と時刻を決める' },
  board: { d: 'M4 5h6v5H4zM14 5h6v5h-6zM4 14h6v5H4zM14 14h6v5h-6z', note: 'チームを枠に置く' },
  bracket: { d: 'M4 5h5v6h6M4 19h5v-8M15 11h5', note: '順位別・勝ち上がり' },
  finals: { d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', note: '何時から始めるか' },
  schedule: { d: 'M3 5h18v14H3zM12 5v14M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', name: 'コートと時間', note: '数・試合の長さ' },
  robin: { d: 'M12 5v14M5 12h14', note: '' },
  fill: { d: 'M4 5h16v14H4zM4 10h16M10 10v9', note: '' },
  'add-time': { d: 'M12 5v14M5 12h14', name: '時刻を追加', note: '表に行を足す' },
  'cup-info': { d: 'M7 4h10v5a5 5 0 0 1-10 0zM12 14v5M8 20h8M7 6H4c0 3 1 4 3 4M17 6h3c0 3-1 4-3 4', note: '名前・日付・形式' },
  poster: { d: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v6h-6', name: 'QRポスター', note: '印刷・画像' },
  share: { d: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', name: 'URLをコピー', note: '閲覧用' },
};
const CUP = ['cup-info', 'poster', 'share'];

// 次にやることを1つ選ぶ。acts は、いま画面にあるボタンの [data-act, 名前] の並び。なければ undefined
// 予選を作る → 未定の試合を表に入れる → 足りない対戦を足す → 決勝を作る → 組み合わせを決める、の順に見る（組み直しは、次にやることではない）
export const nextStep = acts => ['league', 'fill', 'robin', 'bracket', 'board'].map(act => acts.find(([a, name]) => a === act && !name.includes('組み直す'))).find(Boolean);

function start() {
  const root = document.documentElement, main = document.getElementById('main');
  const el = (tag, className, html = '') => Object.assign(document.createElement(tag), { className, innerHTML: html });
  let open = false; // 絞り込みの欄を開いているか

  // ボタンの列は main の外に置く。main の中に足すと、同じように main を見ている js/card.js が2回動いてしまう
  const row = el('div', 'tools');
  main.before(row);
  const menu = el('dialog', 'menu');
  menu.setAttribute('aria-label', 'メニュー');
  document.body.append(menu);
  // 項目を押したら、メニューを閉じてから js/app.js に渡る。外側を押しても閉じる
  menu.addEventListener('click', e => { if (e.target === menu || e.target.closest('button')) menu.close(); });

  function item(source) {
    const act = source.dataset.act, { d = 'M5 12h14', name, note } = ITEMS[act] || {}, b = el('button', '', icon(d)), text = el('span', '');
    b.type = 'button';
    b.dataset.act = act;
    text.append(name || source.textContent.trim());
    if (note) text.append(Object.assign(el('small', ''), { textContent: note }));
    b.append(text);
    return b;
  }

  function fillMenu(sources, times, help) {
    const part = (title, list) => {
      if (!list.length) return [];
      const box = el('div', 'items');
      box.append(...list.map(item));
      return [Object.assign(el('h2', ''), { textContent: title }), box];
    };
    const isCup = b => CUP.includes(b.dataset.act), close = Object.assign(el('button', 'btn'), { type: 'button', textContent: '閉じる' });
    menu.replaceChildren(...(times ? [times.cloneNode(true)] : []), ...part('日程を直す', sources.filter(b => !isCup(b))), ...part('カップ戦', CUP.map(act => sources.find(b => b.dataset.act === act)).filter(Boolean)), ...(help ? [help.cloneNode(true)] : []), close);
  }

  function finish() {
    const games = !!document.querySelector('#tabs a[aria-current]:first-child'); // 「日程・結果」は、いちばん左のタブ
    const editing = games && !!document.querySelector('.head-actions'), filters = main.querySelector('.filters'), focus = document.activeElement?.id;
    root.classList.toggle('tools-on', games);
    root.classList.toggle('tools-edit', editing);
    row.replaceChildren();
    if (!editing) menu.close();
    if (!games) return;

    const usable = !!main.querySelector('.match, .filters :checked:not([value=""])'); // まだ試合がないときは、絞り込みを出さない
    if (filters) filters.hidden = !(usable && open);
    if (filters && usable) {
      const picked = [...filters.querySelectorAll('select')].filter(s => s.value).map(s => s.selectedOptions[0].textContent);
      const b = el('button', `btn${picked.length ? ' on' : ''}`, `${FILTER}<span></span>`);
      b.type = 'button';
      b.id = 'filter-open';
      b.lastChild.textContent = picked.join('・') || '絞り込み';
      b.setAttribute('aria-expanded', String(open));
      b.onclick = () => { open = !open; filters.hidden = !open; b.setAttribute('aria-expanded', String(open)); };
      row.append(b);
      if (picked.length) {
        const clear = Object.assign(el('button', 'link'), { type: 'button', textContent: '解除' });
        // 1つ戻すたびに画面が描き直されるので、毎回探し直す
        clear.onclick = () => {
          open = false;
          for (const id of ['q-stage', 'q-team']) {
            const s = document.getElementById(id);
            if (s?.value) { s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); }
          }
        };
        row.append(clear);
      }
    }
    if (editing) {
      const seen = new Set();
      const sources = [...document.querySelectorAll('#main .bar [data-act], .head-actions [data-act], #foot [data-act]')].filter(b => !seen.has(b.dataset.act) && seen.add(b.dataset.act));
      const next = nextStep(sources.map(b => [b.dataset.act, b.textContent.trim()]));
      fillMenu(sources.filter(b => b.dataset.act !== next?.[0]), main.querySelector('.play-note:not(:has(.play-fmt, .play-rules))'), main.querySelector('.grid-help'));
      const b = el('button', 'btn main', `${MENU}<span>メニュー</span>`);
      b.type = 'button';
      b.id = 'menu-open';
      b.onclick = () => menu.showModal();
      row.append(b);
      if (next) {
        const go = el('button', 'btn next', '<small>次にやること</small><span></span>');
        go.type = 'button';
        go.dataset.act = next[0];
        go.lastChild.textContent = next[1];
        row.append(go);
      }
    }
    if (focus && row.querySelector(`#${CSS.escape(focus)}`)) document.getElementById(focus).focus();
  }

  new MutationObserver(finish).observe(main, { childList: true });
  finish();
}

if (typeof document !== 'undefined') start();
