// 試合カードの仕上げ。js/app.js が画面を描くたびに、チーム名の改行と文字の大きさを整え、見せ方（LIST・VS）の切り替えを付ける

// チーム名を、改行してよい所で分ける（例 'TEAM|リフレSC B'）。カタカナの途中や、最後の短い文字（B、U-12 など）の前では分けない
export const nameParts = name => String(name ?? '').trim()
  .replace(/[ \u3000]+([A-Za-z0-9-]{1,4})$/, '\u00a0$1')
  .replace(/([A-Za-z.]{2})(?=[ぁ-んァ-ヶ一-龠々])/g, '$1|')
  .replace(/([一-龠々ぁ-ん])(?=[ァ-ヶ])/g, '$1|')
  .replace(/([ァ-ヶー])(?=[一-龠々])/g, '$1|')
  .replace(/([ァ-ヶー])(?=サッカー|フットボール|スポーツ|ジュニア|キッカーズ|クラブチーム)/g, '$1|')
  .replace(/-(?=\d)/g, '-\u2060') // 'U-12' の途中で改行しないための、見えない文字
  .replace(/([・ \u3000])/g, '$1|')
  .split('|').filter(Boolean);

// 決勝の試合の説明を、トーナメント名とそれ以外に分ける（例 '順位別トーナメント 試合1 4位決定戦'）。分けられなければ null
export const splitInfo = text => String(text).match(/^(.+?) (試合\d+(?: .*)?)$/)?.slice(1) ?? null;

const KEY = 'sc-result-layout', WIDE = 'yoko'; // VS（2チームを左右に並べる）のあいだ、html に付けるクラス

// 切り替えの絵柄。LIST は縦に並んだ2チーム、VS は向かい合う2つのエンブレム
const ICON = {
  list: '<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M1 .8h5v3.7L3.5 7 1 4.5zM1 8.8h5v3.7L3.5 15 1 12.5zM8.5 2.2H19V5H8.5zM8.5 10.2H19V13H8.5z"/></svg>',
  vs: '<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M.5 2.2h7.6v6.6L4.3 14 .5 8.8zM11.9 2.2h7.6v6.6L15.7 14l-3.8-5.2z"/></svg>',
};

function start() {
  const root = document.documentElement, main = document.getElementById('main');
  const all = selector => [...main.querySelectorAll(selector)];

  // 名前を枠の幅に合わせる。約12pxまで小さくすれば1行に入る名前は1行に、入らない名前は切りのよい所で改行する
  function fit() {
    const names = all('.match .nm').filter(e => e.textContent);
    for (const e of names) e.style.removeProperty('--fit');
    const base = names.map(e => parseFloat(getComputedStyle(e).fontSize));
    const ratios = step => {
      main.classList.add(step);
      const r = names.map(e => {
        const text = document.createRange();
        text.selectNodeContents(e);
        return (e.getBoundingClientRect().width - .5) / Math.max(1, text.getBoundingClientRect().width);
      });
      main.classList.remove(step);
      return r;
    };
    // 先に全部を測ってから、まとめて変える（表示が重くならないように）
    const one = ratios('fit-1'), two = ratios('fit-2');
    names.forEach((e, i) => {
      const small = 12 / base[i], least = 10.3 / base[i]; // 切りのよい所で改行しても入らない長い名前は、途中で改行する
      const rate = one[i] >= small ? one[i] : two[i] >= least ? two[i] : small;
      if (rate < 1) e.style.setProperty('--fit', Math.floor(rate * 100) / 100);
    });
  }

  function mark() {
    const wide = root.classList.contains(WIDE);
    for (const b of all('.layout button')) b.setAttribute('aria-pressed', String((b.value === WIDE) === wide));
  }

  function finish() {
    for (const e of all('.match .nm')) e.replaceChildren(...nameParts(e.textContent).flatMap((part, i) => i ? [document.createElement('wbr'), part] : [part]));
    // トーナメント名は、2つ以上あるときだけ画面に出す（1つなら、見出しで分かる）。印刷では、いつも出す
    const infos = all('.match.ko .info > span:not(.ct)').map(e => [e, splitInfo(e.textContent)]).filter(([, parts]) => parts);
    main.classList.toggle('one-cup', new Set(infos.map(([, parts]) => parts[0])).size < 2);
    for (const [e, [cup, rest]] of infos) {
      const name = document.createElement('span');
      name.className = 'cup-name';
      name.textContent = cup;
      e.replaceChildren(name, ` ${rest}`);
    }
    // 切り替えは、日程の表のいちばん上の見出しの右端に置く
    main.querySelector('.grid .phase th')?.insertAdjacentHTML('beforeend', `<div class="layout" role="group" aria-label="試合の見せ方">
      <button type="button" value="" aria-label="リストで見る">${ICON.list}<b>LIST</b></button><button type="button" value="${WIDE}" aria-label="対戦の形で見る">${ICON.vs}<b>VS</b></button></div>`);
    mark();
    fit();
  }

  // 選んだ見せ方は、その端末のブラウザーだけに残す
  try { root.classList.toggle(WIDE, localStorage.getItem(KEY) === WIDE); } catch { /* 保存できない環境では、いつも LIST から始める */ }
  main.addEventListener('click', e => {
    const b = e.target.closest('.layout button');
    if (!b) return;
    root.classList.toggle(WIDE, b.value === WIDE);
    try { localStorage.setItem(KEY, b.value); } catch { /* 同上 */ }
    mark();
    fit();
    // 選んだ側から、表がすべり込む（動きを減らす設定の端末では動かさない）
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) main.querySelector('.grid tbody')?.animate([{ opacity: .15, transform: `translateX(${b.value ? 18 : -18}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'ease-out' });
  });
  new MutationObserver(finish).observe(main, { childList: true });
  finish();
  addEventListener('resize', fit);
  document.fonts?.addEventListener?.('loadingdone', fit); // 文字の形は後から届くので、届いたら測り直す
}

if (typeof document !== 'undefined') start();
