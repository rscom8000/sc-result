import * as L from './logic.js';
import { parseRoute, routeHash } from './logic.js';
import { createStore, DEL, memberKey } from './store.js';
import { DEFAULT_GAP, MAX_LEAGUES, MAX_TEAMS, playMinutes, roundUp, courtNames, timeOf, groupsReady, hasEmptySlot, nextAct, planGroups, planLeague, planFinals, moveFinals, addLeague, moveTeam, moveMatch } from './plan.js';
import { BOTH, referees, refereeTeams, teamSlots, pinReferees } from './referee.js';
import { sameTeams, planTeamDeletion } from './remove.js';
import { nameKey, isTempName, shownName, briefName } from './suggest.js';
import { boardOf, arrangeTeams, wireDrag } from './board.js';
import { ownLogo, clubKey, withLogos, pastLogos, findLogo, addKnownLogos, isLogoData, readLogo, logoUrl } from './logo.js';
import { TEST_TOURNAMENTS, planSampleReplacement } from './testdata.js';
import { PUBLIC_BASE_URL, POSTER_SIZES, getPosterSize, posterFilename, posterPdfFilename, printPageCss, loadImage, renderPosterCanvas, isAppleTouchDevice, buildPosterPdf } from './poster.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(cur ?? '') === String(v) ? ' selected' : ''}>${esc(label)}</option>`;
const today = () => new Date().toLocaleDateString('sv-SE');
const day = d => { const [y, m, n] = d.split('-').map(Number); return `${m}/${n}（${'日月火水木金土'[new Date(y, m - 1, n).getDay()]}）`; };
const color = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#7a8a82';
const APP = 'リフレSC戦績表';
const TABS = [['games', '日程・結果'], ['league', '順位表'], ['cup', 'トーナメント'], ['final', '最終順位'], ['teams', 'チーム']];
// 編集モードでは、準備の順番に合わせて「チーム」をいちばん左に出す
const tabsNow = () => canEdit() ? [TABS.at(-1), ...TABS.slice(0, -1)] : TABS;

const S = { index: null, T: undefined, tid: null, tab: 'games', auth: { user: null, admin: false, owner: false }, ready: false, access: null, date: null, stage: '', team: '', moving: null, sync: {}, error: '', closed: false };
let store, stop = () => {};
// 閲覧モード（#v/...）では、ログインしていても編集操作とポスター作成を出さない
let viewMode = parseRoute(location.hash).view;
const canEdit = () => L.canEditInMode(viewMode, S.auth.admin);
const KINDS = [['g', '予選リーグ'], ['b', '決勝トーナメント']];
const kindName = k => KINDS.find(x => x[0] === k)[1];
const NEW = '__new'; // 選択欄で「新しく入力する」を選んだときの値
const BOTH_TEXT = '当該（前半は上、後半は下）';

// ---------- 共通の部品 ----------

// 入力画面（dialog）より手前に出すため、使えるブラウザーでは popover にする
if ('popover' in $('toast')) $('toast').popover = 'manual';
// 知らせの文の中の仮の名前（「チームA1」）は、枠の番号（「A1」）にする
const inText = text => text.replace(/「([^」]*)」/g, (_, name) => `「${briefName(name)}」`);

function toast(text) {
  const box = $('toast');
  box.textContent = inText(text);
  if (box.showPopover) { box.hidePopover(); box.showPopover(); }
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { box.textContent = ''; box.hidePopover?.(); }, 3500);
}

// 電波が弱いと保存の完了を待ち続けるため、画面は先に進めて結果だけ知らせる。戻り値は、保存できたか（Promise）
function commit(promise, ok, denied = '保存できませんでした。このアカウントには登録の権限がありません') {
  const slow = setTimeout(() => toast('電波が戻ると自動で送信されます'), 5000);
  return promise.then(() => { clearTimeout(slow); toast(ok); return true; }, e => {
    clearTimeout(slow);
    console.error(e);
    toast(e.code === 'permission-denied' ? denied : '保存できませんでした。もう一度お試しください');
    return false;
  });
}
// images は、一緒に登録するロゴの画像 { id: data }。新しいチームや変えた名前には、過去に登録したロゴを自動で付ける
const save = (patch, ok = '保存しました', images) => commit(store.update(S.tid, addKnownLogos(patch, S.T.teams, knownLogos()), undefined, images), ok,
  images && Object.keys(images).length ? 'ロゴを保存できませんでした。Firebaseのルールを新しいものに変えてから、もう一度お試しください' : undefined);
// 計算のファイルが返す変更（null は「消す」）を、保存用の形にする
const withDel = patch => Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === null ? DEL : v]));

function openDialog(title, body, submitLabel, onSubmit, extra = '') {
  const d = $('dlg');
  d.className = '';
  d.innerHTML = `<form method="dialog" novalidate><h2>${esc(title)}</h2>${body}<p class="err" role="alert"></p>
    <div class="foot">${extra}<button type="button" class="btn" data-close>閉じる</button><button class="btn main">${esc(submitLabel)}</button></div></form>`;
  const f = d.firstElementChild;
  f.onsubmit = e => {
    e.preventDefault();
    const err = onSubmit(Object.fromEntries(new FormData(f)), f);
    if (typeof err === 'string') f.querySelector('.err').textContent = inText(err); else d.close();
  };
  f.querySelector('[data-close]').onclick = () => d.close();
  d.showModal();
  return f;
}

function ask(text, label, style = 'fill-danger') {
  const d = $('ask');
  d.innerHTML = `<form method="dialog"><p>${esc(text)}</p><div class="foot"><button class="btn" value="no">やめる</button><button class="btn ${style}" value="yes">${esc(label)}</button></div></form>`;
  d.returnValue = 'no';
  d.showModal();
  return new Promise(r => { d.onclose = () => r(d.returnValue === 'yes'); });
}

const field = (label, name, value = '', attrs = '') => `<label>${label}<input id="f-${name}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
const teamName = id => shownName(S.T.teams?.[id]?.name ?? '未定');
const label = m => m.k === 'g' ? S.T.groups?.[m.g]?.name || 'リーグ戦' : S.T.brackets?.[m.b]?.name || 'トーナメント';
const courtName = c => `${c}コート`;

// ---------- チームの印（ロゴか、チームの色） ----------

const images = {}; // ロゴのid → 画像のURL。読めなかったものと読み込み中のものは ''
let past = null, loggedLogos = []; // 過去のカップ戦の読み込み（Promise）と、そのロゴ [{ name, logo }]
// 過去のロゴを読む。最初にチーム名の入力欄を選んだときに読み、別のカップ戦へ移ったら読み直す
const loadLogos = () => past ??= store.allCups().then(cups => { loggedLogos = pastLogos(cups); }).catch(e => { past = null; throw e; });
const knownLogos = () => [...L.list(S.T?.teams).filter(t => t.logo), ...loggedLogos];
// 使うロゴのURL。t は { name, logo }。なければ ''
const logoSrc = t => images[t.logo] || ownLogo(t.name);
const badge = t => {
  const src = t && logoSrc(t);
  // チームが決まっていない枠は、場所だけ空けて何も出さない
  if (!src && t && isTempName(t.name)) return '<i class="kit" style="visibility:hidden"></i>';
  return src ? `<img class="logo" src="${esc(src)}" alt="">` : `<i class="kit"${t ? ` style="--c:${color(t.color)}"` : ''}></i>`;
};
// まだ読んでいないロゴを読み、1枚でも読めたら then を呼ぶ
async function needLogos(ids, then) {
  const rest = [...new Set(ids)].filter(id => id && !(id in images));
  for (const id of rest) images[id] = '';
  await Promise.all(rest.map(async id => {
    try {
      const data = await store.logo(id);
      if (isLogoData(data)) images[id] = await logoUrl(data);
    } catch (e) { console.error(e); }
  }));
  if (rest.some(id => images[id])) then();
}

// ---------- 試合カード ----------

// 審判は「審判：チーム名」で出す。印は対戦の行と同じチームの色。当該なら、前半と後半を1行ずつ出す。チームが決まっていなければ出さない
function refereeLine(m, R) {
  const rows = referees(S.T, R, m).filter(r => shownName(r.name)).map(r => `<span>${r.half ? `${r.half} ` : ''}${r.id ? `${badge(S.T.teams[r.id])} ` : ''}<b>${esc(r.name)}</b></span>`);
  return rows.length ? `<div class="ref"><span>審判：</span><div>${rows.join('')}</div></div>` : '';
}

function matchCard(m, R, { where = true, dim = false } = {}) {
  const h = R.side(m.h), a = R.side(m.a), o = L.played(m) || L.isOut(m) ? R.outcome(m.id) : null;
  const w = m.k === 'g' && L.played(m) ? (m.hs > m.as ? 'h' : m.hs < m.as ? 'a' : '') : o?.w || '';
  const side = (s, k, score, pk) => `<div class="side${w === k ? ' win' : ''}${s.id ? '' : ' tbd'}">
    ${badge(S.T.teams[s.id])}<span class="nm" title="${esc(shownName(s.label))}">${esc(shownName(s.label))}</span>
    <span class="pt">${L.played(m) ? `${pk != null ? `<i>PK ${esc(pk)}</i>` : ''}<b>${esc(score)}</b>` : ''}</span></div>`;
  const b = m.k === 'b' ? S.T.brackets?.[m.b] : null;
  const round = !b ? '' : L.isPlace(b) ? (m.rn || '') : L.roundName(b.size, m.r, m.third);
  const info = where
    ? `<span>${esc(label(m))}${b ? ` 試合${esc(m.no)}` : ''}${round ? ` ${esc(round)}` : ''}</span>${L.isSet(m) ? `<span class="ct">${esc(courtName(m.court))}</span>` : `<span>${[m.date && day(m.date), m.time, m.court && courtName(m.court)].filter(Boolean).map(esc).join(' ')}</span>`}`
    : `<span>試合${esc(m.no)}</span><span>${m.date ? esc(day(m.date)) : ''} ${esc(m.time || '')}</span>`;
  const inner = `<div class="info">${info}</div>${side(h, 'h', m.hs, m.hp)}${side(a, 'a', m.as, m.ap)}${refereeLine(m, R)}`;
  const cls = `match${b ? ' ko' : ''}${dim ? ' dim' : ''}`; // ko は決勝トーナメントの試合
  return canEdit() ? `<button class="${cls}" data-act="match" data-id="${esc(m.id)}"${S.moving === m.id ? ' style="outline:3px solid var(--gold-deep)"' : ''}>${inner}</button>` : `<div class="${cls}">${inner}</div>`;
}

// ---------- 各画面 ----------

const views = {
  // 日程・結果は「時刻 × コート」の表。編集者は、マス・試合・時刻を押して入力する
  games(T, R) {
    const edit = canEdit(), all = L.list(T.matches).filter(m => !L.isOut(m)).sort(L.byTime);
    const waiting = all.filter(m => !L.isSet(m)), dates = L.cupDates(T), ready = L.courtsOf(T).length > 0;
    const league = L.list(T.matches).filter(m => m.k === 'g'), cups = L.list(T.brackets).length > 0;
    const missing = league.length ? L.list(T.groups).reduce((n, g) => n + L.missingPairs(T, g.id).length, 0) : 0;
    // 次にやることのボタンだけを目立たせる（js/tools.js が、メニューの横に出す）
    const next = edit ? nextAct(T) : '', step = (act, text) => `<button class="btn${act === next ? ' main' : ''}" data-act="${act}">${text}</button>`;
    const steps = `${next === 'add-team' ? step(next, 'チームを追加') : next === 'group' ? step(next, 'グループを作る') : ''}${!league.length ? step('league', '予選を作る') : league.some(L.played) ? '' : step('league', '予選を組み直す')}${hasEmptySlot(T) ? step('board', '組み合わせを決める') : ''}${cups ? step('finals', '決勝の開始時刻') : step('bracket', '決勝トーナメントを作る')}`;
    const span = (k, name) => { const t = timeOf(T, k); return t ? `<p><span>${name}</span>${t.date !== t.lastDate || dates.length > 1 ? `${esc(day(t.date))} ` : ''}${esc(t.from)}〜${t.date !== t.lastDate ? `${esc(day(t.lastDate))} ` : ''}${esc(t.end)}ごろ（${t.n}試合）</p>` : ''; };
    const spans = edit ? span('g', '予選') + span('b', '決勝') : '';
    const bar = edit && dates.length ? `<div class="bar">${steps}<button class="btn" data-act="schedule">コートと時間の設定</button>${missing ? `${step('robin', `足りない対戦を追加（${missing}試合）`)}` : ''}${ready && waiting.length ? `${step('fill', `未定の${waiting.length}試合を表に入れる`)}` : ''}</div>` : '';
    const note = playNote(T.leaguePlay, T.leagueRules);
    if (edit && !dates.length) return '<p class="empty">先に開催日を決めてください。<br><button class="btn main" data-act="cup-info">カップ戦の設定</button></p>';
    if (!edit && !all.length) return note + '<p class="empty">まだ試合がありません。</p>';
    const guide = edit && !ready && !all.length ? `<ol class="guide"><li><b>チームを追加</b>チーム名とロゴを、一緒に登録します。</li>
      <li><b>グループを作る</b>グループの数と、グループごとのチーム数を決めます。</li>
      <li><b>組み合わせを決める</b>チームを、グループの枠（A1・A2…）に置きます。</li>
      <li><b>予選を作る</b>コート数、開始時刻、試合時間を入れると、対戦と時刻が決まり、終わる時刻も出ます。</li>
      <li><b>決勝トーナメントを作る</b>予選の終わる時刻を見て、何時から始めるかを決めます。</li>
      <li><b>得点を入れる</b>表の試合を押して入力します。</li></ol>` : '';

    const filtered = !!(S.stage || S.team);
    const hit = m => (!S.stage || S.stage === (m.g || m.b)) && (!S.team || [m.h, m.a].some(x => R.side(x).id === S.team));
    if (!dates.includes(S.date)) {
      const mine = all.filter(m => m.date && hit(m));
      S.date = !filtered && dates.includes(today()) ? today() : (mine.find(m => !L.played(m)) || mine[mine.length - 1])?.date ?? dates[0] ?? '';
    }
    const onDay = all.filter(m => L.isSet(m) && m.date === S.date);
    const courts = L.courtsOf(T).filter(c => edit || onDay.some(m => m.court === c));
    const rows = L.dayRows(T, S.date).filter(r => (edit && !filtered) || onDay.some(m => m.time === r.t && hit(m)));
    const cell = (t, c) => onDay.filter(m => m.time === t && m.court === c).map(m => matchCard(m, R, { dim: !hit(m) })).join('')
      || (edit ? `<button class="slot-add" data-act="slot" data-time="${esc(t)}" data-court="${esc(c)}" aria-label="${esc(t)} ${esc(courtName(c))}に試合を入れる">＋</button>` : '');
    const phase = i => {
      if (rows[i - 1]?.k === rows[i].k) return '';
      let j = i;
      while (rows[j + 1]?.k === rows[i].k) j++;
      return `<tr class="phase ${rows[i].k}"><th colspan="${courts.length + 1}"><span>${kindName(rows[i].k)}　${esc(rows[i].t)}${j > i ? `〜${esc(rows[j].t)}` : ''}</span></th></tr>`;
    };
    const table = rows.length && courts.length ? `<div class="scroll fit" data-keep="grid" tabindex="0" role="region" aria-label="時刻とコートの表（横にスクロールできます）"><table class="grid" style="--n:${courts.length}"><thead><tr><th>時刻</th>${courts.map(c => `<th>${esc(courtName(c))}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r, i) => `${phase(i)}<tr><td>${edit ? `<button class="time-btn" data-act="time" data-id="${esc(r.t)}" aria-label="${esc(r.t)} の時刻を変更">${esc(r.t)}</button>` : esc(r.t)}</td>${courts.map(c => `<td data-court="${esc(courtName(c))}">${cell(r.t, c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : `<p class="empty">${filtered ? 'この日は、この条件の試合がありません。' : edit ? 'この日の時刻は、まだ決まっていません。' : 'この日の試合はありません。'}</p>`;
    const rest = waiting.filter(hit), moving = edit && all.find(m => m.id === S.moving);
    // 試合を動かしているあいだ、画面の上に出しておく案内
    const guideMove = moving ? `<p class="notice" style="position:sticky;top:48px;z-index:4">動かす試合：${esc(briefName(R.side(moving.h).label))} 対 ${esc(briefName(R.side(moving.a).label))}<br>移したいマスの「＋」か、入れ替える試合を押してください。<button class="link" style="color:inherit" data-act="move-cancel">やめる</button></p>` : '';
    return `${bar}${spans ? `<div class="play-note">${spans}</div>` : ''}${note}${guide}
      <div class="dates" data-keep="dates">${dates.map(d => `<button data-act="date" data-id="${esc(d)}" aria-pressed="${d === S.date}">${esc(day(d))}</button>`).join('')}</div>
      <div class="filters">
        <select id="q-stage" aria-label="ステージ">${opt('', 'すべてのステージ', S.stage)}${[...L.list(T.groups), ...L.list(T.brackets)].map(s => opt(s.id, s.name, S.stage)).join('')}</select>
        <select id="q-team" aria-label="チーム">${opt('', 'すべてのチーム', S.team)}${L.list(T.teams).map(t => opt(t.id, briefName(t.name), S.team)).join('')}</select>
      </div>
      ${edit && ready ? '<p class="sub grid-help">「＋」で試合を入れます。試合を押すと得点・チーム・審判を、時刻を押すと時刻と区切りを変えられます。</p>' : ''}
      ${guideMove}${guide ? '' : table}
      ${edit && ready && !filtered ? '<div class="bar add-row"><button class="btn" data-act="add-time">＋ 時刻を追加</button></div>' : ''}
      ${rest.length ? `<div class="head-row"><h2>時刻・コートが未定の試合</h2><span class="sub">${rest.length}試合</span></div><div class="cards">${rest.map(m => matchCard(m, R)).join('')}</div>` : ''}`;
  },

  league(T, R) {
    const groups = L.list(T.groups);
    if (!groups.length) return `<p class="empty">まだグループがありません。${canEdit() ? '<br><button class="btn main" data-act="group">グループを作る</button>' : ''}</p>`;
    const mark = { w: ['○', '勝ち'], d: ['△', '引き分け'], l: ['×', '負け'] };
    return playNote(T.leaguePlay, T.leagueRules) + groups.map((g, gi) => {
      const s = R.table(g.id);
      return `<div class="head-row"><h2>${esc(g.name)}</h2><span class="sub">${s.total ? s.left ? `残り${s.left}試合` : '全試合終了' : '試合未登録'}</span></div>
        ${gi === 0 ? '<p class="grid-hint rank-hint">← 順位表は横にスクロールできます →</p>' : ''}<div class="scroll rank-scroll" data-keep="lg-${esc(g.id)}" tabindex="0" role="region" aria-label="${esc(g.name)}の順位表（横にスクロールできます）"><table class="rank"><thead><tr><th class="name">順位・チーム</th>${['勝点', '試合', '勝', '分', '負', '得', '失', '得失', '最近5試合'].map(x => `<th${x === '最近5試合' ? ' class="form-col"' : ''}>${x}</th>`).join('')}</tr></thead><tbody>
        ${s.rows.map(r => `<tr><td class="name"><span><em>${s.rows.some(x => x.n) ? r.rank : '-'}</em>${badge(T.teams[r.id])}<span class="tn">${esc(teamName(r.id))}</span></span></td>
          <td class="pts">${r.pts}</td>${[r.n, r.w, r.d, r.l, r.gf, r.ga, r.gd > 0 ? `+${r.gd}` : r.gd].map(v => `<td>${v}</td>`).join('')}
          <td class="form-col"><span class="form">${r.form.slice(-5).map(f => `<i class="${f}" role="img" aria-label="${mark[f][1]}">${mark[f][0]}</i>`).join('')}</span></td></tr>`).join('')}
        </tbody></table></div>${s.rows.length ? '' : '<p class="empty">チームが登録されていません。</p>'}`;
    }).join('') + `<p class="sub" style="margin-top:20px">勝点: 勝ち${esc(T.win)}・分け${esc(T.draw)}・負け${esc(T.loss)}。並んだ場合は得失点差、総得点、直接対決の順で決まります。それでも並べば同順位です。最近5試合は ○勝ち・△引き分け・×負け。</p>`;
  },

  cup(T, R) {
    const admin = canEdit() ? `<div class="bar"><button class="btn main" data-act="bracket">トーナメントを作る</button></div>` : '';
    const bs = L.list(T.brackets);
    if (!bs.length) return admin + '<p class="empty">まだトーナメントがありません。</p>';
    return admin + bs.map(b => {
      const ms = L.bracketMatches(T, b.id), third = ms.find(m => m.third);
      if (L.isPlace(b)) {
        const tied = ms.some(m => [m.h, m.a].some(x => R.side(x).tied));
        return `<div class="head-row"><h2>${esc(b.name)}</h2>${canEdit() ? `<button class="link" data-act="edit-bracket" data-id="${esc(b.id)}">設定の変更・削除</button>` : ''}</div>
        <p class="sub place-note">順位別トーナメント${canEdit() ? '。試合をタップすると、得点・PK・対戦・日時・コート・審判を変更できます。' : ''}</p>
        ${playNote(b.play, b.rules)}
        ${tied && canEdit() ? '<p class="notice">予選が同順位のため、進出チームを自動で決められない枠があります。試合を開き、チームを直接選んでください。</p>' : ''}
        <ol class="place-list">${ms.map(m => `<li><div class="place-head"><b>${esc(m.time || '時刻未定')}</b><span>試合${esc(m.no)}</span><span>${esc(m.rn || '')}</span><span>${m.date ? esc(day(m.date)) : ''}${m.court ? ` ${esc(courtName(m.court))}` : ''}</span></div>${matchCard(m, R, { where: false })}</li>`).join('')}</ol>`;
      }
      const tied = ms.some(m => [m.h, m.a].some(x => R.side(x).tied));
      const rounds = Array.from({ length: Math.log2(b.size) }, (_, r) => ms.filter(m => m.r === r && !m.third).sort((x, y) => x.i - y.i));
      return `<div class="head-row"><h2>${esc(b.name)}</h2>${canEdit() ? `<button class="link" data-act="edit-bracket" data-id="${esc(b.id)}">設定の変更・削除</button>` : ''}</div>
        ${playNote(b.play, b.rules)}
        ${tied && canEdit() ? '<p class="notice">予選が同順位のため、進出チームを自動で決められない枠があります。試合を開き、チームを直接選んでください。</p>' : ''}
        <div class="scroll" data-keep="cup-${esc(b.id)}"><div class="tree">${rounds.map((x, r) => `<div class="round"><h3>${L.roundName(b.size, r)}</h3>${x.map(m => `<div class="cell">${matchCard(m, R, { where: false })}</div>`).join('')}</div>`).join('')}</div></div>
        ${third ? `<div class="third"><h3>3位決定戦</h3>${matchCard(third, R, { where: false })}</div>` : ''}`;
    }).join('');
  },

  final(T, R) {
    const rows = L.finalRanks(T, R);
    if (!rows.length) return '<p class="empty">トーナメントを作ると、結果から最終順位が自動で表示されます。</p>';
    return `<ol class="final">${rows.map(r => `<li class="${r.rank === 1 && r.id ? 'top' : ''}"><b>${esc(r.rank)}<small>位${r.tie ? 'タイ' : ''}</small></b>
      ${badge(T.teams[r.id])}<span><strong${r.id ? '' : ' class="sub"'}>${r.id ? esc(teamName(r.id)) : '未定'}</strong><span class="sub">${esc(r.src)}</span></span></li>`).join('')}</ol>`;
  },

  teams(T) {
    const groups = L.list(T.groups), teams = L.list(T.teams), admin = canEdit();
    const block = (name, ts, g) => `<div class="head-row"><h2>${esc(name)}</h2>${admin && g ? `<button class="link" data-act="group" data-id="${esc(g)}">名前の変更・削除</button>` : ''}</div>
      ${ts.length ? `<ul class="teams">${ts.map(t => `<li><button data-act="${admin ? 'team' : 'team-games'}" data-id="${esc(t.id)}"${isTempName(t.name) ? ` aria-label="${esc(briefName(t.name))} 未登録"` : ''}>${badge(t)}<span>${esc(shownName(t.name))}</span><span class="sub">${admin ? '編集' : '試合を見る'}</span></button></li>`).join('')}</ul>` : '<p class="sub">チームが登録されていません。</p>'}`;
    const rest = teams.filter(t => !T.groups?.[t.g]);
    // これから枠に置くチームは、空きの枠より上に出す
    const first = admin && hasEmptySlot(T), others = rest.length ? block(!groups.length ? '登録したチーム' : first ? 'まだ枠に置いていないチーム' : 'グループなし', rest) : '';
    // 準備は、この順番に進める。次にやることのボタンを目立たせる
    const next = admin ? nextAct(T) : '', steps = [['cup-info', 'カップ戦の設定'], ['add-team', 'チームを追加'], ['group', 'グループを作る'], ['board', '組み合わせを<wbr>決める']];
    return (admin ? `<ol class="bar steps">${steps.map(([act, name], i) => `<li><button class="btn${act === next ? ' main' : ''}" data-act="${act}"><b>${i + 1}</b><span>${name}</span></button></li>`).join('')}</ol>${next === 'league' ? '<div class="bar"><button class="btn main go" data-act="league">次は、予選を作る</button></div>' : ''}` : '')
      + (first ? others : '') + groups.map(g => block(g.name, teams.filter(t => t.g === g.id), g.id)).join('') + (first ? '' : others)
      + (teams.length || groups.length ? '' : `<p class="empty">まだチームがありません。${admin ? '<br>「チームを追加」で、チーム名とロゴを登録してください。' : ''}</p>`);
  },
};

function home() {
  if (!S.ready) return '<p class="empty">読み込んでいます…</p>';
  // これまでのカップ戦の一覧は、編集モードの編集者にだけ出す
  if (!canEdit()) return `<p class="empty">カップ戦の一覧は、編集者だけが見られます。<br>${S.auth.admin ? '右上の「編集」を押すと表示します。' : '結果を見るときは、案内されたURLかQRコードから開いてください。'}</p>`;
  const all = Object.entries(S.index || {}).sort((a, b) => (b[1].start || '').localeCompare(a[1].start || '')), cups = all.filter(([, c]) => !c.hidden), hidden = all.filter(([, c]) => c.hidden);
  // カップ戦1つ分。「削除」の上に「非表示」（非表示のものは「表示に戻す」）を置く
  const card = ([id, c]) => `<li><a href="${esc(routeHash(false, id, 'games'))}"><strong>${esc(c.name)}</strong><span class="sub">${esc(meta(c))}</span></a><div class="cup-side">
    ${c.hidden ? `<button class="cup-hide" data-act="cup-show" data-id="${esc(id)}" aria-label="「${esc(c.name)}」を表示に戻す">表示に戻す</button>` : `<button class="cup-hide" data-act="cup-hide" data-id="${esc(id)}" aria-label="「${esc(c.name)}」を非表示にする">非表示</button>`}
    <button class="cup-del" data-act="cup-del" data-id="${esc(id)}" aria-label="「${esc(c.name)}」を削除">削除</button></div></li>`;
  const swap = store?.mode === 'firebase' && S.index && planSampleReplacement(S.index).show;
  const asks = S.access?.requests.length;
  return `<div class="bar"><button class="btn main" data-act="cup-info" data-id="new">カップ戦を追加</button>${S.auth.owner ? `<button class="btn" data-act="people">編集できる人${asks ? `（申請${asks}件）` : ''}</button>` : ''}</div>
    ${swap ? '<div class="bar"><button class="btn" data-act="swap-testdata">見本をテストデータに入れ替える</button></div>' : ''}
    ${S.index === null ? '<p class="empty">読み込んでいます…</p>' : cups.length
      ? `<ul class="cups">${cups.map(card).join('')}</ul>`
      : `<p class="empty">${hidden.length ? '表示しているカップ戦はありません。' : 'まだカップ戦がありません。'}</p>`}
    ${hidden.length ? `<details class="hidden-cups" id="hidden-cups"${$('hidden-cups')?.open ? ' open' : ''}><summary>非表示のカップ戦（${hidden.length}件）</summary><div><p class="sub">データは残っています。閲覧モードと、ログインしていない人には表示されません。</p><ul class="cups">${hidden.map(card).join('')}</ul></div></details>` : ''}`;
}
function setHidden(id, hidden) {
  const c = S.index?.[id];
  if (!canEdit() || !c) return;
  commit(store.update(id, { hidden }, { ...c, hidden }), hidden ? `「${c.name}」を非表示にしました。一覧の下の「非表示のカップ戦」から、いつでも戻せます` : `「${c.name}」を表示に戻しました`);
}
const meta = c => [c.start && day(c.start) + (c.end && c.end !== c.start ? `〜${day(c.end)}` : ''), c.venue, c.category].filter(Boolean).join(' / ');

function render() {
  // 非表示のカップ戦は、編集モードの編集者にだけ出す
  const closed = S.closed || (!!S.T?.hidden && !canEdit()), T = S.tid && !closed ? S.T : null, focus = document.activeElement?.id;
  // 絞り込んでいたチームやステージが削除されたら、絞り込みをやめる
  if (T && S.team && !T.teams[S.team]) S.team = '';
  if (T && S.stage && !T.groups[S.stage] && !T.brackets[S.stage]) S.stage = '';
  const keep = Object.fromEntries([...document.querySelectorAll('[data-keep]')].map(e => [e.dataset.keep, e.scrollLeft]));
  const { user } = S.auth;
  const admin = canEdit();
  document.title = T ? `${T.name}｜${APP}` : APP;
  // ロゴのあるカップ戦だけ、印の場所を広げる
  document.documentElement.classList.toggle('logos', L.list(T?.teams).some(logoSrc));
  const headEl = $('head');
  headEl.className = S.tid ? '' : 'is-home';
  const notices = `${store?.mode === 'demo' && !viewMode ? '<p class="notice">お試しモード：入力した内容はこの端末だけに保存され、ほかの人には見えません。</p>' : ''}${S.sync.pending ? '<p class="notice">まだ送信されていない変更があります。</p>' : ''}${T?.hidden ? `<p class="notice">このカップ戦は非表示です。閲覧モードと、ログインしていない人には表示されません。<button class="link" style="color:inherit" data-act="cup-show" data-id="${esc(S.tid)}">表示に戻す</button></p>` : ''}`;
  // 編集者だけ、「閲覧｜編集」を押してモードを切り替えられる（同じカップ戦・同じタブのまま）。今のモードに色と✓が付く
  // 編集できない人が編集モードのURLを開いたときと、編集モードの一覧（閲覧モードにはない画面）では、何も表示しない
  const modeButton = (id, name) => `<button type="button" id="mode-${id}" data-act="switch-mode" data-id="${id}" aria-pressed="${(id === 'view') === viewMode}">${name}</button>`;
  const modeBadge = L.canSwitchMode(S.auth.admin) && (S.tid || viewMode)
    ? `<span class="mode-switch" role="group" aria-label="モードの切り替え">${modeButton('view', '閲覧')}${modeButton('edit', '編集')}</span>`
    : viewMode ? '<span class="mode-badge">閲覧モード</span>' : '';
  const authBtn = `<span class="brand-actions">${modeBadge}${!viewMode && store?.mode === 'firebase' ? user ? '<button class="logout" data-act="logout">ログアウト</button>' : '<button data-act="login">編集者ログイン</button>' : ''}</span>`;
  // 一覧へ戻れるのは、編集モードの編集者だけ。ほかの人には、リンクのないチーム名を出す
  const back = canEdit() ? '<a href="#"><img class="brand-mark" src="logo.png" alt="" width="28" height="32"><span>← カップ戦一覧</span></a>' : '<a><img class="brand-mark" src="logo.png" alt="" width="28" height="32"><span>TEAM リフレSC</span></a>';
  headEl.innerHTML = S.tid
    ? `${notices}<div class="head-in"><div class="brand">${back}${authBtn}</div>
    <h1>${esc(T?.name || 'カップ戦')}</h1><div class="head-sub"><p class="meta">${esc(T ? meta(T) : '')}</p>${T && canEdit() ? '<span class="head-actions"><button class="head-poster-btn" data-act="poster">QRポスター</button><button class="head-poster-btn" data-act="cup-info">カップ戦の設定</button></span>' : ''}</div></div>`
    : `${notices}<div class="hero"><div class="head-in"><div class="brand"><a>TEAM リフレSC</a>${authBtn}</div>
    <div class="hero-body"><div class="hero-visual"><img class="hero-emblem" src="logo.png" alt="TOCHIGI re-F-re 2004 SOCCER CLUB エンブレム" width="112" height="126"></div><div class="hero-copy"><p class="motto">RISE TO THE CHALLENGE</p><h1>${esc(APP)}</h1><p class="meta">リーグ戦・トーナメント戦の日程と結果</p></div></div></div></div>`;
  $('tabs').innerHTML = T ? `<div data-keep="tabs">${tabsNow().map(([k, n]) => `<a href="${esc(routeHash(viewMode, S.tid, k))}"${k === S.tab ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</div>` : '';
  let body;
  if (S.error) body = `<p class="empty">${esc(S.error)}</p>`;
  else if (!S.tid) body = home();
  else if (closed) body = !viewMode && !S.ready ? '<p class="empty">読み込んでいます…</p>' : `<p class="empty">このカップ戦は、現在表示していません。${S.auth.admin ? '<br>右上の「編集」を押すと、表示に戻せます。' : ''}</p>`;
  else if (S.T === undefined) body = '<p class="empty">読み込んでいます…</p>';
  else if (!T) body = '<p class="empty">このカップ戦は見つかりませんでした。削除された可能性があります。</p>';
  else body = views[S.tab](T, L.resolver(T));
  if (!viewMode && user && !admin) body = `<p class="notice">${esc(user.email)} には登録の権限がありません。結果の閲覧はできます。<br>${S.auth.requested
    ? '編集の許可を申請済みです。管理者が許可したら、このページを開き直してください。'
    : S.auth.error ? '' : '<button class="link" style="color:inherit" data-act="request-edit">編集の許可を申請する</button>'}</p>` + body;
  $('main').innerHTML = body;
  $('foot').innerHTML = T ? `${canEdit() ? '<button class="link" data-act="poster">QRポスターを作成</button>' : ''}<button class="link" data-act="share">${viewMode ? 'このカップ戦のURLをコピー' : '閲覧用URLをコピー'}</button>` : '';
  for (const e of document.querySelectorAll('[data-keep]')) e.scrollLeft = keep[e.dataset.keep] || 0;
  markClippedNames();
  if (focus && !$('dlg').open) $(focus)?.focus();
}

// 順位表で、長すぎて省略記号になったチーム名にだけ、全体を読めるツールチップを付ける
function markClippedNames() {
  for (const n of document.querySelectorAll('.rank .tn')) {
    if (n.scrollWidth > n.clientWidth + 1) n.title = n.textContent; else n.removeAttribute('title');
  }
}
addEventListener('resize', () => markClippedNames());
if (document.fonts?.ready) document.fonts.ready.then(() => markClippedNames());

// ---------- 試合形式とルール備考の入力欄 ----------

function playFields(prefix, play, rules, legend) {
  const kind = play?.kind || '';
  const minSel = play && L.PLAY_MINUTES.includes(play.min) ? String(play.min) : play ? 'custom' : '20';
  const brkSel = play?.kind === 'half' && L.PLAY_BREAKS.includes(play.brk) ? String(play.brk) : play?.kind === 'half' ? 'custom' : String(L.DEFAULT_PLAY_FORMAT.brk);
  const mins = L.PLAY_MINUTES.map(n => opt(n, `${n}分`, minSel)).join('') + opt('custom', 'その他（入力）', minSel);
  const brks = L.PLAY_BREAKS.map(n => opt(n, `${n}分`, brkSel)).join('') + opt('custom', 'その他（入力）', brkSel);
  return `<fieldset class="play" data-play="${prefix}"><legend>${esc(legend)}</legend>
    <label>試合形式<select name="${prefix}-kind" data-play-kind>
      ${opt('', '未設定', kind)}${opt('one', '1本', kind)}${opt('half', '前後半', kind)}</select></label>
    <div class="two" data-play-min${kind ? '' : ' hidden'}><label><span data-play-minlabel>${kind === 'half' ? 'ハーフの時間' : '試合時間'}</span><select name="${prefix}-min" data-play-minsel>${mins}</select></label>
      <label data-play-mincustom${minSel === 'custom' ? '' : ' hidden'}>分数を入力<input name="${prefix}-minc" type="number" inputmode="numeric" min="1" max="120" value="${minSel === 'custom' ? esc(play.min) : ''}"></label></div>
    <div class="two" data-play-brk${kind === 'half' ? '' : ' hidden'}><label>休憩<select name="${prefix}-brk" data-play-brksel>${brks}</select></label>
      <label data-play-brkcustom${brkSel === 'custom' ? '' : ' hidden'}>分数を入力<input name="${prefix}-brkc" type="number" inputmode="numeric" min="0" max="60" value="${brkSel === 'custom' ? esc(play.brk) : ''}"></label></div>
    <label>ルール備考（任意）<textarea name="${prefix}-rules" rows="3" maxlength="${L.RULES_MAX}" placeholder="例 引き分けPK（3名）">${esc(rules || '')}</textarea></label>
  </fieldset>`;
}

function wirePlayFields(f) {
  for (const box of f.querySelectorAll('[data-play]')) {
    const q = s => box.querySelector(s);
    const sync = () => {
      const kind = q('[data-play-kind]').value;
      q('[data-play-min]').hidden = !kind;
      q('[data-play-brk]').hidden = kind !== 'half';
      q('[data-play-minlabel]').textContent = kind === 'half' ? 'ハーフの時間' : '試合時間';
      q('[data-play-mincustom]').hidden = !kind || q('[data-play-minsel]').value !== 'custom';
      q('[data-play-brkcustom]').hidden = kind !== 'half' || q('[data-play-brksel]').value !== 'custom';
    };
    // 前後半に切り替えたときは、15分ハーフ・休憩5分（初期値）をあらかじめ選ぶ
    q('[data-play-kind]').addEventListener('change', () => {
      if (q('[data-play-kind]').value !== 'half') return;
      q('[data-play-minsel]').value = L.DEFAULT_PLAY_FORMAT.min;
      q('[data-play-brksel]').value = L.DEFAULT_PLAY_FORMAT.brk;
    });
    box.addEventListener('change', sync);
    sync();
  }
}

// 入力欄から試合形式とルール備考を読む。戻り値は { play, rules } または { error }
function readPlayFields(d, prefix) {
  const pick = (sel, custom) => sel === 'custom' ? custom : sel;
  const p = L.parsePlayFormat(d[`${prefix}-kind`], pick(d[`${prefix}-min`], d[`${prefix}-minc`]), pick(d[`${prefix}-brk`], d[`${prefix}-brkc`]));
  if (p.error) return p;
  const r = L.parseRules(d[`${prefix}-rules`]);
  if (r.error) return r;
  return { play: p.value, rules: r.value };
}

// 試合形式とルール備考の表示（見る人にも表示する）
function playNote(play, rules) {
  const label = L.playFormatLabel(play), text = typeof rules === 'string' ? rules.trim() : '';
  if (!label && !text) return '';
  return `<div class="play-note">${label ? `<p class="play-fmt"><span>試合形式</span>${esc(label)}</p>` : ''}${text ? `<p class="play-rules"><span>ルール備考</span>${esc(text)}</p>` : ''}</div>`;
}

// ---------- 入力画面 ----------

// ある条件に合うチームを含むトーナメント枠を「未定」へ戻す変更を作る
function clearRefs(test, skip = {}) {
  const p = {};
  for (const m of L.list(S.T.matches)) {
    if (m.k !== 'b' || skip[m.id]) continue;
    for (const k of ['h', 'a']) if (test(m[k] || '')) p[`matches.${m.id}.${k}`] = '';
  }
  return p;
}
const drop = ms => Object.fromEntries(ms.map(m => [`matches.${m.id}`, DEL]));

// トーナメントの枠の選択肢。m は対象の試合（新しく作る順位別トーナメントの試合なら { b, fresh: true }）
function refOptions(cur, m) {
  const T = S.T, free = m && (m.fresh || L.isPlace(T.brackets?.[m.b])); // 順位別トーナメントは、どの試合の勝者・敗者でも選べる
  const prev = !m ? [] : free
    ? L.list(T.matches).filter(x => x.k === 'b' && x.id !== m.id).sort((x, y) => (x.b === m.b ? 0 : 1) - (y.b === m.b ? 0 : 1) || x.no - y.no)
    : L.bracketMatches(T, m.b).filter(x => x.r < m.r);
  const ranks = L.list(T.groups).flatMap(g => L.list(T.teams).filter(t => t.g === g.id).map((_, i) => [`G:${g.id}:${i + 1}`, `${g.name} ${i + 1}位`]));
  const part = (name, items) => items.length ? `<optgroup label="${name}">${items.map(([v, l]) => opt(v, l, cur)).join('')}</optgroup>` : '';
  const from = x => `${x.b !== m?.b ? `${T.brackets?.[x.b]?.name || ''} ` : ''}試合${x.no}`;
  return opt('', '未定', cur) + (!m || free || m.r === 0 ? opt('BYE', '不戦勝（相手なし）', cur) : '')
    + part('予選の順位', ranks)
    + part('前の試合の結果', prev.flatMap(x => [[`W:${x.id}`, `${from(x)}の勝者`], [`L:${x.id}`, `${from(x)}の敗者`]]))
    + part('チームを直接選ぶ', L.list(T.teams).map(t => [`T:${t.id}`, briefName(t.name)]));
}

// 選択欄。最後の「新しく入力する」を選ぶと、すぐ下に入力欄が出る
const pickOrType = (text, name, options, more, attrs = '', value = '') => `<label>${text}<select id="f-${name}" name="${name}" data-new="f-${name}-new">${options}${more}</select>
  <input id="f-${name}-new" name="${name}-new" class="new-text" value="${esc(value)}" ${attrs} hidden></label>`;
const teamField = (text, name, options) => pickOrType(text, name, options, opt(NEW, '＋ 新しいチーム名を入力…'), 'maxlength="40" placeholder="チーム名" aria-label="新しいチーム名" autocomplete="off" data-name') + logoRow(name, 'small');
// 対戦の欄で選んでいる（入力している）チームの、ロゴの登録欄。names は欄の名前の並び
const sideLogos = (f, names, R) => wireLogos(f, names.map(name => ({ key: name, team() {
  if (f[name].value === NEW) return newTeam(`new-${name}`, f[`${name}-new`].value);
  const { id } = R.side(f[name].value), t = S.T.teams[id];
  return t && !isTempName(t.name) ? { ...t, id } : null;
} })));
// 新しく入力したチームのidの対応 { new-h: 登録したチームのid }。refs は { 欄の名前: 対戦の値 }
const newIds = refs => Object.fromEntries(Object.entries(refs).filter(([, v]) => v?.startsWith('T:')).map(([name, v]) => [`new-${name}`, v.slice(2)]));
function wireNew(f) {
  const sync = () => { for (const s of f.querySelectorAll('[data-new]')) $(s.dataset.new).hidden = s.value !== NEW; };
  f.addEventListener('change', e => { sync(); if (e.target.value === NEW) $(e.target.dataset.new)?.focus(); });
  sync();
}

// チームの欄を読む。新しいチーム名なら、登録する変更を p に足す（g はグループ。null はトーナメントで、どのグループの同名チームも使う）
// 新しいチーム名が空なら null
function takeTeam(d, name, g, p) {
  if (d[name] !== NEW) return d[name] || '';
  const text = (d[`${name}-new`] || '').trim(), teams = L.list(S.T.teams);
  if (!text) return null;
  const same = teams.filter(t => nameKey(t.name) === nameKey(text)), have = same.find(t => g === null || t.g === g);
  if (have) return `T:${have.id}`;
  // グループなしで登録済みなら、二重に登録せず、そのチームをこのグループに入れる
  const free = same.find(t => !S.T.groups[t.g]);
  if (free) { p[`teams.${free.id}.g`] = g; return `T:${free.id}`; }
  const added = Object.entries(p).filter(([k, v]) => k.startsWith('teams.') && v.name), twin = added.find(([, v]) => v.name === text);
  if (twin) return `T:${twin[0].slice(6)}`;
  const id = L.uid('t'), n = teams.length + added.length;
  p[`teams.${id}`] = { name: text, g: g || '', color: L.COLORS[n % L.COLORS.length], order: Date.now() + n };
  return `T:${id}`;
}

// 審判の欄。「この試合のチーム」に出すチーム名は wireSides で入れる
function refereeField(cur) {
  const teams = refereeTeams(S.T, cur), typed = cur && cur !== BOTH && !/^[MST]:/.test(cur);
  // いまチームがいない枠でも、保存したときに消えないよう選択肢に残す
  const lost = cur.startsWith('S:') && !teams.some(([v]) => v === cur);
  return pickOrType('審判', 'ref', `${opt('', 'なし', cur)}
    <optgroup label="この試合のチーム">${opt('M:h', '上', cur)}${opt('M:a', '下', cur)}${opt(BOTH, BOTH_TEXT, cur)}</optgroup>
    <optgroup label="チーム">${lost ? opt(cur, 'いまの設定（チームなし）', cur) : ''}${teams.map(([v, name]) => opt(v, briefName(name), cur)).join('')}</optgroup>`,
  opt(NEW, '自由入力…', typed ? NEW : ''), 'maxlength="30" placeholder="審判名など" aria-label="審判名"', typed ? cur : '') + '<p class="sub" id="ref-note" hidden></p>';
}
// 審判の「この試合のチーム」に、いま選んでいる対戦のチーム名を出す。names は [上, 下] を返す関数
// 当該は選択欄に2チームの名前が入りきらないので、すぐ下に出す
function wireSides(f, names) {
  const note = f.querySelector('#ref-note');
  const sync = () => {
    const [h, a] = names().map(name => briefName(name) || '未定');
    f.ref.querySelector('[value="M:h"]').textContent = `上：${h}`;
    f.ref.querySelector('[value="M:a"]').textContent = `下：${a}`;
    note.hidden = f.ref.value !== BOTH;
    note.textContent = `前半：${h}　後半：${a}`;
  };
  f.addEventListener('input', sync);
  f.addEventListener('change', sync);
  sync();
}
// 対戦の欄で、いま選んでいる（入力している）名前。「Aリーグ 3位」などの枠は、チームが決まっていればチーム名にする
const pickedName = (f, name, R) => f[name].value === NEW ? f[`${name}-new`].value.trim() : R.side(f[name].value).label;
// トーナメントのすべての試合の審判をまとめて選ぶ欄。first と last は、ほかの選択肢の前と後ろに足す [値, 表示]
const refereeAllField = (text, first, last = []) => `<label>${text}<select id="f-refs" name="refs">${[first, [BOTH, BOTH_TEXT], ['M:h', '上のチーム'], ['M:a', '下のチーム'], ...last].map(([v, name]) => opt(v, name, first[0])).join('')}</select></label>`;
const takeReferee = d => d.ref === NEW ? (d['ref-new'] || '').trim() : d.ref || '';

const rankFields = m => `<div class="two">${field('勝者の最終順位', 'pw', m.pw ?? '', 'type="number" inputmode="numeric" min="1" max="200" placeholder="決めない"')}${field('敗者の最終順位', 'pl', m.pl ?? '', 'type="number" inputmode="numeric" min="1" max="200" placeholder="決めない"')}</div>
  ${field('試合の呼び名', 'rn', m.rn || '', 'maxlength="30" placeholder="準決勝、3位決定戦 など"')}`;
// 戻り値は { pw, pl, rn }（決めない順位は null）または { error }
function takeRanks(d) {
  const num = v => !v ? null : /^\d{1,3}$/.test(v) && +v >= 1 && +v <= 200 ? +v : NaN, pw = num(d.pw), pl = num(d.pl);
  if (Number.isNaN(pw) || Number.isNaN(pl)) return { error: '最終順位は1〜200の数字で入力してください' };
  if ((pw === null) !== (pl === null)) return { error: '勝者と敗者の最終順位を両方入力するか、両方空欄にしてください' };
  if (pw !== null && pw === pl) return { error: '勝者と敗者の最終順位は別の数字にしてください' };
  return { pw, pl, rn: (d.rn || '').trim() };
}

// 登録済みの試合：得点・チーム・審判・時刻・コートを変える
function matchDialog(id) {
  const T = S.T;
  if (!T.matches[id]) return;
  const m = { id, ...T.matches[id] }, R = L.resolver(T), cup = m.k === 'b', b = T.brackets[m.b], place = cup && L.isPlace(b);
  const h = R.side(m.h), a = R.side(m.a);
  const step = (name, team, v, who = briefName(team)) => `<div class="row"><span>${esc(who)}</span><div class="step"><button type="button" data-step="-1" data-for="${name}" aria-label="${esc(who)}を1減らす">−</button><input id="f-${name}" name="${name}" type="number" inputmode="numeric" min="0" max="99" value="${esc(v)}" aria-label="${esc(who)}の${name[1] === 'p' ? 'PK' : '得点'}"><button type="button" data-step="1" data-for="${name}" aria-label="${esc(who)}を1増やす">＋</button></div></div>`;
  const members = L.list(T.teams).filter(t => t.g === m.g || [m.h, m.a].includes(`T:${t.id}`));
  const options = cur => cup ? refOptions(cur, m) : members.map(t => opt(`T:${t.id}`, briefName(t.name), cur)).join('');
  const courts = [...new Set([...L.courtsOf(T), m.court].filter(Boolean))];
  // ほかの試合が「この試合の勝者・敗者」を使っているトーナメントの試合は消せない
  const linked = L.list(T.matches).some(x => [x.h, x.a].some(r => r === `W:${id}` || r === `L:${id}`));
  const round = !cup ? '' : place ? `試合${m.no}${m.rn ? ` ${m.rn}` : ''}` : L.roundName(b?.size, m.r, m.third);
  const f = openDialog(`${label(m)}${round ? ` ${round}` : ''}`, `
    <div class="score">${step('hs', h.label, m.hs)}${step('as', a.label, m.as)}</div>
    ${cup ? `<div class="score" id="pk" hidden><p class="sub">同点のため、PK戦のスコアを入力してください</p>${step('hp', h.label, m.hp)}${step('ap', a.label, m.ap)}</div>` : ''}
    <details${L.played(m) ? '' : ' open'}><summary>チーム・審判・時刻・コートを変更</summary><div>
      ${teamField('対戦（上）', 'h', options(m.h))}${teamField('対戦（下）', 'a', options(m.a))}
      ${refereeField(m.ref || '')}
      ${field('日付', 'date', m.date, 'type="date"')}
      <div class="two">${field('時刻', 'time', m.time, 'type="time"')}<label>コート<select id="f-court" name="court">${opt('', '未定', m.court)}${courts.map(c => opt(c, courtName(c), m.court)).join('')}</select></label></div>
      ${place ? rankFields(m) : ''}
      <div class="bar"><button type="button" class="btn" id="move">この試合を動かす・入れ替える</button>${L.isSet(m) ? '<button type="button" class="btn" id="unset">時刻・コートを未定に戻す</button>' : ''}${!cup || (place && !linked) ? '<button type="button" class="btn danger" id="del">この試合を削除</button>' : ''}</div></div></details>`,
  '保存', d => {
    const num = v => v === '' || v === undefined ? null : /^\d{1,2}$/.test(v) ? +v : NaN;
    const [hs, as] = [num(d.hs), num(d.as)], tie = cup && hs !== null && hs === as;
    const [hp, ap] = tie ? [num(d.hp), num(d.ap)] : [null, null], p = {};
    if ([hs, as, hp, ap].some(Number.isNaN)) return '得点は0〜99の数字で入力してください';
    if ((hs === null) !== (as === null)) return '両チームの得点を入力してください';
    if (tie && (hp === null || ap === null || hp === ap)) return 'PK戦のスコアを、差がつく形で入力してください';
    const g = cup ? null : m.g, th = takeTeam(d, 'h', g, p), ta = takeTeam(d, 'a', g, p);
    if (th === null || ta === null) return '新しいチーム名を入力してください';
    if (th && th === ta) return '上と下に同じチーム（枠）は選べません';
    const ranks = place ? takeRanks(d) : {};
    if (ranks.error) return ranks.error;
    const next = { hs, as, hp, ap, date: d.date, time: d.time, court: d.court, h: th, a: ta, ref: takeReferee(d), ...ranks };
    if (['date', 'time', 'court', 'h', 'a'].some(k => m[k] !== next[k])) {
      const problem = L.slotProblem(T, R, { id, ...next });
      if (problem) return problem;
    }
    for (const [k, v] of Object.entries(next)) if ((m[k] ?? '') !== (v ?? '')) p[`matches.${id}.${k}`] = v ?? DEL;
    const pics = logos.put(p, newIds({ h: th, a: ta }));
    if (Object.keys(p).length) save(p, undefined, pics);
  }, L.played(m) ? '<button type="button" class="btn danger" id="undo">結果を取り消す</button>' : '');

  wireNew(f);
  const logos = sideLogos(f, ['h', 'a'], R);
  wireSides(f, () => ['h', 'a'].map(name => pickedName(f, name, R)));
  const pk = () => { const x = f.querySelector('#pk'); if (x) x.hidden = !(f.hs.value !== '' && f.hs.value === f.as.value); };
  f.addEventListener('input', pk); pk();
  f.addEventListener('click', async e => {
    const btn = e.target.closest('button');
    if (btn?.dataset.step) {
      const i = f[btn.dataset.for], other = f[{ hs: 'as', as: 'hs', hp: 'ap', ap: 'hp' }[btn.dataset.for]];
      i.value = Math.min(99, Math.max(0, (i.value === '' ? 0 : +i.value) + +btn.dataset.step));
      if (other.value === '') other.value = 0; // 片方だけ押せば、もう片方は0点になる
      pk();
    } else if (btn?.id === 'undo' && await ask('この試合の結果を取り消し、試合前の状態に戻します。', '取り消す')) {
      save(Object.fromEntries(['hs', 'as', 'hp', 'ap'].map(k => [`matches.${id}.${k}`, DEL])), '結果を取り消しました');
      $('dlg').close();
    } else if (btn?.id === 'move') {
      // 表の画面へ移り、次に押したマスか試合を行き先にする
      $('dlg').close();
      Object.assign(S, { moving: id, stage: '', team: '', date: m.date || S.date });
      if (S.tab === 'games') render(); else location.hash = routeHash(viewMode, S.tid, 'games');
    } else if (btn?.id === 'unset') {
      save(Object.fromEntries(['date', 'time', 'court'].map(k => [`matches.${id}.${k}`, ''])), '時刻・コートを未定に戻しました');
      $('dlg').close();
    } else if (btn?.id === 'del' && await ask('この試合を削除します。元には戻せません。', '削除する')) {
      save(drop([m]), '試合を削除しました');
      $('dlg').close();
    }
  });
}

// 表の空いたマス：未定の試合を選ぶか、新しい試合を作って入れる
function slotDialog(date, time, court) {
  const T = S.T, R = L.resolver(T), k = L.dayRows(T, date).find(r => r.t === time)?.k || 'g';
  const groups = L.list(T.groups), cups = L.list(T.brackets).filter(L.isPlace);
  const waiting = L.list(T.matches).filter(m => !L.isOut(m) && !L.isSet(m)).sort((x, y) => (x.k === k ? 0 : 1) - (y.k === k ? 0 : 1) || (x.no ?? 0) - (y.no ?? 0));
  const src = waiting[0]?.k === k ? waiting[0].id : `new-${k}`;
  const f = openDialog(`${day(date)} ${time} ${courtName(court)}`, `
    <label>入れる試合<select id="f-src" name="src"><optgroup label="新しい試合">${opt('new-g', '予選リーグの試合を作る', src)}${opt('new-b', 'トーナメントの試合を作る', src)}</optgroup>
      ${waiting.length ? `<optgroup label="時刻・コートが未定の試合">${waiting.map(m => opt(m.id, `${label(m)}${m.k === 'b' ? ` 試合${m.no}` : ''}　${briefName(R.side(m.h).label)} 対 ${briefName(R.side(m.a).label)}`, src)).join('')}</optgroup>` : ''}</select></label>
    <p class="sub" id="pair" hidden></p>
    <div class="part" data-part="new-g">${pickOrType('グループ', 'g', groups.map(g => opt(g.id, g.name, S.stage)).join(''), opt(NEW, '＋ 新しいグループを作る…'), 'maxlength="20" placeholder="グループ名" aria-label="新しいグループ名"', `${String.fromCharCode(65 + groups.length % 26)}グループ`)}
      ${teamField('対戦（上）', 'gh', '')}${teamField('対戦（下）', 'ga', '')}</div>
    <div class="part" data-part="new-b">${pickOrType('トーナメント', 'b', cups.map(b => opt(b.id, b.name, S.stage)).join(''), opt(NEW, '＋ 新しいトーナメントを作る…'), 'maxlength="30" placeholder="トーナメントの名前" aria-label="新しいトーナメントの名前"', '決勝トーナメント')}
      ${teamField('対戦（上）', 'bh', refOptions('', { b: cups[0]?.id, fresh: true }))}${teamField('対戦（下）', 'ba', refOptions('', { b: cups[0]?.id, fresh: true }))}
      ${rankFields({})}</div>
    ${refereeField('')}`, '入れる', d => {
    const p = {}, at = { date, time, court }, ref = takeReferee(d);
    let pics; // 一緒に登録するロゴの画像
    // 登録済みの試合を、このマスへ移す
    const move = m => {
      const problem = L.slotProblem(T, R, { ...m, ...at });
      if (problem) return problem;
      for (const [key, v] of Object.entries({ ...at, ...(ref ? { ref } : {}) })) p[`matches.${m.id}.${key}`] = v;
      save(p, '試合を入れました', pics);
    };
    const picked = waiting.find(m => m.id === d.src);
    if (picked) return move(picked);
    let m;
    if (d.src === 'new-g') {
      let g = d.g;
      if (g === NEW) {
        const name = d['g-new'].trim();
        if (!name) return 'グループ名を入力してください';
        g = L.uid('g');
        Object.assign(p, pinReferees(T));
        p[`groups.${g}`] = { name, order: Date.now() };
      }
      const h = takeTeam(d, 'gh', g, p), a = takeTeam(d, 'ga', g, p);
      if (h === null || a === null) return '新しいチーム名を入力してください';
      if (!h || !a) return 'チームを選んでください';
      if (h === a) return '違うチームを選んでください';
      pics = logos.put(p, newIds({ gh: h, ga: a }), ['gh', 'ga']);
      // 同じ対戦が未定で残っていれば、二重に作らずその試合を入れる
      const same = waiting.find(x => x.k === 'g' && x.g === g && [x.h, x.a].includes(h) && [x.h, x.a].includes(a));
      if (same) return move(same);
      m = { k: 'g', g, h, a };
    } else {
      let b = d.b;
      if (b === NEW) {
        const name = d['b-new'].trim();
        if (!name) return 'トーナメントの名前を入力してください';
        b = L.uid('b');
        p[`brackets.${b}`] = { name, size: 0, start: 1, order: Date.now(), fmt: 'place', preset: 'free' };
      }
      const h = takeTeam(d, 'bh', null, p), a = takeTeam(d, 'ba', null, p), ranks = takeRanks(d);
      if (h === null || a === null) return '新しいチーム名を入力してください';
      if ([h, a].includes('BYE')) return '表に入れる試合では、不戦勝は選べません';
      if (h && h === a) return '上と下に同じチーム（枠）は選べません';
      if (ranks.error) return ranks.error;
      pics = logos.put(p, newIds({ bh: h, ba: a }), ['bh', 'ba']);
      const no = Math.max(0, ...L.bracketMatches(T, b).map(x => x.no ?? 0)) + 1;
      m = { k: 'b', b, no, rn: ranks.rn, h, a, ...(ranks.pw ? { pw: ranks.pw, pl: ranks.pl } : {}) };
    }
    const problem = L.slotProblem(T, R, { ...m, ...at });
    if (problem) return problem;
    save({ ...p, [`matches.${L.uid('m')}`]: { ...m, ...at, ref } }, '試合を入れました', pics);
  });
  const logos = sideLogos(f, ['gh', 'ga', 'bh', 'ba'], R);
  const part = () => {
    for (const x of f.querySelectorAll('[data-part]')) x.hidden = x.dataset.part !== f.src.value;
    // 選択欄では長いチーム名が途中で切れるので、選んだ試合の対戦を下に全部出す
    const m = waiting.find(x => x.id === f.src.value), pair = f.querySelector('#pair');
    pair.hidden = !m;
    pair.textContent = m ? `対戦：${briefName(R.side(m.h).label)} 対 ${briefName(R.side(m.a).label)}` : '';
  };
  const fill = () => {
    const o = L.list(T.teams).filter(t => t.g === f.g.value);
    ['gh', 'ga'].forEach((name, n) => { f[name].innerHTML = o.map((t, i) => opt(`T:${t.id}`, briefName(t.name), i === n ? `T:${t.id}` : '')).join('') + opt(NEW, '＋ 新しいチーム名を入力…', o.length > n ? '' : NEW); });
  };
  fill();
  f.src.onchange = part; part();
  f.g.onchange = fill;
  wireNew(f);
  wireSides(f, () => {
    const m = waiting.find(x => x.id === f.src.value);
    return m ? [m.h, m.a].map(x => R.side(x).label) : (f.src.value === 'new-g' ? ['gh', 'ga'] : ['bh', 'ba']).map(name => pickedName(f, name, R));
  });
}

// 表の時刻：時刻と区切りを変える。t がなければ新しい行を足す
function timeDialog(date, t) {
  const T = S.T, rows = L.dayRows(T, date), row = rows.find(r => r.t === t), last = rows[rows.length - 1];
  const step = L.blocksOf(rows).pop()?.step || 30, first = row ? t : last ? L.toStr(Math.min(1439, L.toMin(last.t) + step)) : '09:00';
  const f = openDialog(row ? `${day(date)} ${t} の変更` : `${day(date)} 時刻を追加`, `
    ${field(row ? '時刻' : '追加する時刻', 'to', first, 'type="time" required')}
    ${row ? '<label class="check"><input type="checkbox" name="shift">これより後の時刻も、同じだけずらす</label>' : ''}
    <label>区切り<select id="f-k" name="k">${KINDS.map(([v, n]) => opt(v, n, row?.k || last?.k || 'g')).join('')}</select></label>
    ${row ? `<label class="check"><input type="checkbox" name="follow" checked>区切りを変えたら、これより後の時刻も同じ区切りにする</label>
    <p class="sub">入っている試合も、一緒に新しい時刻へ移ります。</p>` : ''}`, row ? '保存' : '追加', d => {
    if (!d.to) return '時刻を入力してください';
    if (!row) {
      if (rows.some(r => r.t === d.to)) return 'その時刻は、もう表にあります';
      return void save({ schedule: L.withRows(T, date, [...rows, { t: d.to, k: d.k }]) }, '時刻を追加しました');
    }
    const r = L.editRow(rows, t, { to: d.to, shift: !!d.shift, k: d.k, follow: !!d.follow });
    if (r.error) return r.error;
    const p = { schedule: L.withRows(T, date, r.rows) };
    for (const m of L.list(T.matches)) if (L.isSet(m) && m.date === date && r.moves[m.time]) p[`matches.${m.id}.time`] = r.moves[m.time];
    save(p);
  }, row && !row.n ? '<button type="button" class="btn danger" id="del">この時刻を消す</button>' : '');
  const del = f.querySelector('#del');
  if (del) del.onclick = () => {
    save({ schedule: L.withRows(T, date, rows.filter(r => r.t !== t)) }, '時刻を消しました');
    $('dlg').close();
  };
}

// コートの数と、日ごとの「予選リーグはここからここまで」「何時から決勝トーナメント」を決める
function scheduleDialog() {
  const T = S.T, dates = L.cupDates(T), old = L.courtsOf(T), names = old.length ? [...old] : ['A', 'B'];
  const plan = Object.fromEntries(dates.map(d => [d, L.blocksOf(L.dayRows(T, d))]));
  // まだ何も決めていないときは、よくある形をあらかじめ入れておく
  if (dates.every(d => !plan[d].length)) dates.forEach((d, i) => {
    const g = { k: 'g', from: '09:00', to: '12:00', step: 30, times: [] }, b = { k: 'b', from: '13:00', to: '15:00', step: 30, times: [] };
    plan[d] = dates.length === 1 ? [g, b] : i < dates.length - 1 ? [{ ...g, to: '15:00' }] : [{ ...b, from: '09:00' }];
  });
  const block = b => `<div class="blk" data-times="${esc(b.times.join())}"><label>内容<select data-b="k">${KINDS.map(([v, n]) => opt(v, n, b.k)).join('')}</select></label>
    <label>試合の間隔（分）<input data-b="step" type="number" inputmode="numeric" min="1" max="240" value="${b.step}"></label>
    <label>最初の開始<input data-b="from" type="time" value="${b.from}"></label><label>最後の開始<input data-b="to" type="time" value="${b.to}"></label>
    <p class="sub" data-sum></p><button type="button" class="link" data-rm>この区切りを消す</button></div>`;
  const f = openDialog('コートと時間の設定', `
    <label>コートの数<select id="f-n">${Array.from({ length: L.MAX_COURTS }, (_, i) => opt(i + 1, `${i + 1}面`, names.length)).join('')}</select></label>
    <div class="courts" id="courts"></div>
    ${dates.map((d, i) => `<fieldset class="play day" data-day="${d}"><legend>${dates.length > 1 ? `${i + 1}日目 ` : ''}${day(d)}</legend><div class="blks">${plan[d].map(block).join('')}</div>
      <div class="bar">${KINDS.map(([v, n]) => `<button type="button" class="btn" data-add="${v}">＋ ${n}の時間</button>`).join('')}</div></fieldset>`).join('')}
    <p class="sub">同じ日に予選リーグと決勝トーナメントの両方を入れられます。昼休みなどで間を空けるときは、区切りを2つに分けてください。時間を変えると、入っている試合も順番に新しい時刻へ移ります。</p>`, '保存', () => {
    const read = x => {
      const v = key => x.querySelector(`[data-b=${key}]`).value;
      return { k: v('k'), from: v('from'), to: v('to'), step: +v('step'), times: x.dataset.times ? x.dataset.times.split(',') : [] };
    };
    const days = Object.fromEntries([...f.querySelectorAll('[data-day]')].map(x => [x.dataset.day, [...x.querySelectorAll('.blk')].map(read)]));
    const r = L.planSchedule(T, [...f.querySelectorAll('#courts input')].map(x => x.value), days);
    if (r.error) return r.error;
    save(r.patch, 'コートと時間を保存しました');
  });
  const drawCourts = () => {
    const n = +f.querySelector('#f-n').value;
    f.querySelectorAll('#courts input').forEach((x, i) => { names[i] = x.value; });
    names.splice(0, names.length, ...courtNames(names, n));
    f.querySelector('#courts').innerHTML = names.map((c, i) => `<label>${i + 1}面目の名前<input value="${esc(c)}" maxlength="10"></label>`).join('');
  };
  const sums = () => {
    for (const x of f.querySelectorAll('.blk')) {
      const v = key => x.querySelector(`[data-b=${key}]`).value, ok = v('from') && v('to') && v('from') <= v('to') && +v('step') >= 1;
      const n = ok ? L.blockTimes({ from: v('from'), to: v('to'), step: +v('step') }).length : 0;
      x.querySelector('[data-sum]').textContent = n ? `${n}回 × ${names.length}面 ＝ ${n * names.length}試合まで` : '';
    }
  };
  f.addEventListener('input', e => { if (e.target.id === 'f-n') drawCourts(); sums(); });
  f.addEventListener('click', e => {
    const add = e.target.closest('[data-add]');
    if (e.target.closest('[data-rm]')) e.target.closest('.blk').remove();
    if (add) {
      const box = add.closest('[data-day]').querySelector('.blks'), prev = box.lastElementChild;
      const v = key => prev?.querySelector(`[data-b=${key}]`).value, step = +v('step') || 30;
      const from = v('to') ? Math.min(1439, L.toMin(v('to')) + step) : 540;
      box.insertAdjacentHTML('beforeend', block({ k: add.dataset.add, step, from: L.toStr(from), to: L.toStr(Math.min(1439, from + step * 4)), times: [] }));
    }
    sums();
  });
  drawCourts(); sums();
}

// ---------- 予選と決勝トーナメントの日程 ----------

const gapField = gap => field('次の試合までの間（分）', 'gap', gap, 'type="number" inputmode="numeric" min="0" max="120"');
const courtField = n => `<label>コート数<select id="f-courts" name="courts">${Array.from({ length: L.MAX_COURTS }, (_, i) => opt(i + 1, `${i + 1}面`, n)).join('')}</select></label>`;
// 計算の結果を出す場所。lines は [見出し, 内容] の並び
const planBox = lines => lines.map(([name, text]) => `<p><span>${name}</span>${esc(text)}</p>`).join('');
// 表の間隔から、試合と試合の間の分数を求める。わからなければ初期値
function gapOf(date, k, play) {
  const b = L.blocksOf(L.dayRows(S.T, date).filter(r => r.k === k)).find(x => x.times.length > 1), gap = b ? b.step - playMinutes(play) : -1;
  return playMinutes(play) && gap >= 0 ? gap : DEFAULT_GAP;
}

// グループを作る：グループの数とチーム数を決めて、チームを置く枠（A1・A2…）を作る。作った後は、枠の数を変えられる
function groupsDialog() {
  const T = S.T, gs = L.groupLetters(T), sum = a => a.reduce((x, y) => x + y, 0), real = L.list(T.teams).filter(t => !isTempName(t.name));
  const count = gs.length || Math.min(MAX_LEAGUES, Math.max(1, Math.round((real.length || 8) / 4))); // はじめは、1グループ4チームを目安にする
  const total = gs.length ? sum(gs.map(g => g.n)) : 0;
  // 最初の位置を入力欄の外にして、スマホで開いたときにキーボードが出ないようにする
  const f = openDialog('グループを作る', `
    <div class="two" tabindex="-1" autofocus style="outline:0"><label>グループ数<select id="f-leagues" name="leagues">${Array.from({ length: MAX_LEAGUES }, (_, i) => opt(i + 1, `${i + 1}グループ`, count)).join('')}</select></label>
      ${field('全体のチーム数', 'total', Math.max(total || real.length || 8, count * 2), 'type="number" inputmode="numeric" min="2"')}</div>
    <p class="sub">グループごとのチーム数</p>
    <div class="courts" id="sizes"></div>
    <div class="play-note" id="plan" aria-live="polite"></div>
    <p class="sub">グループごとに、チームを置く枠を作ります。チームは、この後の「組み合わせを決める」で枠に置きます。</p>`, '保存', d => {
    const r = plan(d);
    if (r.error) return r.error;
    const p = withDel(r.patch), go = () => save(p, real.some(t => !T.groups?.[t.g]) ? 'グループを保存しました。次は「組み合わせを決める」です' : 'グループを保存しました');
    if (!r.games) return go();
    ask(`枠が${r.cut}つ減り、その枠の対戦${r.games}試合も消えます。元には戻せません。`, '減らす').then(ok => ok && go());
  });
  const plan = d => {
    const sizes = Array.from({ length: +d.leagues }, (_, i) => +d[`n${i}`]);
    if (sum(sizes) !== +d.total) return { error: `全体のチーム数は${sum(least())}〜${sizes.length * MAX_TEAMS}で入力してください` };
    return planGroups(S.T, sizes); // 開いているあいだに、ほかの端末で変わっていても、いまのデータから作る
  };
  // グループごとの最低のチーム数（枠に置いてあるチームより少なくしない）
  const least = () => Array.from({ length: +f.leagues.value }, (_, i) => Math.max(2, real.filter(t => t.g === gs[i]?.id).length));
  const names = () => {
    const used = gs.map(g => g.letter), free = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter(c => !used.includes(c)), kind = gs.some(g => g.name.endsWith('リーグ')) ? 'リーグ' : 'グループ';
    return Array.from({ length: +f.leagues.value }, (_, i) => gs[i]?.name || `${free[i - gs.length]}${kind}`);
  };
  // 全体のチーム数をグループに分けて、グループごとの欄に入れる
  const drawSizes = sizes => {
    const mins = least();
    f.querySelector('#sizes').innerHTML = names().map((name, i) => field(esc(name), `n${i}`, sizes[i], `type="number" inputmode="numeric" min="${mins[i]}" max="${MAX_TEAMS}"`)).join('');
  };
  const show = () => {
    const d = Object.fromEntries(new FormData(f)), r = plan(d), n = +d.total, left = real.length - n;
    f.querySelector('#plan').innerHTML = planBox(r.error ? [['確認', r.error]] : [
      ['枠の数', `${n}`],
      ['登録したチーム', `${real.length}チーム${left > 0 ? `（枠が${left}つ足りません）` : left < 0 && real.length ? `（枠が${-left}つ空きます）` : ''}`],
      ...(r.added && L.list(T.matches).some(m => m.k === 'g') ? [['増えた枠の対戦', '保存した後に「日程・結果」の「足りない対戦を追加」で作ります']] : []),
    ]);
  };
  drawSizes(gs.length ? gs.map(g => Math.max(2, g.n)) : L.splitTeams(+f.total.value, least(), MAX_TEAMS));
  f.total.value = sum([...f.querySelectorAll('#sizes input')].map(x => +x.value));
  f.addEventListener('input', e => {
    if (['f-total', 'f-leagues'].includes(e.target.id)) {
      const mins = least();
      // グループを増やして足りなくなったら、最低の数まで増やす
      if (e.target.id === 'f-leagues' && +f.total.value < sum(mins)) f.total.value = sum(mins);
      drawSizes(L.splitTeams(+f.total.value, mins, MAX_TEAMS) || mins);
    } else if (e.target.closest('#sizes')) f.total.value = sum([...f.querySelectorAll('#sizes input')].map(x => +x.value));
    show();
  });
  show();
}

// 予選：コート数・開始時刻・試合時間から、グループの総当たりの対戦と時刻をまとめて決める
function leagueDialog() {
  const T = S.T, dates = L.cupDates(T), gs = L.groupLetters(T), now = timeOf(T, 'g'), again = L.list(T.matches).some(m => m.k === 'g');
  if (!groupsReady(T)) { toast('先に、グループとチーム数を決めてください'); return groupsDialog(); }
  const play = T.leaguePlay || (again ? null : L.DEFAULT_PLAY_FORMAT);
  // 最初の位置を入力欄の外にして、スマホで開いたときにキーボードが出ないようにする
  const f = openDialog(again ? '予選を組み直す' : '予選を作る', `
    <p class="sub" tabindex="-1" autofocus style="outline:0">${gs.map(g => `${esc(g.name)} ${g.n}チーム`).join('、')}<br>チーム数は、「チーム」の「グループを作る」で変えられます。</p>
    <div class="two">${courtField(L.courtsOf(T).length || 2)}${field('開始時刻', 'start', now?.from || '09:00', 'type="time"')}</div>
    ${playFields('lg', play, T.leagueRules, '予選リーグの試合形式')}
    ${gapField(gapOf(now?.date || dates[0], 'g', play))}
    ${dates.length > 1 ? field('1日の終わり（入りきらない試合は次の日へ）', 'until', '17:00', 'type="time"') : ''}
    <div class="play-note" id="plan" aria-live="polite"></div>
    <p class="sub">${again ? '登録済みの対戦と審判はそのままで、時刻とコートを組み直します。' : hasEmptySlot(T) ? 'チームが決まっていない枠は、空白で表示します。チームは、作った後でも「組み合わせを決める」で入れられます。' : ''}昼休みを入れるときは、作った後に表の時刻を押し、後の時刻をまとめてずらしてください。</p>`,
  again ? '組み直す' : '予選を作る', d => {
    const lg = readPlayFields(d, 'lg');
    if (lg.error) return lg.error;
    const r = plan(d, lg);
    if (r.error) return r.error;
    const go = () => {
      save({ ...r.patch, leaguePlay: lg.play, leagueRules: lg.rules || DEL }, `予選は ${r.end} ごろ終わります。${L.list(T.brackets).length ? '' : '次は決勝トーナメントを決めてください'}`);
      location.hash = routeHash(false, S.tid, 'games'); // できた日程を見せる
    };
    if (!again) return go();
    ask('予選の全試合の時刻とコートを、この内容で組み直します。', '組み直す', 'main').then(ok => ok && go());
  });
  const plan = (d, lg) => planLeague(T, { courts: +d.courts, start: d.start, minutes: playMinutes(lg.play), gap: d.gap === '' ? NaN : +d.gap, until: d.until });
  const show = () => {
    const d = Object.fromEntries(new FormData(f)), lg = readPlayFields(d, 'lg'), r = lg.error ? lg : plan(d, lg);
    f.querySelector('#plan').innerHTML = r.error ? planBox([['確認', r.error]]) : planBox([
      ['試合数', `${r.count}試合`],
      ['予選の時間', `${dates.length > 1 ? `${day(r.date)} ` : ''}${d.start}〜${r.endDate !== r.date ? `${day(r.endDate)} ` : ''}${r.end}`],
      ['最後の試合', `${r.last} 開始`],
      ...(r.tight ? [['連戦', `続けて試合をするチームがあります（のべ${r.tight}回）`]] : []),
    ]);
  };
  wirePlayFields(f);
  f.addEventListener('input', show);
  f.addEventListener('change', show);
  show();
}

// 決勝の開始時刻：表にある決勝は全部を同じだけずらす。まだ表になければ、その時刻から順番に入れる
function finalsDialog() {
  const T = S.T, dates = L.cupDates(T), g = timeOf(T, 'g'), now = timeOf(T, 'b');
  const waiting = L.list(T.matches).filter(m => m.k === 'b' && !L.isOut(m) && !L.isSet(m)).sort((a, b) => (a.no ?? 0) - (b.no ?? 0));
  if (!now && !waiting.length) return toast('決勝トーナメントの試合がありません');
  const min = Math.max(0, ...L.list(T.brackets).map(b => playMinutes(b.play))) || playMinutes(L.DEFAULT_PLAY_FORMAT);
  const has = d => L.dayRows(T, d).some(r => r.k === 'b' && r.n), days = now ? dates.filter(has) : dates;
  const f = openDialog('決勝トーナメントの開始時刻', `${g ? `<p class="sub">予選は ${dates.length > 1 ? `${day(g.lastDate)} ` : ''}${g.end} ごろ終わる予定です。</p>` : ''}
    ${days.length > 1 ? `<label>日<select id="f-date" name="date">${days.map(d => opt(d, day(d), days.includes(S.date) ? S.date : g?.lastDate)).join('')}</select></label>` : ''}
    ${field('開始時刻', 'start', '', 'type="time"')}
    ${now ? '<p class="sub">この日の決勝トーナメントの試合を、間隔はそのままで、全部同じだけずらします。</p>' : gapField(DEFAULT_GAP)}`, '保存', d => {
    const date = d.date || days[0];
    if (now) {
      const r = moveFinals(T, date, d.start);
      if (r.error) return r.error;
      return void save(r.patch, `決勝トーナメントを ${d.start} 開始にしました`);
    }
    const r = planFinals(T, waiting, { date, start: d.start, minutes: min, gap: d.gap === '' ? NaN : +d.gap, courts: L.courtsOf(T).length || 2 });
    if (r.error) return r.error;
    save({ schedule: r.schedule, ...Object.fromEntries(waiting.flatMap(m => Object.entries(r.placed[m.id]).map(([k, v]) => [`matches.${m.id}.${k}`, v]))) }, `決勝トーナメントは ${r.end} ごろ終わります`);
  });
  const first = () => { const date = f.date?.value || days[0]; f.start.value = now ? L.dayRows(T, date).find(r => r.k === 'b').t : g?.lastDate === date ? roundUp(g.end) : '09:00'; };
  if (f.date) f.date.onchange = first;
  first();
}

// ---------- チームのリーグ替え、試合の移動 ----------

// チームを to のリーグへ移す変更を作る（'' ならグループなし）
// 戻り値は { patch: 保存用の変更, lines: 説明 [見出し, 内容] の並び, lost: 消える結果の数, done: 終わったときの文 }
function teamMove(id, to) {
  const T = S.T, name = x => briefName(T.teams[x].name), ms = L.list(T.matches);
  const r = moveTeam(T, id, to), before = timeOf(T, 'g')?.end, gone = Object.keys(r.removed).length, old = T.teams[id].g;
  const ranked = ms.some(m => m.k === 'b' && [m.h, m.a].some(x => [old, to].filter(Boolean).some(g => x.startsWith(`G:${g}:`))));
  return { patch: withDel({ ...pinReferees(T, r.removed), ...r.patch }), lost: r.lost, done: `${name(id)} を移しました${r.rest ? `。${r.rest}試合は時刻が未定です` : ''}`, lines: [
    ['移動', `${name(id)} → ${T.groups[to]?.name || 'グループなし'}`],
    ...(gone ? [['なくなる対戦', `${gone}試合${r.lost ? `（うち結果のある試合 ${r.lost}）` : ''}`]] : []),
    ...(r.added ? [['新しい対戦', `${r.added}試合。空いたマスから順に入れます${r.rest ? `（${r.rest}試合は入りきらず未定）` : ''}`]] : []),
    ...(before && r.end ? [['予選の終わり', before === r.end ? `${r.end}（変わりません）` : `${before} → ${r.end}`]] : []),
    ...(ranked ? [['確認', '決勝トーナメントの組み合わせは変わりません。チーム数が変わるリーグの順位の枠を確かめてください']] : [])] };
}

// 組み合わせを決める：チームを、リーグの枠（A1・A2…）に置く。保存するまでは、この画面の中だけで変わる
function boardDialog() {
  const first = JSON.stringify(boardOf(S.T)), { groups, items } = JSON.parse(first), slots = groups.flatMap(g => g.slots), added = {};
  let held = ''; // 押して選んだチームのid
  const slotOf = id => slots.find(s => s.now === id);
  // 新しく登録したチームには、保存したときに付くロゴを先に見せる
  const team = id => ({ ...items[id], logo: added[id] ? findLogo(knownLogos(), items[id].name) : S.T.teams[id]?.logo });
  // 最初の位置を入力欄の外にして、スマホで開いたときにキーボードが出ないようにする
  const f = openDialog('組み合わせを決める', `<div class="add-item" tabindex="-1" autofocus>${field('チーム名を登録', 'new', '', 'maxlength="40" autocomplete="off" placeholder="チーム名" data-name')}<button class="btn" id="add">登録</button></div>
    <p class="sub">${slots.length ? 'チームを押さえたまま動かして、枠に置きます。チームを押してから、枠を押しても置けます。' : '枠はまだありません。「チーム」の「グループを作る」でグループとチーム数を決めると、A1・A2…の枠ができます。'}</p>
    <div class="board"><div class="top">${logoRow('board')}<div class="pool" data-drop=""></div></div><div class="leagues"></div></div>`, '保存', () => {
    if (JSON.stringify(boardOf(S.T)) !== first) return 'ほかの端末でチームが変更されました。この画面を閉じて、もう一度開いてください';
    const r = arrangeTeams(S.T, slots, added), empty = slots.filter(s => !s.now).length;
    // 仮の名前の枠に新しいチームを置いたときは、枠にいたチームの名前が変わるので、ロゴもそのチームに入れる
    const p = withDel(r.patch), pics = logos.put(p, Object.fromEntries(slots.filter(s => added[s.now] && isTempName(S.T.teams[s.was].name)).map(s => [s.now, s.was])));
    const go = () => save(p, `組み合わせを保存しました${empty ? `。空きの枠が${empty}つあります` : ''}`, pics);
    if (!Object.keys(p).length) return;
    if (!r.lost) return go();
    ask(`相手が変わる試合があるため、入力済みの結果${r.lost}試合分が消えます。元には戻せません。`, '結果を消して保存').then(ok => { if (ok) { go(); $('dlg').close(); } });
    return ''; // 確かめているあいだは、この画面を開いたままにする
  });
  const box = f.querySelector('.board'), name = f.querySelector('#f-new'), err = f.querySelector('.err');
  // ロゴの登録欄は、選んでいるチーム（なければ、入力しているチーム名）のもの
  const logos = wireLogos(f, [{ key: 'board', hint: 'チームを押すと、ロゴを登録できます', team: () => held ? { ...team(held), id: held } : newTeam('new', name.value) }], () => draw());
  const draw = () => {
    const item = id => `<button type="button" class="item" data-item="${esc(id)}" aria-pressed="${held === id}">${badge(logos.show({ ...team(id), id }))}<span>${esc(items[id].name)}</span></button>`;
    const rest = Object.keys(items).filter(id => !slotOf(id)), focus = box.contains(document.activeElement);
    box.querySelector('.pool').innerHTML = `<h3>置いていないチーム${rest.length ? `（${rest.length}）` : ''}</h3>${rest.map(item).join('') || `<p class="sub">${slots.some(s => s.now) ? 'ここへ戻すと、枠から外れます。' : 'チーム名を登録すると、ここに並びます。'}</p>`}
      ${added[held] ? '<button type="button" class="link" id="undo">選んだチームの登録をやめる</button>' : ''}`;
    box.querySelector('.leagues').innerHTML = groups.filter(g => g.slots.length).map(g => `<section><h3>${esc(g.name)}</h3>${g.slots.map(s => `<div class="place" data-drop="${slots.indexOf(s)}"><b>${esc(s.name)}</b>${s.now ? item(s.now) : `<button type="button" class="vacant" aria-label="${esc(s.name)} 空き">空き</button>`}</div>`).join('')}</section>`).join('');
    if (focus) box.querySelector(held ? '[aria-pressed=true]' : '[data-item], .vacant')?.focus({ preventScroll: true });
    logos.draw();
  };
  // チームを枠（drop は枠の番号。'' は「置いていないチーム」）へ移す。先にいたチームとは、場所を入れ替える
  const put = (id, drop) => {
    const from = slotOf(id), to = slots[drop === '' ? -1 : drop];
    if (from !== to) {
      if (from) from.now = to?.now || '';
      if (to) to.now = id;
    }
    held = '';
    draw();
  };
  const register = () => {
    const text = name.value.trim(), same = Object.keys(items).find(id => nameKey(items[id].name) === nameKey(text));
    err.textContent = same ? `「${text}」は、もう登録しています` : text ? '' : 'チーム名を入力してください';
    name.focus();
    if (same || !text) return;
    const id = L.uid('t');
    items[id] = added[id] = { name: text, color: L.COLORS[Object.keys(items).length % L.COLORS.length] };
    name.value = '';
    logos.rename('new', id);
    draw();
    needLogos([team(id).logo], () => { if (f.isConnected) draw(); });
  };
  f.querySelector('#add').onclick = e => { e.preventDefault(); register(); }; // 入力欄で Enter を押したときも、ここに来る
  wireDrag(box, {
    onDrop: put,
    onTap(el) {
      const id = el.closest('[data-item]')?.dataset.item, drop = el.closest('[data-drop]')?.dataset.drop;
      if (el.id === 'undo') { delete items[held]; delete added[held]; const s = slotOf(held); if (s) s.now = ''; held = ''; return draw(); }
      if (drop === undefined) return;
      if (!held) { if (id) { held = id; draw(); } else if (drop !== '') toast('先に、置くチームを押してください'); return; }
      if (id === held) { held = ''; return draw(); }
      if (drop !== '' || !id) return put(held, drop);
      // 「置いていないチーム」の別のチームを押した：枠のチームを選んでいたら入れ替え、そうでなければ選び直し
      const s = slotOf(held);
      if (s) return put(id, slots.indexOf(s));
      held = id;
      draw();
    },
  });
  // 保存していない変更があれば、閉じる前に確かめる
  const d = $('dlg'), end = new AbortController();
  const leave = async e => {
    const { groups: g } = JSON.parse(first), changed = Object.keys(added).length || logos.changed() || g.flatMap(x => x.slots).some((s, i) => s.now !== slots[i].now);
    if (changed) {
      e.preventDefault();
      if (!await ask('置いた内容を保存せずに閉じます。', '保存せずに閉じる')) return;
    }
    d.close();
  };
  f.querySelector('[data-close]').onclick = leave;
  d.addEventListener('cancel', leave, { signal: end.signal });
  d.addEventListener('close', () => end.abort(), { signal: end.signal });
  draw();
}

// ---------- ロゴの登録 ----------

// 1チーム分の登録欄。中身は wireLogos で入れる。key は欄の目印、size は 'small' なら低い欄
const logoRow = (key, size = '') => `<div class="logo-row ${size}" data-logo="${esc(key)}"><span class="logo-view"></span><div><b></b><button type="button" class="link" hidden>ロゴを外す</button></div>
  <label class="btn">チームロゴの登録<input type="file" accept="image/*"></label></div>`;
// 入力している新しいチーム。同じ名前（か同じクラブ）のロゴがあれば、保存したときに付くロゴとして見せる。名前が空なら null
const newTeam = (id, text) => text.trim() ? { id, name: text.trim(), logo: findLogo(knownLogos(), text) } : null;
// 登録欄を動かせるようにする。rows は [{ key, team: 欄に出すチーム { id, name, logo } を返す関数（なければ null）, hint: チームがないときの文 }]。hint もなければ、欄を隠す
// after は、ロゴを選んだり外したりした後に呼ぶ
function wireLogos(f, rows, after = () => {}) {
  const picked = {}, err = f.querySelector('.err'); // picked は、選んだ画像 { id, data }。外したら null
  const logo = t => t.id in picked ? picked[t.id]?.id || '' : t.logo || '', row = r => f.querySelector(`[data-logo="${CSS.escape(r.key)}"]`);
  const draw = () => {
    if (!f.isConnected) return;
    for (const r of rows) {
      const box = row(r), t = r.team(), input = box.querySelector('input');
      box.hidden = !t && !r.hint;
      box.classList.toggle('none', !t);
      box.querySelector('.logo-view').innerHTML = t ? badge({ ...t, logo: logo(t) }) : '';
      box.querySelector('b').textContent = (t && briefName(t.name)) || r.hint || '';
      box.querySelector('.link').hidden = !t || !(S.T.teams[t.id] ? logo(t) : t.id in picked);
      input.disabled = !t;
      input.setAttribute('aria-label', t?.name ? `${briefName(t.name)}のロゴの画像` : 'ロゴの画像');
      if (t) needLogos([logo(t)], draw);
    }
  };
  const rowOf = e => rows.find(r => r.key === e.target.closest('[data-logo]')?.dataset.logo);
  f.addEventListener('change', async e => {
    const t = e.target.type === 'file' && rowOf(e)?.team(), file = t && e.target.files[0];
    if (!file) return draw();
    e.target.value = ''; // 同じ画像を続けて選べるようにする
    err.textContent = '';
    try {
      const pic = await readLogo(file);
      images[pic.id] ||= await logoUrl(pic.data);
      // 「FCアビリスタ M」に入れたら、同じ画面にある、ロゴのない「FCアビリスタ H」にも入れる
      const same = rows.map(r => r.team()).filter(x => x && x.id !== t.id && !logo(x) && !ownLogo(x.name) && !(x.id in picked) && clubKey(x.name) === clubKey(t.name));
      for (const x of [t, ...same]) picked[x.id] = pic;
      if (same.length) toast(`${same.map(x => `「${x.name}」`).join('')}にも同じロゴを入れました`);
      draw(); after();
    } catch (x) {
      console.error(x);
      err.textContent = '画像を読み込めませんでした。PNGかJPEGの画像を選んでください';
    }
  });
  f.addEventListener('click', e => {
    const t = e.target.matches('.logo-row .link') && rowOf(e)?.team();
    if (!t) return;
    if (S.T.teams[t.id]) picked[t.id] = null; else delete picked[t.id];
    draw(); after();
  });
  f.addEventListener('input', draw);
  // チーム名の入力欄を選んだら、過去のロゴを読む
  const load = e => { if (e.target.matches?.('[data-name]')) loadLogos().then(draw, e => console.error(e)); };
  f.addEventListener('focusin', load);
  if (document.activeElement) load({ target: document.activeElement });
  draw();
  return {
    draw,
    show: t => ({ ...t, logo: logo(t) }),
    changed: () => Object.keys(picked).length > 0,
    rename(from, to) { if (from in picked) { picked[to] = picked[from]; delete picked[from]; } },
    clear() { for (const id of Object.keys(picked)) delete picked[id]; },
    // 選んだロゴを、保存する変更 p に足す。戻り値は一緒に登録する画像 { id: data }
    // ids は、入力していた新しいチームなどの、登録するid { 画面でのid: 登録するid }。only があれば、その欄の新しいチームだけを見る
    put(p, ids = {}, only) {
      const out = {}, use = only && new Set(rows.filter(r => only.includes(r.key)).map(r => r.team()?.id));
      for (const [key, pic] of Object.entries(picked)) {
        const id = ids[key] || key, fresh = p[`teams.${id}`];
        if ((use && !use.has(key)) || !(fresh?.name || S.T.teams[id])) continue;
        if (fresh?.name) { if (pic) fresh.logo = pic.id; } else if ((pic?.id || '') !== (S.T.teams[id].logo || '')) p[`teams.${id}.logo`] = pic ? pic.id : DEL; else continue;
        if (pic) out[pic.id] = pic.data;
      }
      return out;
    },
  };
}

// ---------- 編集できる人（管理者だけ） ----------

let stopAccess = () => {};
function watchAccess() {
  stopAccess(); stopAccess = () => {};
  S.access = null;
  if (S.auth.owner) stopAccess = store.onAccess(x => { S.access = x; drawPeople(); if (!S.tid) render(); }, e => console.error(e));
}

// 申請と許可は画面を開いているあいだにも変わるので、一覧の部分だけを描き直す
function drawPeople() {
  const box = $('people');
  if (!box) return;
  if (!S.access) { box.innerHTML = '<p class="sub">読み込んでいます…</p>'; return; }
  // 表示名は本人が自由に変えられるので、アドレスのほうを大きく出す
  const row = (email, name, buttons) => `<div class="row"><span>${esc(email)}${name ? `<br><span class="sub">${esc(name)}</span>` : ''}</span><span class="head-actions">${buttons}</span></div>`;
  const button = (act, id, text, cls = '') => `<button type="button" class="btn ${cls}" data-act="${act}" data-id="${esc(id)}">${text}</button>`;
  const { members, requests } = S.access;
  box.innerHTML = `${requests.length ? `<h3>許可の申請</h3><p class="sub">知っている人のアドレスか確かめてから許可してください。</p>
    ${requests.map(r => row(r.email, r.name, button('allow', r.uid, '許可', 'main') + button('deny', r.uid, '断る'))).join('')}` : ''}
    <h3>編集できる人</h3>${row(S.auth.user.email, '管理者（あなた）', '')}
    ${members.map(m => row(m.email, m.name, button('revoke', m.email, '外す', 'danger'))).join('')}`;
}

function peopleDialog() {
  // 最初の位置を一覧にして、スマホで開いたときにキーボードが出ないようにする
  openDialog('編集できる人', `<div class="score" id="people" tabindex="-1" autofocus></div>
    ${field('Googleアカウントのメールアドレスで許可', 'email', '', 'type="email" inputmode="email" autocomplete="off" maxlength="254" placeholder="例 name@gmail.com"')}
    <p class="sub">許可した人は、すべてのカップ戦を登録・編集・削除できます。許可を決められるのは管理者だけです。</p>`, '許可する', d => {
    const email = memberKey(d.email);
    if (!email) return 'メールアドレスを入力してください';
    if (!S.access) return '読み込みが終わるまでお待ちください';
    if (email === memberKey(S.auth.user.email)) return '管理者は、許可しなくても編集できます';
    if (S.access.members.some(m => m.email === email)) return 'このアドレスは、もう許可しています';
    allowEdit(S.access.requests.find(r => memberKey(r.email) === email) || { email });
  });
  drawPeople();
}

async function allowEdit(who) {
  if (!await ask(`${who.email} に、すべてのカップ戦の登録・編集・削除を許可します。`, '許可する', 'main')) return;
  commit(store.allow(who), `${who.email} を許可しました`);
}

let logoPromise = null;
let posterSize = 'a4';
let posterBlobUrl = '';

function ensurePrintStyle(sizeId) {
  let el = document.getElementById('poster-print-style');
  if (!el) {
    el = document.createElement('style');
    el.id = 'poster-print-style';
    document.head.appendChild(el);
  }
  el.textContent = printPageCss(sizeId);
}

function posterDialog(cup, tid) {
  const d = $('dlg');
  d.className = 'poster-dlg';
  const appleTouch = isAppleTouchDevice();
  const sizes = Object.values(POSTER_SIZES);
  d.innerHTML = `<div class="poster-body">
    <div class="poster-head"><h2>QRポスター</h2><button type="button" class="btn" data-close>閉じる</button></div>
    <div class="poster-sizes" role="group" aria-label="印刷サイズ">${sizes.map(s => `<button type="button" data-psize="${s.id}" aria-pressed="${s.id === posterSize}"><span>${esc(s.label)}</span><small>${esc(s.spec)}</small></button>`).join('')}</div>
    <div class="poster-preview-wrap"><p class="sub">ポスターを作成しています…</p></div>
    <div class="poster-actions">
      <button type="button" class="btn main" id="poster-save" disabled>画像を保存（PNG）</button>
      <button type="button" class="btn" id="poster-share" hidden>共有・写真に保存</button>
      <button type="button" class="btn" id="poster-print" disabled>印刷 / PDF保存</button>
    </div>
    <p class="poster-note">A4縦・A3縦の印刷に最適化した高解像度PNGを作成します。スマホではプレビュー画像を長押しして保存することもできます。</p>
    <p class="poster-note">QRコードを読み取ると、編集できない閲覧モードでこのカップ戦が開きます。</p>
    <p class="poster-note" id="poster-print-note">${appleTouch
      ? '「印刷 / PDF保存」を押すと、余白なしのPDFを付けた共有メニューが開きます。そこで「プリント」を選んでください。'
      : '印刷するときは、用紙サイズをA4またはA3の縦にし、余白を「なし」にしてください。'}プリンターに「フチなし」があれば選ぶと、紙の端まで印刷できます。プリンターによっては、ふちなし印刷に対応していないと周囲に余白が残ります。</p>
  </div>`;

  let currentBlob = null;
  let currentUrl = '';
  let renderToken = 0;
  // iPhone / iPad 用: プレビュー作成時に用意した、用紙ぴったりのPDF（今のサイズのものだけ）
  let pdfFile = null;
  let pdfSize = '';
  let pdfFailed = false;
  const wrap = d.querySelector('.poster-preview-wrap');
  const saveBtn = d.querySelector('#poster-save');
  const shareBtn = d.querySelector('#poster-share');
  const printBtn = d.querySelector('#poster-print');

  const revoke = () => {
    if (posterBlobUrl) { URL.revokeObjectURL(posterBlobUrl); posterBlobUrl = ''; }
    currentUrl = '';
  };

  async function build(sizeId) {
    const token = ++renderToken;
    posterSize = getPosterSize(sizeId).id;
    for (const b of d.querySelectorAll('[data-psize]')) b.setAttribute('aria-pressed', String(b.dataset.psize === posterSize));
    saveBtn.disabled = true;
    printBtn.disabled = true;
    shareBtn.hidden = true;
    pdfFile = null;
    pdfSize = '';
    pdfFailed = false;
    wrap.innerHTML = '<p class="sub">ポスターを作成しています…</p>';

    try {
      if (!logoPromise) logoPromise = loadImage('logo.png').catch(() => null);
      const logoImg = await logoPromise;
      const canvas = await renderPosterCanvas(cup, tid, posterSize, logoImg);
      if (token !== renderToken) { canvas.width = 0; canvas.height = 0; return; }
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (token !== renderToken || !blob) {
        if (token !== renderToken) { canvas.width = 0; canvas.height = 0; }
        else { canvas.width = 0; canvas.height = 0; wrap.innerHTML = '<p class="sub">ポスターの作成に失敗しました。もう一度お試しください。</p>'; }
        return;
      }
      // iPhone / iPad: タップの後ではなく、ここで描画済みのcanvasから直接PDFを作る（2枚目のcanvasは作らない）
      let preparedPdf = null;
      let prepareFailed = false;
      if (appleTouch) {
        try {
          const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
          if (!jpeg) throw new Error('PDF用の画像を作成できませんでした');
          const bytes = buildPosterPdf(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height, posterSize);
          preparedPdf = new File([bytes], posterPdfFilename(cup, posterSize), { type: 'application/pdf' });
        } catch (e) {
          console.error(e);
          prepareFailed = true;
        }
      }
      // canvasのメモリを解放する
      canvas.width = 0;
      canvas.height = 0;
      if (token !== renderToken) return;
      revoke();
      currentBlob = blob;
      currentUrl = URL.createObjectURL(blob);
      posterBlobUrl = currentUrl;

      const previewImg = document.createElement('img');
      previewImg.src = currentUrl;
      previewImg.alt = `${cup.name || 'カップ戦'} QRポスター（${getPosterSize(posterSize).label}）`;
      wrap.innerHTML = '';
      wrap.appendChild(previewImg);

      // Update print sheet & @page size
      ensurePrintStyle(posterSize);
      const sheet = $('print-sheet');
      sheet.innerHTML = '';
      const printImg = document.createElement('img');
      printImg.src = currentUrl;
      printImg.alt = previewImg.alt;
      sheet.appendChild(printImg);
      document.documentElement.classList.add('poster-print'); // この間だけ、印刷するとポスターになる

      saveBtn.disabled = false;
      if (appleTouch && preparedPdf) { pdfFile = preparedPdf; pdfSize = posterSize; }
      pdfFailed = appleTouch && prepareFailed;
      // iPhone / iPad ではPDFができてから印刷ボタンを押せるようにする（作れなかったときは通常の印刷に切り替える）
      printBtn.disabled = false;

      if (navigator.canShare && typeof File !== 'undefined') {
        try {
          const testFile = new File([blob], posterFilename(cup, posterSize), { type: 'image/png' });
          shareBtn.hidden = !navigator.canShare({ files: [testFile] });
        } catch { shareBtn.hidden = true; }
      }
    } catch (e) {
      console.error(e);
      if (token === renderToken) wrap.innerHTML = '<p class="sub">ポスターの作成に失敗しました。もう一度お試しください。</p>';
    }
  }

  // d はほかの入力画面でも使い回すので、作り直される中身のほうで受け取る
  d.firstElementChild.addEventListener('click', e => {
    const sb = e.target.closest('[data-psize]');
    if (sb) build(sb.dataset.psize);
  });
  d.querySelector('[data-close]').onclick = () => d.close();

  saveBtn.onclick = () => {
    if (!currentUrl) return;
    const a = document.createElement('a');
    a.href = currentUrl;
    a.download = posterFilename(cup, posterSize);
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast(`${getPosterSize(posterSize).label}のポスター画像を保存しました`);
  };

  shareBtn.onclick = async () => {
    if (!currentBlob) return;
    try {
      const file = new File([currentBlob], posterFilename(cup, posterSize), { type: 'image/png' });
      await navigator.share({ files: [file], title: `${cup.name || 'カップ戦'} QRポスター` });
    } catch (e) {
      if (e?.name !== 'AbortError') toast('共有できませんでした。「画像を保存（PNG）」をお試しください');
    }
  };

  function downloadPdf(file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast('余白なしのPDFを作成しました。開いたPDFから印刷してください');
  }

  async function printHtml() {
    ensurePrintStyle(posterSize);
    const img = $('print-sheet').querySelector('img');
    if (img?.decode) { try { await img.decode(); } catch { /* ignore */ } }
    window.print();
  }

  // iPhone / iPad は @page の余白指定を反映しないため、用意済みのPDFを共有メニューで渡す。
  // navigator.share はタップの直後に同期的に呼ぶ（先に await すると共有が拒否されることがある）。
  printBtn.onclick = () => {
    if (!currentUrl) return;
    if (appleTouch && pdfFile && pdfSize === posterSize) {
      const file = pdfFile;
      let canShare = false;
      try { canShare = !!navigator.share && !!navigator.canShare?.({ files: [file] }); } catch { canShare = false; }
      if (!canShare) { downloadPdf(file); return; }
      let sharing;
      try {
        sharing = navigator.share({ files: [file], title: `${cup.name || 'カップ戦'} QRポスター（${getPosterSize(posterSize).label}）` });
      } catch (e) {
        if (e?.name !== 'AbortError') downloadPdf(file);
        return;
      }
      Promise.resolve(sharing).catch(e => { if (e?.name !== 'AbortError') downloadPdf(file); });
      return;
    }
    // iPhone / iPad でPDFを用意できなかったときも、通常の印刷で印刷できるようにする
    if (appleTouch && pdfFailed) toast('余白なしPDFを作れなかったため、通常の印刷画面を開きます');
    printHtml();
  };

  d.onclose = () => {
    d.className = '';
    d.onclose = null;
    // 閉じたあとに古い描画結果やPDFを残さない
    renderToken++;
    pdfFile = null;
    pdfSize = '';
    currentBlob = null;
    revoke();
    $('print-sheet').innerHTML = '';
    document.documentElement.classList.remove('poster-print');
    $('poster-print-style')?.remove();
  };
  d.showModal();
  build(posterSize);
}

const actions = {
  date(id) { S.date = id; render(); },
  'team-games'(id) { S.team = id; S.stage = ''; S.date = null; location.hash = routeHash(viewMode, S.tid, 'games'); },
  match(id) {
    if (!S.moving) return matchDialog(id);
    if (id !== S.moving) return moveTo({ id });
    S.moving = null; // 動かす試合をもう一度押したら、やめる
    render();
  },
  slot: (_, b) => S.moving ? moveTo({ date: S.date, time: b.dataset.time, court: b.dataset.court }) : slotDialog(S.date, b.dataset.time, b.dataset.court),
  'move-cancel'() { S.moving = null; render(); },
  board: () => boardDialog(),
  time: id => timeDialog(S.date, id),
  'add-time': () => timeDialog(S.date),
  schedule: () => scheduleDialog(),
  league: () => leagueDialog(),
  finals: () => finalsDialog(),
  async fill() {
    const waiting = L.list(S.T.matches).filter(m => !L.isSet(m) && !L.isOut(m)).sort((a, b) => (a.no ?? 0) - (b.no ?? 0));
    const { placed, rest } = L.planSlots(S.T, waiting), n = Object.keys(placed).length;
    if (!n) return toast('入れられる空きがありません。「コートと時間の設定」で時間を増やしてください');
    if (!await ask(`時刻・コートが未定の試合のうち${n}試合を、予選リーグ・決勝トーナメントの時間に合わせて、空いているマスへ順番に入れます。${rest.length ? `${rest.length}試合は入りきらないため、未定のまま残ります。` : ''}`, '入れる', 'main')) return;
    save(Object.fromEntries(Object.entries(placed).flatMap(([id, at]) => Object.entries(at).map(([k, v]) => [`matches.${id}.${k}`, v]))), `${n}試合を入れました`);
  },
  async login() {
    try { await store.login(); }
    catch (e) {
      if (/popup-closed|cancelled-popup/.test(e.code)) return;
      console.error(e);
      toast(e.code === 'auth/unauthorized-domain' ? 'Firebaseの「承認済みドメイン」に、このサイトを追加してください' : 'ログインできませんでした。LINEなどのアプリ内ではなく、SafariやChromeで開いてください');
    }
  },
  logout: () => store.logout(),

  // ログインしたが許可されていない人が、管理者に許可を求める
  async 'request-edit'() {
    const { user, admin, requested } = S.auth;
    if (viewMode || !user || admin || requested) return;
    if (!await ask(`${user.email} で編集の許可を申請します。管理者に、このアドレスとGoogleアカウントの表示名が伝わります。`, '申請する', 'main')) return;
    commit(store.request().then(() => { S.auth.requested = true; render(); }), '編集の許可を申請しました');
  },
  people() { if (S.auth.owner) peopleDialog(); },
  allow(uid) {
    const r = S.access?.requests.find(x => x.uid === uid);
    if (r) allowEdit(r);
  },
  deny(uid) { if (S.auth.owner) commit(store.deny(uid), '申請を断りました'); },
  async revoke(email) {
    if (!S.auth.owner || !await ask(`${email} の許可を外します。この人は、登録・編集・削除ができなくなります。`, '許可を外す')) return;
    commit(store.revoke(email), '許可を外しました');
  },

  async share() {
    // 共有するのは、公開向けの閲覧モードのURL
    const url = `${PUBLIC_BASE_URL}${routeHash(true, S.tid, S.tab)}`;
    try { await navigator.clipboard.writeText(url); toast('URLをコピーしました'); } catch { toast(url); }
  },
  'switch-mode'(id) {
    // 今のモードのほうを押しても、何もしない
    if (!L.canSwitchMode(S.auth.admin) || (id === 'view') === viewMode) return;
    location.hash = L.switchModeHash(location.hash);
  },
  poster() {
    // ポスター作成は、ほかの編集操作と同じ条件（編集モードで、Googleログイン済みの編集者）だけ
    if (!canEdit()) return;
    if (S.T && S.tid) posterDialog(S.T, S.tid);
  },

  'cup-info'(id) {
    const isNew = id === 'new', T = isNew ? { start: today(), end: today(), win: 3, draw: 1, loss: 0 } : S.T;
    const f = openDialog(isNew ? 'カップ戦を追加' : 'カップ戦の設定', `
      ${field('カップ戦名', 'name', T.name, 'maxlength="60" required')}
      <div class="two">${field('開始日', 'start', T.start, 'type="date"')}${field('終了日', 'end', T.end, 'type="date"')}</div>
      ${field('会場', 'venue', T.venue, 'maxlength="60"')}${field('カテゴリ', 'category', T.category, 'maxlength="20" placeholder="U-11 など"')}
      <div class="three">${[['win', '勝ち'], ['draw', '分け'], ['loss', '負け']].map(([k, n]) => field(`勝点（${n}）`, k, T[k], 'type="number" inputmode="numeric" min="0" max="9"')).join('')}</div>` +
      `${playFields('lg', isNew ? L.DEFAULT_PLAY_FORMAT : T.leaguePlay, T.leagueRules, '予選リーグの試合形式')}`,
    isNew ? '追加' : '保存', d => {
      const v = { name: d.name.trim(), start: d.start, end: d.end || d.start, venue: d.venue.trim(), category: d.category.trim() };
      if (!v.name) return 'カップ戦名を入力してください';
      if (v.end < v.start) return '終了日は開始日以降にしてください';
      for (const k of ['win', 'draw', 'loss']) { if (!/^\d$/.test(d[k])) return '勝点は0〜9で入力してください'; v[k] = +d[k]; }
      const lg = readPlayFields(d, 'lg');
      if (lg.error) return lg.error;
      if (!isNew) {
        const p = { ...v, leaguePlay: lg.play ?? DEL, leagueRules: lg.rules || DEL };
        return void commit(store.update(S.tid, p, v), '保存しました');
      }
      const cid = L.uid('c');
      commit(store.create(cid, { ...v, ...(lg.play ? { leaguePlay: lg.play } : {}), ...(lg.rules ? { leagueRules: lg.rules } : {}), teams: {}, groups: {}, brackets: {}, matches: {} }), 'カップ戦を追加しました');
      location.hash = `${cid}/teams`; // 次は、チームを追加する
    }, isNew ? '' : '<button type="button" class="btn danger" id="del">カップ戦を削除</button>');
    wirePlayFields(f);
    if (!isNew) f.querySelector('#del').onclick = async () => {
      if (!await ask(`「${S.T.name}」のチーム・試合・結果をすべて削除します。元には戻せません。チームのロゴは、次に同じ名前を登録したときのために残ります。`, 'カップ戦を削除する')) return;
      const tid = S.tid;
      $('dlg').close();
      location.hash = '';
      commit(store.remove(tid), 'カップ戦を削除しました');
    };
  },

  // カップ戦一覧からの削除。カップ戦の設定にある削除と同じ確認文を使う
  async 'cup-del'(id) {
    if (!canEdit() || !S.index?.[id]) return;
    if (!await ask(`「${S.index[id].name}」のチーム・試合・結果をすべて削除します。元には戻せません。チームのロゴは、次に同じ名前を登録したときのために残ります。`, 'カップ戦を削除する')) return;
    commit(store.remove(id), 'カップ戦を削除しました');
  },

  // カップ戦を隠す・表示に戻す。印を付けるだけで、チームや試合のデータは変えない
  'cup-hide': id => setHidden(id, true),
  'cup-show': id => setHidden(id, false),

  // 公開中の見本カップ戦を、テスト用のカップ戦2件に入れ替える（編集モードでログインした編集者だけ）
  async 'swap-testdata'() {
    if (!canEdit() || store?.mode !== 'firebase' || !S.index) return;
    const plan = planSampleReplacement(S.index);
    if (!plan.show) return;
    if (!await ask('公開中の見本のカップ戦を削除し、テスト用のカップ戦2件（第10回 re-Fre Cup U12 ≪2026≫、リフレカップ（4リーグ））を登録します。ほかのカップ戦はそのまま残ります。', '入れ替える')) return;
    commit((async () => {
      for (const { id, key } of plan.create) await store.create(id, TEST_TOURNAMENTS[key]);
      for (const id of plan.remove) await store.remove(id);
    })(), '見本をテストデータに入れ替えました');
  },

  // id があれば、そのグループの名前の変更・削除。なければ、グループを作る
  group(id) {
    if (!id) return groupsDialog();
    const g = S.T.groups[id];
    const f = openDialog('グループの変更', field('グループ名', 'name', g.name, 'maxlength="20" required'), '保存', d => {
      const name = d.name.trim();
      if (!name) return 'グループ名を入力してください';
      save({ ...pinReferees(S.T), [`groups.${id}.name`]: name });
    }, '<button type="button" class="btn danger" id="del">削除</button>');
    f.querySelector('#del').onclick = async () => {
      const plan = L.planGroupDeletion(S.T, id), r = planTeamDeletion(S.T, plan.teams), dropped = new Set(plan.matches);
      // 決勝の枠や審判は、チームの削除と同じように片付ける（一緒に消す試合の分は除く）
      const rest = Object.fromEntries(Object.entries(r.patch).filter(([k]) => { const [kind, m, key] = k.split('.'); return kind !== 'matches' || !key || !dropped.has(m); }));
      if (!await ask(`「${g.name}」を削除します。このグループの${plan.teams.length}チームと試合${plan.matches.length}件もすべて削除され、元には戻せません。`, '削除する')) return;
      save(withDel({ ...plan.patch, ...rest }), 'グループを削除しました');
      $('dlg').close();
    };
  },

  // 1チームずつ追加する。追加した後も画面を開いたままにして、続けて入力できるようにする
  // チーム名とロゴを、1チームずつ一緒に登録する。グループには入れず、「組み合わせを決める」で枠に置く
  'add-team'() {
    const done = [];
    const f = openDialog('チームを追加', `${field('チーム名', 'name', '', 'maxlength="40" autocomplete="off" placeholder="チーム名" data-name')}
      ${logoRow('new')}
      <p class="sub">ロゴは、なくても追加できます。後から付けるときや変えるときは、一覧のチームを押してください。</p>
      <p class="sub" id="added" role="status"></p>`, '追加', d => {
      const text = d.name.trim(), teams = L.list(S.T.teams), id = L.uid('t');
      if (!text) return 'チーム名を入力してください';
      if ([...teams.map(t => t.name), ...done].some(x => nameKey(x) === nameKey(text))) return `「${text}」は、もう登録しています`;
      const p = { [`teams.${id}`]: { name: text, g: '', color: L.COLORS[teams.length % L.COLORS.length], order: Date.now() } };
      const pics = logos.put(p, { new: id }), saved = save(p, `「${text}」を追加しました`, pics);
      const show = () => { f.querySelector('#added').textContent = done.length ? `追加したチーム（${done.length}）：${done.join('、')}` : ''; };
      done.push(text);
      show();
      saved.then(ok => { if (!ok) { done.splice(done.indexOf(text), 1); show(); f.querySelector('.err').textContent = `「${text}」を追加できませんでした`; } });
      name.value = '';
      logos.clear(); logos.draw();
      name.focus();
      return ''; // 開いたままにする
    });
    // ロゴは、チーム名を入れる前でも選べる
    const name = f.querySelector('#f-name'), logos = wireLogos(f, [{ key: 'new', hint: 'チームのロゴ', team: () => newTeam('new', name.value) || { id: 'new', name: '' } }]);
  },

  team(id) {
    const t = S.T.teams[id], mine = L.list(S.T.matches).filter(m => m.k === 'g' && [m.h, m.a].includes(`T:${id}`));
    const f = openDialog('チームの変更', `${field('チーム名', 'name', shownName(t.name), 'maxlength="40" required autocomplete="off" data-name')}
      <div class="two"><label>グループ<select id="f-g" name="g">${L.list(S.T.groups).map(g => opt(g.id, g.name, t.g)).join('')}${opt('', 'グループなし', t.g)}</select></label>${field('チームの色', 'color', color(t.color), 'type="color"')}</div>
      ${logoRow(id)}
      ${mine.length ? '<p class="sub">グループを変えると、対戦も移した先のグループに合わせて作り直します。ほかのチームと場所を入れ替えるときは「組み合わせを決める」を使ってください。</p>' : ''}`, '保存', d => {
      const name = d.name.trim() || (isTempName(t.name) ? t.name : ''); // 決まっていない枠は、空白のまま色などを変えられる
      if (!name) return 'チーム名を入力してください';
      const p = { [`teams.${id}.name`]: name, [`teams.${id}.color`]: d.color }, pics = logos.put(p);
      if (d.g === (t.g || '')) return void save(p, undefined, pics);
      const c = teamMove(id, d.g), go = () => save({ ...p, ...c.patch }, c.done, pics);
      if (!mine.length) return go();
      ask(c.lines.map(([k, text]) => `${k}：${text}`).join('。'), c.lost ? '結果を消して移す' : '移す', c.lost ? undefined : 'main').then(ok => ok && go());
    }, '<button type="button" class="btn danger" id="del">削除</button>');
    const logos = wireLogos(f, [{ key: id, team: () => ({ ...t, id }) }]);
    f.querySelector('#del').onclick = async () => {
      const ids = sameTeams(S.T, id), r = planTeamDeletion(S.T, ids);
      const more = [ids.length > 1 && `同じ名前で登録されている${ids.length}件をまとめて消します。`, r.matches.length && `リーグ戦${r.matches.length}試合も、結果と一緒に消えます。`, r.walkovers && `決勝トーナメントの終わった${r.walkovers}試合は、相手の不戦勝になります。`];
      if (!await ask(`「${briefName(t.name)}」を、日程・順位表・トーナメント・最終順位のすべてから削除します。${more.filter(Boolean).join('')}元には戻せません。`, '削除する')) return;
      save(withDel(r.patch), 'チームを削除しました');
      $('dlg').close();
    };
  },

  robin() {
    const gs = L.list(S.T.groups).map(g => ({ ...g, pairs: L.missingPairs(S.T, g.id) })).filter(g => g.pairs.length);
    if (!gs.length) return toast('作成できる組み合わせがありません。チームとグループを確認してください');
    openDialog('足りない対戦を追加', `<p class="sub">まだない対戦だけを追加し、予選の空いているマスへ順番に入れます。足りなければ、予選の最後に時刻を足します。登録済みの試合は変わりません。</p>
      <div>${gs.map(g => `<label class="check"><input type="checkbox" name="g-${esc(g.id)}" checked>${esc(g.name)}（${g.pairs.length}試合）</label>`).join('')}</div>
      ${playFields('lg', S.T.leaguePlay, S.T.leagueRules, '予選リーグの試合形式')}`, '作成', d => {
      const chosen = gs.filter(g => d[`g-${g.id}`]);
      if (!chosen.length) return 'グループを選んでください';
      const lg = readPlayFields(d, 'lg');
      if (lg.error) return lg.error;
      // グループを交互に並べ、片方のグループだけが後ろに固まらないようにする
      const items = [], max = Math.max(...chosen.map(g => g.pairs.length));
      for (let i = 0; i < max; i++) for (const g of chosen) if (g.pairs[i]) items.push({ id: L.uid('m'), k: 'g', g: g.id, h: `T:${g.pairs[i][0]}`, a: `T:${g.pairs[i][1]}` });
      const { placed, rest, schedule } = addLeague(S.T, items);
      save({ ...Object.fromEntries(items.map(({ id, ...m }) => [`matches.${id}`, { ...m, date: '', time: '', court: '', ...placed[id] }])), schedule, leaguePlay: lg.play ?? DEL, leagueRules: lg.rules || DEL }, `${items.length}試合を作りました${restNote(rest.length)}`);
    });
    wirePlayFields($('dlg').firstElementChild);
  },

  bracket() {
    const T = S.T, bs = L.list(T.brackets), n = L.list(T.groups).length;
    const used = L.list(T.matches).flatMap(m => m.k === 'b' ? [m.h, m.a] : []).filter(r => r?.startsWith('G:')).map(r => +r.split(':')[2]);
    const from = used.length ? Math.max(...used) + 1 : 1;
    // 開始時刻の初期値は、予選が終わる時刻（5分単位に切り上げ）。もう決勝の行がある日なら、その最初の時刻
    const dates = L.cupDates(T), g = timeOf(T, 'g'), date = g?.lastDate || dates[0], row = date && L.dayRows(T, date).find(r => r.k === 'b');
    const at = row?.t || (g ? roundUp(g.end) : '09:00');
    if (!dates.length) return toast('先に「カップ戦の設定」で開催日を決めてください');
    // 形式ごとの、名前と最終順位の始まりの初期値
    const presets = {
      normal: [bs.length ? `トーナメント${bs.length + 1}` : 'トーナメント', Math.min(200, 1 + bs.reduce((s, b) => s + b.size, 0))],
      same: ['順位決定戦', 1], 'cw-upper': ['上位トーナメント', 1], 'cw-lower': ['下位トーナメント', 9], quad: ['順位別トーナメント', 1],
    };
    const f = openDialog('トーナメントを作る', `<label>形式<select id="f-fmt" name="fmt">${opt('normal', '通常のトーナメント（勝者だけが進む）')}${L.PLACE_PRESETS.map(([v, t]) => opt(v, `順位別：${t}`)).join('')}</select></label>
      <div class="two">${field('名前', 'name', presets.normal[0], 'maxlength="30" required')}${field('最終順位の始まり', 'start', presets.normal[1], 'type="number" inputmode="numeric" min="1" max="200"')}</div>
      <div id="classic" class="part"><label>チーム数<select id="f-size" name="size">${[4, 8, 16].map(s => opt(s, `${s}チーム`, 4)).join('')}</select></label>
      <label class="check"><input type="checkbox" name="third" checked>3位決定戦を行う</label>
      ${n ? `<label>枠の自動配置<select id="f-from" name="from">${Array.from({ length: 8 }, (_, i) => opt(i + 1, `各グループ${i + 1}位から順に入れる`, from)).join('')}${opt(0, '自動で入れない', from)}</select></label>` : ''}
      <div id="slots" class="score"></div></div>
      <p id="place" class="sub" hidden></p>
      ${dates.length > 1 ? `<label>行う日<select id="f-date" name="date">${dates.map(d => opt(d, day(d), date)).join('')}</select></label>` : ''}
      <div class="two">${field('開始時刻（空欄なら後で決める）', 'at', at, 'type="time"')}${gapField(DEFAULT_GAP)}</div>
      ${L.courtsOf(T).length ? '' : courtField(2)}
      <div class="play-note" id="plan" aria-live="polite"></div>
      ${refereeAllField('審判', ['', 'あとで決める'])}
      ${playFields('bp', L.DEFAULT_PLAY_FORMAT, '', 'このトーナメントの試合形式')}`, '作る', d => {
      const bp = readPlayFields(d, 'bp');
      if (bp.error) return bp.error;
      if (!d.name.trim()) return '名前を入力してください';
      if (!(+d.start >= 1 && +d.start <= 200)) return '最終順位の始まりは1〜200で入力してください';
      const id = L.uid('b'), built = build(d, id);
      if (built.error) return built.error;
      const { size, items } = built, r = d.at ? timing(d, items, bp) : null;
      if (r?.error) return r.error;
      save({
        [`brackets.${id}`]: { name: d.name.trim(), size, start: +d.start, order: Date.now(), ...(d.fmt !== 'normal' ? { fmt: 'place', preset: d.fmt } : {}), ...(bp.play ? { play: bp.play } : {}), ...(bp.rules ? { rules: bp.rules } : {}) },
        ...Object.fromEntries(items.map(({ id: mid, ...m }) => [`matches.${mid}`, { ...m, date: '', time: '', court: '', ...r?.placed[mid] }])),
        ...(r ? { schedule: r.schedule } : {}),
      }, r ? `決勝トーナメントは ${r.end} ごろ終わります` : 'トーナメントを作りました。時刻は「日程・結果」の「決勝の開始時刻」で決められます');
    });
    // 入力した形式から、トーナメントの試合を作る。戻り値は { size, items } または { error }
    const build = (d, id) => {
      let size = +d.size, matches;
      if (d.fmt !== 'normal') {
        const built = L.buildPlacement(T, id, d.fmt, +d.start);
        if (built.error) return built;
        ({ size, matches } = built);
      } else {
        const slots = Array.from({ length: size }, (_, i) => d[`s${i}`]), real = slots.filter(s => s && s !== 'BYE');
        if (new Set(real).size !== real.length) return { error: '同じチーム（枠）が2回選ばれています' };
        for (let i = 0; i < size; i += 2) if (slots[i] === 'BYE' && slots[i + 1] === 'BYE') return { error: '不戦勝同士の組み合わせがあります' };
        matches = L.buildBracket(id, size, !!d.third, slots);
      }
      return { size, items: Object.entries(matches).map(([mid, m]) => ({ id: mid, ...m, ...(d.refs ? { ref: d.refs } : {}) })).sort((x, y) => x.no - y.no) };
    };
    const timing = (d, items, bp) => planFinals(T, items, { date: d.date || dates[0], start: d.at, minutes: playMinutes(bp.play), gap: d.gap === '' ? NaN : +d.gap, courts: +d.courts || 0 });
    const show = () => {
      const d = Object.fromEntries(new FormData(f)), bp = readPlayFields(d, 'bp'), built = bp.error ? bp : build(d, 'x');
      const r = built.error || !d.at ? built : timing(d, built.items, bp), early = g && d.at && (d.date || dates[0]) === g.lastDate && d.at < g.end;
      f.querySelector('#plan').innerHTML = planBox([
        ...(g ? [['予選の終わり', `${dates.length > 1 ? `${day(g.lastDate)} ` : ''}${g.end}ごろ`]] : []),
        ...(r.error ? [['確認', r.error]] : [
          ['試合数', `${built.items.filter(m => !L.isOut(m)).length}試合`],
          ['決勝の時間', d.at ? `${d.at}〜${r.end}` : '後で決める'],
          ...(early ? [['確認', '予選が終わる予定の時刻より早い開始です']] : [])])]);
    };
    f.addEventListener('input', show);
    f.addEventListener('change', show);
    const fill = () => {
      const size = +f.size.value, r = +(f.from?.value || 0), slots = r ? L.autoSlots(T, size, r) : Array(size).fill('');
      f.querySelector('#slots').innerHTML = Array.from({ length: size / 2 }, (_, i) => `<div class="field"><span>試合${i + 1}</span><div class="two">${[0, 1].map(k => `<select name="s${i * 2 + k}" aria-label="試合${i + 1}の${k ? '下' : '上'}">${refOptions(slots[i * 2 + k])}</select>`).join('')}</div></div>`).join('');
    };
    f.size.onchange = fill; if (f.from) f.from.onchange = fill; fill();
    wirePlayFields(f);
    f.fmt.onchange = () => {
      const place = f.fmt.value !== 'normal';
      f.querySelector('#classic').hidden = place;
      f.querySelector('#place').hidden = !place;
      // 選択欄では長い説明が途中で切れるので、選んだ形式の説明を下に全部出す
      f.querySelector('#place').textContent = place ? `${L.PLACE_PRESETS.find(([v]) => v === f.fmt.value)[1]}。リーグの順位と、前の試合の勝者・敗者から対戦相手が自動で入ります。組み合わせは作成後に試合を開いて変更できます。` : '';
      [f.querySelector('#f-name').value, f.start.value] = presets[f.fmt.value];
    };
    show();
  },

  'edit-bracket'(id) {
    const b = S.T.brackets[id], start = L.isPlace(b) ? L.placeStart(S.T, id) ?? b.start : b.start;
    const f = openDialog('トーナメントの変更', `<div class="two">${field('名前', 'name', b.name, 'maxlength="30" required')}${field('最終順位の始まり', 'start', start, 'type="number" inputmode="numeric" min="1" max="200"')}</div>
      ${refereeAllField('すべての試合の審判', ['keep', '変えない'], [['', 'なし']])}
      ${playFields('bp', b.play, b.rules, 'このトーナメントの試合形式')}`, '保存', d => {
      if (!d.name.trim()) return '名前を入力してください';
      if (!(+d.start >= 1 && +d.start <= 200)) return '最終順位の始まりは1〜200で入力してください';
      const bp = readPlayFields(d, 'bp');
      if (bp.error) return bp.error;
      const refs = d.refs === 'keep' ? {} : Object.fromEntries(L.bracketMatches(S.T, id).map(m => [`matches.${m.id}.ref`, d.refs || DEL]));
      save({ ...(L.isPlace(b) ? L.shiftPlacement(S.T, id, +d.start) : {}), ...refs, [`brackets.${id}.name`]: d.name.trim(), [`brackets.${id}.start`]: +d.start, [`brackets.${id}.play`]: bp.play ?? DEL, [`brackets.${id}.rules`]: bp.rules || DEL });
    }, '<button type="button" class="btn danger" id="del">削除</button>');
    wirePlayFields(f);
    f.querySelector('#del').onclick = async () => {
      const ms = L.bracketMatches(S.T, id);
      if (!await ask(`「${b.name}」と試合${ms.length}件を、結果も含めて削除します。元には戻せません。`, '削除する')) return;
      const gone = Object.fromEntries(ms.map(m => [m.id, true]));
      save({ [`brackets.${id}`]: DEL, ...drop(ms), ...clearRefs(r => /^[WL]:/.test(r) && gone[r.slice(2)], gone) }, 'トーナメントを削除しました');
      $('dlg').close();
    };
  },
};

// ---------- 起動 ----------

// カップ戦の一覧は、編集者のときだけ読む（firestore.rules でも、編集者だけが読める）
let stopIndex = null;
function watchIndex() {
  if (!S.auth.admin) { stopIndex?.(); stopIndex = null; S.index = null; return; }
  stopIndex ??= store.onIndex(i => { S.index = L.cleanIndex(i); if (!S.tid) render(); }, fail);
}

// 編集できない状態では、ボタンが表示されていなくても編集用の操作を実行しない
const EDIT_ACTIONS = new Set(['people', 'allow', 'deny', 'revoke', 'match', 'slot', 'time', 'add-time', 'schedule', 'league', 'finals', 'fill', 'poster', 'cup-info', 'cup-del', 'cup-hide', 'cup-show', 'swap-testdata', 'group', 'add-team', 'team', 'board', 'move-cancel', 'robin', 'bracket', 'edit-bracket']);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (EDIT_ACTIONS.has(b.dataset.act) ? !canEdit() : viewMode && ['login', 'logout'].includes(b.dataset.act)) return;
  actions[b.dataset.act](b.dataset.id, b);
});
document.addEventListener('change', e => {
  if (e.target.id === 'q-stage') S.stage = e.target.value;
  else if (e.target.id === 'q-team') S.team = e.target.value;
  else return;
  render();
});

// 読み込んだカップ戦のデータを、画面で使う形にする
function readCup(raw) {
  const T = withLogos(L.cleanCup(raw), raw);
  // 仮の名前は、いまの枠の番号に合わせる（入れ替えなどで枠が変わっていることがある）
  if (T) for (const [id, slot] of Object.entries(teamSlots(T))) if (isTempName(T.teams[id].name)) T.teams[id].name = `チーム${slot}`;
  return T;
}

// 開いているカップ戦を読む。非表示のカップ戦は、firestore.rules で編集者だけが読めるので、断られたら非表示とみなす
function watchCup() {
  stop();
  S.closed = false;
  stop = store.onTournament(S.tid, (T, sync) => {
    S.T = readCup(T);
    S.sync = sync;
    render();
    if (!S.T?.hidden || canEdit()) needLogos(L.list(S.T?.teams).map(t => t.logo), render);
  }, e => {
    if (e.code !== 'permission-denied') return fail(e);
    Object.assign(S, { T: undefined, closed: true });
    render();
  });
}

function route() {
  const { view, tid, tab } = parseRoute(location.hash);
  if (view !== viewMode) { viewMode = view; $('dlg').close(); $('ask').close(); }
  S.tab = views[tab] ? tab : 'games';
  if (S.tab !== 'games' || !canEdit()) S.moving = null;
  if (tid !== (S.tid || '')) {
    stop(); stop = () => {};
    past = null;
    $('dlg').close();
    for (const id of Object.keys(images)) if (!images[id]) delete images[id]; // 読めなかったロゴは、もう一度読んでみる
    Object.assign(S, { tid: tid || null, T: undefined, date: null, stage: '', team: '', moving: null, sync: {}, error: '', closed: false });
    if (S.tid) watchCup();
  }
  render();
  scrollTo(0, 0);
  const bar = $('tabs').firstElementChild, on = bar?.querySelector('[aria-current]');
  if (on) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  clearTimeout(route.t);
  route.t = setTimeout(() => {
    if (!S.error && (S.tid ? S.T === undefined : !S.ready || (canEdit() && S.index === null))) toast('読み込みに時間がかかっています。電波の状態を確認してください');
  }, 10000);
}
function fail(e) {
  console.error(e);
  S.error = 'データを読み込めませんでした。電波の状態を確認し、ページを開き直してください。';
  render();
}

try {
  store = await createStore();
  store.onAuth(a => {
    S.auth = a;
    S.ready = true;
    past = null;
    watchAccess();
    watchIndex();
    if (S.closed) watchCup(); // ログインすると読めることがある
    // ログアウトなどで編集できなくなったら、開いているQRポスターを閉じる
    if (!canEdit() && $('dlg').open && $('dlg').classList.contains('poster-dlg')) $('dlg').close();
    if (a.error) toast('ログイン状態を確認できませんでした。電波の状態を確認してください');
    render();
  });
  addEventListener('hashchange', route);
  route();
} catch (e) { fail(e); }
