import * as L from './logic.js';
import { createStore, DEL } from './store.js';
import { POSTER_SIZES, getPosterSize, posterFilename, printPageCss, loadImage, renderPosterCanvas } from './poster.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(cur ?? '') === String(v) ? ' selected' : ''}>${esc(label)}</option>`;
const today = () => new Date().toLocaleDateString('sv-SE');
const day = d => { const [y, m, n] = d.split('-').map(Number); return `${m}/${n}（${'日月火水木金土'[new Date(y, m - 1, n).getDay()]}）`; };
const color = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#7a8a82';
const APP = 'リフレSC戦績表';
const TABS = [['games', '日程・結果'], ['league', '順位表'], ['cup', 'トーナメント'], ['final', '最終順位'], ['teams', 'チーム']];

const S = { index: null, T: undefined, tid: null, tab: 'games', auth: { user: null, admin: false }, date: null, stage: '', team: '', view: 'list', sync: {}, error: '' };
let store, stop = () => {};
try { S.view = localStorage.getItem('sc-result-view') || 'list'; } catch { /* 保存できなくても表示はできる */ }

// ---------- 共通の部品 ----------

function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { $('toast').textContent = ''; }, 3500);
}

// 電波が弱いと保存の完了を待ち続けるため、画面は先に進めて結果だけ知らせる
function commit(promise, ok) {
  const slow = setTimeout(() => toast('電波が戻ると自動で送信されます'), 5000);
  promise.then(() => { clearTimeout(slow); toast(ok); }, e => {
    clearTimeout(slow);
    console.error(e);
    toast(e.code === 'permission-denied' ? '保存できませんでした。Googleでログインしているか確認してください' : '保存できませんでした。もう一度お試しください');
  });
}
const save = (patch, ok = '保存しました') => commit(store.update(S.tid, patch), ok);

function openDialog(title, body, submitLabel, onSubmit, extra = '') {
  const d = $('dlg');
  d.className = '';
  d.innerHTML = `<form method="dialog" novalidate><h2>${esc(title)}</h2>${body}<p class="err" role="alert"></p>
    <div class="foot">${extra}<button type="button" class="btn" data-close>閉じる</button><button class="btn main">${esc(submitLabel)}</button></div></form>`;
  const f = d.firstElementChild;
  f.onsubmit = e => {
    e.preventDefault();
    const err = onSubmit(Object.fromEntries(new FormData(f)), f);
    if (typeof err === 'string') f.querySelector('.err').textContent = err; else d.close();
  };
  f.querySelector('[data-close]').onclick = () => d.close();
  d.showModal();
  return f;
}

function ask(text, label) {
  const d = $('ask');
  d.innerHTML = `<form method="dialog"><p>${esc(text)}</p><div class="foot"><button class="btn" value="no">やめる</button><button class="btn fill-danger" value="yes">${esc(label)}</button></div></form>`;
  d.returnValue = 'no';
  d.showModal();
  return new Promise(r => { d.onclose = () => r(d.returnValue === 'yes'); });
}

const field = (label, name, value = '', attrs = '') => `<label>${label}<input id="f-${name}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
const teamName = id => S.T.teams?.[id]?.name || '未定';
const label = m => m.k === 'g' ? S.T.groups?.[m.g]?.name || 'リーグ戦' : S.T.brackets?.[m.b]?.name || 'トーナメント';
const isOut = m => m.k === 'b' && [m.h, m.a].includes('BYE');

// ---------- 試合カード ----------

function matchCard(m, R, { where = true } = {}) {
  const h = R.side(m.h), a = R.side(m.a), o = L.played(m) || isOut(m) ? R.outcome(m.id) : null;
  const w = m.k === 'g' && L.played(m) ? (m.hs > m.as ? 'h' : m.hs < m.as ? 'a' : '') : o?.w || '';
  const side = (s, k, score, pk) => `<div class="side${w === k ? ' win' : ''}${s.id ? '' : ' tbd'}">
    <span class="kit"${s.id ? ` style="--c:${color(S.T.teams[s.id].color)}"` : ''}></span><span class="nm">${esc(s.label)}</span>
    <span class="pt">${L.played(m) ? `${pk != null ? `<i>PK ${esc(pk)}</i>` : ''}<b>${esc(score)}</b>` : ''}</span></div>`;
  const b = m.k === 'b' ? S.T.brackets?.[m.b] : null;
  const info = where
    ? `<span>${esc(label(m))}${b ? ` ${L.roundName(b.size, m.r, m.third)}` : ''}</span><span>${m.court ? `${esc(m.court)}コート` : ''}</span>`
    : `<span>試合${esc(m.no)}</span><span>${m.date ? esc(day(m.date)) : ''} ${esc(m.time || '')}</span>`;
  const inner = `<div class="info">${info}</div>${side(h, 'h', m.hs, m.hp)}${side(a, 'a', m.as, m.ap)}`;
  return S.auth.admin ? `<button class="match" data-act="match" data-id="${esc(m.id)}">${inner}</button>` : `<div class="match">${inner}</div>`;
}

// ---------- 各画面 ----------

const views = {
  games(T, R) {
    const all = L.list(T.matches).filter(m => !isOut(m)).sort(L.byTime);
    const admin = S.auth.admin ? `<div class="bar"><button class="btn main" data-act="add-match">試合を追加</button><button class="btn" data-act="robin">総当たりを自動作成</button></div>` : '';
    if (!all.length) return admin + `<p class="empty">まだ試合がありません。${S.auth.admin ? 'チームとグループを登録してから、総当たりを自動作成できます。' : ''}</p>`;
    const dates = [...new Set(all.map(m => m.date || ''))];
    if (!dates.includes(S.date)) S.date = dates.includes(today()) ? today() : all.find(m => !L.played(m))?.date ?? dates.filter(Boolean).pop() ?? '';
    const hit = m => (!S.stage || S.stage === (m.g || m.b)) && (!S.team || [m.h, m.a].some(x => R.side(x).id === S.team));
    const shown = all.filter(m => (m.date || '') === S.date && hit(m));
    const stages = [...L.list(T.groups), ...L.list(T.brackets)];
    const times = [...new Set(shown.map(m => m.time || ''))];
    const courts = [...new Set(shown.map(m => m.court || ''))].sort((a, b) => a.localeCompare(b, 'ja', { numeric: true }));
    const at = (t, c) => shown.filter(m => (m.time || '') === t && (c === undefined || (m.court || '') === c)).map(m => matchCard(m, R)).join('');
    return `${admin}
      <div class="dates" data-keep="dates">${dates.map(d => `<button data-act="date" data-id="${esc(d)}" aria-pressed="${d === S.date}">${d ? esc(day(d)) : '日程未定'}</button>`).join('')}</div>
      <div class="filters">
        <select id="q-stage" aria-label="ステージ">${opt('', 'すべてのステージ', S.stage)}${stages.map(s => opt(s.id, s.name, S.stage)).join('')}</select>
        <select id="q-team" aria-label="チーム">${opt('', 'すべてのチーム', S.team)}${L.list(T.teams).map(t => opt(t.id, t.name, S.team)).join('')}</select>
        <div class="seg"><button data-act="view" data-id="list" aria-pressed="${S.view === 'list'}">一覧</button><button data-act="view" data-id="grid" aria-pressed="${S.view === 'grid'}">表</button></div>
      </div>
      ${!shown.length ? '<p class="empty">この条件の試合はありません。</p>' : S.view === 'grid'
        ? `<div class="scroll" data-keep="grid"><table class="grid" style="--n:${courts.length}"><thead><tr><th>時刻</th>${courts.map(c => `<th>${c ? `${esc(c)}コート` : 'コート未定'}</th>`).join('')}</tr></thead>
           <tbody>${times.map(t => `<tr><td>${esc(t || '未定')}</td>${courts.map(c => `<td>${at(t, c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
        : times.map(t => `<section class="slot"><time>${esc(t || '未定')}</time><div>${at(t)}</div></section>`).join('')}`;
  },

  league(T, R) {
    const groups = L.list(T.groups);
    if (!groups.length) return `<p class="empty">まだグループがありません。${S.auth.admin ? '<br><button class="btn main" data-act="group">グループを作る</button>' : ''}</p>`;
    const mark = { w: ['○', '勝ち'], d: ['△', '引き分け'], l: ['●', '負け'] };
    return groups.map(g => {
      const s = R.table(g.id);
      return `<div class="head-row"><h2>${esc(g.name)}</h2><span class="sub">${s.total ? s.left ? `残り${s.left}試合` : '全試合終了' : '試合未登録'}</span></div>
        <div class="scroll" data-keep="lg-${esc(g.id)}"><table class="rank"><thead><tr><th class="name">順位・チーム</th>${['勝点', '試合', '勝', '分', '負', '得', '失', '得失', '最近5試合'].map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>
        ${s.rows.map(r => `<tr><td class="name"><span><em>${s.rows.some(x => x.n) ? r.rank : '-'}</em><i class="kit" style="--c:${color(T.teams[r.id].color)}"></i>${esc(T.teams[r.id].name)}</span></td>
          <td class="pts">${r.pts}</td>${[r.n, r.w, r.d, r.l, r.gf, r.ga, r.gd > 0 ? `+${r.gd}` : r.gd].map(v => `<td>${v}</td>`).join('')}
          <td><span class="form">${r.form.slice(-5).map(f => `<i class="${f}" role="img" aria-label="${mark[f][1]}">${mark[f][0]}</i>`).join('')}</span></td></tr>`).join('')}
        </tbody></table></div>${s.rows.length ? '' : '<p class="empty">チームが登録されていません。</p>'}`;
    }).join('') + `<p class="sub" style="margin-top:20px">勝点: 勝ち${T.win}・分け${T.draw}・負け${T.loss}。並んだ場合は得失点差、総得点、直接対決の順で決まります。それでも並べば同順位です。</p>`;
  },

  cup(T, R) {
    const admin = S.auth.admin ? `<div class="bar"><button class="btn main" data-act="bracket">トーナメントを作る</button></div>` : '';
    const bs = L.list(T.brackets);
    if (!bs.length) return admin + '<p class="empty">まだトーナメントがありません。</p>';
    return admin + bs.map(b => {
      const ms = L.bracketMatches(T, b.id), third = ms.find(m => m.third);
      const tied = ms.some(m => [m.h, m.a].some(x => R.side(x).tied));
      const rounds = Array.from({ length: Math.log2(b.size) }, (_, r) => ms.filter(m => m.r === r && !m.third).sort((x, y) => x.i - y.i));
      return `<div class="head-row"><h2>${esc(b.name)}</h2>${S.auth.admin ? `<button class="link" data-act="edit-bracket" data-id="${esc(b.id)}">名前の変更・削除</button>` : ''}</div>
        ${tied && S.auth.admin ? '<p class="notice">予選が同順位のため、進出チームを自動で決められない枠があります。試合を開き、チームを直接選んでください。</p>' : ''}
        <div class="scroll" data-keep="cup-${esc(b.id)}"><div class="tree">${rounds.map((x, r) => `<div class="round"><h3>${L.roundName(b.size, r)}</h3>${x.map(m => `<div class="cell">${matchCard(m, R, { where: false })}</div>`).join('')}</div>`).join('')}</div></div>
        ${third ? `<div class="third"><h3>3位決定戦</h3>${matchCard(third, R, { where: false })}</div>` : ''}`;
    }).join('');
  },

  final(T, R) {
    const rows = L.finalRanks(T, R);
    if (!rows.length) return '<p class="empty">トーナメントを作ると、結果から最終順位が自動で表示されます。</p>';
    return `<ol class="final">${rows.map(r => `<li class="${r.rank === 1 && r.id ? 'top' : ''}"><b>${r.rank}<small>位${r.tie ? 'タイ' : ''}</small></b>
      <span class="kit"${r.id ? ` style="--c:${color(T.teams[r.id].color)}"` : ''}></span><span><strong${r.id ? '' : ' class="sub"'}>${r.id ? esc(teamName(r.id)) : '未定'}</strong><span class="sub">${esc(r.src)}</span></span></li>`).join('')}</ol>`;
  },

  teams(T) {
    const groups = L.list(T.groups), teams = L.list(T.teams), admin = S.auth.admin;
    const block = (name, ts, g) => `<div class="head-row"><h2>${esc(name)}</h2>${admin && g ? `<button class="link" data-act="group" data-id="${esc(g)}">名前の変更・削除</button>` : ''}</div>
      ${ts.length ? `<ul class="teams">${ts.map(t => `<li><button data-act="${admin ? 'team' : 'team-games'}" data-id="${esc(t.id)}"><span class="kit" style="--c:${color(t.color)}"></span><span>${esc(t.name)}</span><span class="sub">${admin ? '編集' : '試合を見る'}</span></button></li>`).join('')}</ul>` : '<p class="sub">チームが登録されていません。</p>'}`;
    const rest = teams.filter(t => !T.groups?.[t.g]);
    return (admin ? '<div class="bar"><button class="btn main" data-act="add-teams">チームを追加</button><button class="btn" data-act="group">グループを作る</button><button class="btn" data-act="cup-info">カップ戦の設定</button></div>' : '')
      + groups.map(g => block(g.name, teams.filter(t => t.g === g.id), g.id)).join('')
      + (rest.length ? block('グループなし', rest) : '')
      + (teams.length || groups.length ? '' : '<p class="empty">まだチームがありません。</p>');
  },
};

function home() {
  const cups = Object.entries(S.index || {}).sort((a, b) => (b[1].start || '').localeCompare(a[1].start || ''));
  return `${S.auth.admin ? '<div class="bar"><button class="btn main" data-act="cup-info" data-id="new">カップ戦を追加</button></div>' : ''}
    ${S.index === null ? '<p class="empty">読み込んでいます…</p>' : cups.length
      ? `<ul class="cups">${cups.map(([id, c]) => `<li><a href="#${esc(id)}/games"><strong>${esc(c.name)}</strong><span class="sub">${esc(meta(c))}</span></a></li>`).join('')}</ul>`
      : '<p class="empty">まだカップ戦がありません。</p>'}`;
}
const meta = c => [c.start && day(c.start) + (c.end && c.end !== c.start ? `〜${day(c.end)}` : ''), c.venue, c.category].filter(Boolean).join(' / ');

function render() {
  const T = S.tid ? S.T : null, focus = document.activeElement?.id;
  const keep = Object.fromEntries([...document.querySelectorAll('[data-keep]')].map(e => [e.dataset.keep, e.scrollLeft]));
  const { user, admin } = S.auth;
  document.title = T ? `${T.name}｜${APP}` : APP;
  const headEl = $('head');
  headEl.className = S.tid ? '' : 'is-home';
  const notices = `${store?.mode === 'demo' ? '<p class="notice">お試しモード：入力した内容はこの端末だけに保存され、ほかの人には見えません。</p>' : ''}${S.sync.pending ? '<p class="notice">まだ送信されていない変更があります。</p>' : ''}`;
  const authBtn = store?.mode === 'firebase' ? `<button data-act="${user ? 'logout' : 'login'}">${user ? 'ログアウト' : 'Googleでログイン'}</button>` : '';
  headEl.innerHTML = S.tid
    ? `${notices}<div class="head-in"><div class="brand"><a href="#"><img class="brand-mark" src="logo.png" alt="" width="28" height="32"><span>← カップ戦一覧</span></a>${authBtn}</div>
    <h1>${esc(T?.name || 'カップ戦')}</h1><div class="head-sub"><p class="meta">${esc(T ? meta(T) : '')}</p>${T ? '<button class="head-poster-btn" data-act="poster">QRポスター</button>' : ''}</div></div>`
    : `${notices}<div class="hero"><div class="head-in"><div class="brand"><a href="#">TEAM リフレSC</a>${authBtn}</div>
    <div class="hero-body"><div class="hero-visual"><img class="hero-emblem" src="logo.png" alt="TOCHIGI re-F-re 2004 SOCCER CLUB エンブレム" width="112" height="126"></div><div class="hero-copy"><p class="motto">RISE TO THE CHALLENGE</p><h1>${esc(APP)}</h1><p class="meta">リーグ戦・トーナメント戦の日程と結果</p></div></div></div></div>`;
  $('tabs').innerHTML = T ? `<div data-keep="tabs">${TABS.map(([k, n]) => `<a href="#${esc(S.tid)}/${k}"${k === S.tab ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</div>` : '';
  let body;
  if (S.error) body = `<p class="empty">${esc(S.error)}</p>`;
  else if (!S.tid) body = home();
  else if (S.T === undefined) body = '<p class="empty">読み込んでいます…</p>';
  else if (!T) body = '<p class="empty">このカップ戦は見つかりませんでした。削除された可能性があります。</p>';
  else body = views[S.tab](T, L.resolver(T));
  if (user && !admin) body = `<p class="notice">${esc(user.email)} では登録・編集ができません。Googleでログインし直してください。結果の閲覧はできます。</p>` + body;
  $('main').innerHTML = body;
  $('foot').innerHTML = T ? '<button class="link" data-act="poster">QRポスターを作成</button><button class="link" data-act="share">このカップ戦のURLをコピー</button>' : '';
  for (const e of document.querySelectorAll('[data-keep]')) e.scrollLeft = keep[e.dataset.keep] || 0;
  if (focus && !$('dlg').open) $(focus)?.focus();
}

// ---------- 入力画面 ----------

const teamRefs = ref => id => ref === `T:${id}`;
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

function refOptions(cur, m) {
  const T = S.T, prev = m ? L.bracketMatches(T, m.b).filter(x => x.r < m.r) : [];
  const ranks = L.list(T.groups).flatMap(g => L.list(T.teams).filter(t => t.g === g.id).map((_, i) => [`G:${g.id}:${i + 1}`, `${g.name} ${i + 1}位`]));
  const part = (name, items) => items.length ? `<optgroup label="${name}">${items.map(([v, l]) => opt(v, l, cur)).join('')}</optgroup>` : '';
  return opt('', '未定', cur) + (!m || m.r === 0 ? opt('BYE', '不戦勝（相手なし）', cur) : '')
    + part('予選の順位', ranks)
    + part('前の試合の結果', prev.flatMap(x => [[`W:${x.id}`, `試合${x.no}の勝者`], [`L:${x.id}`, `試合${x.no}の敗者`]]))
    + part('チームを直接選ぶ', L.list(T.teams).map(t => [`T:${t.id}`, t.name]));
}

function matchDialog(id) {
  const T = S.T, m = { id, ...T.matches[id] }, R = L.resolver(T), cup = m.k === 'b';
  const h = R.side(m.h), a = R.side(m.a);
  const step = (name, who, v) => `<div class="row"><span>${esc(who)}</span><div class="step"><button type="button" data-step="-1" data-for="${name}" aria-label="${esc(who)}を1減らす">−</button><input id="f-${name}" name="${name}" type="number" inputmode="numeric" min="0" max="99" value="${v ?? ''}" aria-label="${esc(who)}の${name[1] === 'p' ? 'PK' : '得点'}"><button type="button" data-step="1" data-for="${name}" aria-label="${esc(who)}を1増やす">＋</button></div></div>`;
  const sides = cup ? refOptions : null;
  const members = L.list(T.teams).filter(t => t.g === m.g || [m.h, m.a].includes(`T:${t.id}`));
  const pick = (k, cur) => `<select id="f-${k}" name="${k}">${cup ? sides(cur, m) : members.map(t => opt(`T:${t.id}`, t.name, cur)).join('')}</select>`;
  const f = openDialog(`${label(m)}${cup ? ` ${L.roundName(T.brackets[m.b].size, m.r, m.third)}` : ''}`, `
    <div class="score">${step('hs', h.label, m.hs)}${step('as', a.label, m.as)}</div>
    ${cup ? `<div class="score" id="pk" hidden><p class="sub">同点のため、PK戦のスコアを入力してください</p>${step('hp', h.label, m.hp)}${step('ap', a.label, m.ap)}</div>` : ''}
    <details${L.played(m) || m.date ? '' : ' open'}><summary>日時・コート・対戦を変更</summary><div>
      ${field('日付', 'date', m.date, 'type="date"')}<div class="two">${field('時刻', 'time', m.time, 'type="time"')}${field('コート', 'court', m.court, 'maxlength="10"')}</div>
      <label>対戦（上）${pick('h', m.h)}</label><label>対戦（下）${pick('a', m.a)}</label>
      ${cup ? '' : '<div><button type="button" class="btn danger" id="del">この試合を削除</button></div>'}</div></details>`,
  '保存', d => {
    const num = v => v === '' || v === undefined ? null : /^\d{1,2}$/.test(v) ? +v : NaN;
    const [hs, as] = [num(d.hs), num(d.as)], tie = cup && hs !== null && hs === as;
    const [hp, ap] = tie ? [num(d.hp), num(d.ap)] : [null, null];
    if ([hs, as, hp, ap].some(Number.isNaN)) return '得点は0〜99の数字で入力してください';
    if ((hs === null) !== (as === null)) return '両チームの得点を入力してください';
    if (tie && (hp === null || ap === null || hp === ap)) return 'PK戦のスコアを、差がつく形で入力してください';
    if (d.h && d.h === d.a) return '上と下に同じチーム（枠）は選べません';
    const next = { hs, as, hp, ap, date: d.date, time: d.time, court: d.court.trim(), h: d.h, a: d.a }, p = {};
    for (const [k, v] of Object.entries(next)) if ((m[k] ?? '') !== (v ?? '')) p[`matches.${id}.${k}`] = v ?? DEL;
    if (Object.keys(p).length) save(p);
  }, L.played(m) ? '<button type="button" class="btn danger" id="undo">結果を取り消す</button>' : '');

  const pk = () => { const x = f.querySelector('#pk'); if (x) x.hidden = !(f.hs.value !== '' && f.hs.value === f.as.value); };
  f.addEventListener('input', pk); pk();
  f.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (b?.dataset.step) {
      const i = f[b.dataset.for], other = f[{ hs: 'as', as: 'hs', hp: 'ap', ap: 'hp' }[b.dataset.for]];
      i.value = Math.min(99, Math.max(0, (i.value === '' ? 0 : +i.value) + +b.dataset.step));
      if (other.value === '') other.value = 0; // 片方だけ押せば、もう片方は0点になる
      pk();
    } else if (b?.id === 'undo' && await ask('この試合の結果を取り消し、試合前の状態に戻します。', '取り消す')) {
      save(Object.fromEntries(['hs', 'as', 'hp', 'ap'].map(k => [`matches.${id}.${k}`, DEL])), '結果を取り消しました');
      $('dlg').close();
    } else if (b?.id === 'del' && await ask('この試合を削除します。元には戻せません。', '削除する')) {
      save(drop([m]), '試合を削除しました');
      $('dlg').close();
    }
  });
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
  </div>`;

  let currentBlob = null;
  let currentUrl = '';
  let renderToken = 0;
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
    wrap.innerHTML = '<p class="sub">ポスターを作成しています…</p>';

    try {
      if (!logoPromise) logoPromise = loadImage('logo.png').catch(() => null);
      const logoImg = await logoPromise;
      const canvas = await renderPosterCanvas(cup, tid, posterSize, logoImg);
      if (token !== renderToken) return;
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (token !== renderToken || !blob) return;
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

      saveBtn.disabled = false;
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

  d.addEventListener('click', e => {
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

  printBtn.onclick = async () => {
    if (!currentUrl) return;
    ensurePrintStyle(posterSize);
    const img = $('print-sheet').querySelector('img');
    if (img?.decode) { try { await img.decode(); } catch { /* ignore */ } }
    window.print();
  };

  d.onclose = () => {
    d.className = '';
    d.onclose = null;
  };
  d.showModal();
  build(posterSize);
}

const actions = {
  date(id) { S.date = id; render(); },
  view(id) { S.view = id; try { localStorage.setItem('sc-result-view', id); } catch { /* 任意の記憶 */ } render(); },
  'team-games'(id) { S.team = id; S.stage = ''; S.date = null; location.hash = `${S.tid}/games`; },
  match: matchDialog,
  async login() {
    try { await store.login(); }
    catch (e) {
      if (/popup-closed|cancelled-popup/.test(e.code)) return;
      console.error(e);
      toast(e.code === 'auth/unauthorized-domain' ? 'Firebaseの「承認済みドメイン」に、このサイトを追加してください' : 'ログインできませんでした。LINEなどのアプリ内ではなく、SafariやChromeで開いてください');
    }
  },
  logout: () => store.logout(),
  async share() {
    const url = `${location.origin}${location.pathname}#${S.tid}/${S.tab}`;
    try { await navigator.clipboard.writeText(url); toast('URLをコピーしました'); } catch { toast(url); }
  },
  poster() {
    if (S.T && S.tid) posterDialog(S.T, S.tid);
  },

  'cup-info'(id) {
    const isNew = id === 'new', T = isNew ? { start: today(), end: today(), win: 3, draw: 1, loss: 0 } : S.T;
    const f = openDialog(isNew ? 'カップ戦を追加' : 'カップ戦の設定', `
      ${field('カップ戦名', 'name', T.name, 'maxlength="60" required')}
      <div class="two">${field('開始日', 'start', T.start, 'type="date"')}${field('終了日', 'end', T.end, 'type="date"')}</div>
      ${field('会場', 'venue', T.venue, 'maxlength="60"')}${field('カテゴリ', 'category', T.category, 'maxlength="20" placeholder="U-11 など"')}
      <div class="three">${[['win', '勝ち'], ['draw', '分け'], ['loss', '負け']].map(([k, n]) => field(`勝点（${n}）`, k, T[k], 'type="number" inputmode="numeric" min="0" max="9"')).join('')}</div>`,
    isNew ? '追加' : '保存', d => {
      const v = { name: d.name.trim(), start: d.start, end: d.end || d.start, venue: d.venue.trim(), category: d.category.trim() };
      if (!v.name) return 'カップ戦名を入力してください';
      if (v.end < v.start) return '終了日は開始日以降にしてください';
      for (const k of ['win', 'draw', 'loss']) { if (!/^\d$/.test(d[k])) return '勝点は0〜9で入力してください'; v[k] = +d[k]; }
      if (!isNew) return void commit(store.update(S.tid, v, v), '保存しました');
      const cid = L.uid('c');
      commit(store.create(cid, { ...v, teams: {}, groups: {}, brackets: {}, matches: {} }), 'カップ戦を追加しました');
      location.hash = `${cid}/teams`;
    }, isNew ? '' : '<button type="button" class="btn danger" id="del">カップ戦を削除</button>');
    if (!isNew) f.querySelector('#del').onclick = async () => {
      if (!await ask(`「${S.T.name}」のチーム・試合・結果をすべて削除します。元には戻せません。`, 'カップ戦を削除する')) return;
      const tid = S.tid;
      $('dlg').close();
      location.hash = '';
      commit(store.remove(tid), 'カップ戦を削除しました');
    };
  },

  group(id) {
    const g = id && S.T.groups[id], n = L.list(S.T.groups).length;
    const f = openDialog(g ? 'グループの変更' : 'グループを作る', field('グループ名', 'name', g ? g.name : `${String.fromCharCode(65 + n % 26)}グループ`, 'maxlength="20" required'), '保存', d => {
      const name = d.name.trim();
      if (!name) return 'グループ名を入力してください';
      save(g ? { [`groups.${id}.name`]: name } : { [`groups.${L.uid('g')}`]: { name, order: Date.now() } });
    }, g ? '<button type="button" class="btn danger" id="del">削除</button>' : '');
    if (g) f.querySelector('#del').onclick = async () => {
      const ms = L.groupMatches(S.T, id);
      if (!await ask(`「${g.name}」を削除します。このグループの試合${ms.length}件も削除され、元には戻せません。チームは残ります。`, '削除する')) return;
      const p = { [`groups.${id}`]: DEL, ...drop(ms), ...clearRefs(r => r.startsWith(`G:${id}:`)) };
      for (const t of L.list(S.T.teams)) if (t.g === id) p[`teams.${t.id}.g`] = '';
      save(p, 'グループを削除しました');
      $('dlg').close();
    };
  },

  'add-teams'() {
    const gs = L.list(S.T.groups);
    openDialog('チームを追加', `<label>チーム名（1行に1チーム）<textarea id="f-names" name="names" rows="6"></textarea></label>
      <label>グループ<select id="f-g" name="g">${gs.map(g => opt(g.id, g.name)).join('')}${opt('', 'グループなし')}</select></label>
      ${gs.length ? '' : '<p class="sub">グループを先に作ると、ここで選べます。</p>'}`, '追加', d => {
      const names = d.names.split('\n').map(s => s.trim().slice(0, 40)).filter(Boolean);
      if (!names.length) return 'チーム名を入力してください';
      const used = L.list(S.T.teams).length, now = Date.now(), p = {};
      names.forEach((name, i) => { p[`teams.${L.uid('t')}`] = { name, g: d.g, color: L.COLORS[(used + i) % L.COLORS.length], order: now + i }; });
      save(p, `${names.length}チームを追加しました`);
    });
  },

  team(id) {
    const t = S.T.teams[id], ref = teamRefs, mine = L.list(S.T.matches).filter(m => m.k === 'g' && [m.h, m.a].some(x => ref(x)(id)));
    const f = openDialog('チームの変更', `${field('チーム名', 'name', t.name, 'maxlength="40" required')}
      <div class="two"><label>グループ<select id="f-g" name="g">${L.list(S.T.groups).map(g => opt(g.id, g.name, t.g)).join('')}${opt('', 'グループなし', t.g)}</select></label>${field('チームの色', 'color', color(t.color), 'type="color"')}</div>
      ${mine.length ? `<p class="sub">グループを変えると、いまのグループでの試合${mine.length}件は削除されます。</p>` : ''}`, '保存', d => {
      const name = d.name.trim();
      if (!name) return 'チーム名を入力してください';
      const p = { [`teams.${id}.name`]: name, [`teams.${id}.color`]: d.color };
      if (d.g === (t.g || '')) return void save(p);
      p[`teams.${id}.g`] = d.g;
      if (!mine.length) return void save(p);
      ask(`「${t.name}」のグループを変え、いまのグループでの試合${mine.length}件を削除します。元には戻せません。`, '変更して削除する').then(ok => ok && save({ ...p, ...drop(mine) }));
    }, '<button type="button" class="btn danger" id="del">削除</button>');
    f.querySelector('#del').onclick = async () => {
      if (!await ask(`「${t.name}」を削除します。リーグ戦${mine.length}試合も削除され、元には戻せません。`, '削除する')) return;
      save({ [`teams.${id}`]: DEL, ...drop(mine), ...clearRefs(r => r === `T:${id}`) }, 'チームを削除しました');
      $('dlg').close();
    };
  },

  'add-match'() {
    const gs = L.list(S.T.groups).filter(g => L.list(S.T.teams).filter(t => t.g === g.id).length > 1);
    if (!gs.length) return toast('先に、2チーム以上いるグループを作ってください');
    const f = openDialog('試合を追加', `<label>グループ<select id="f-g" name="g">${gs.map(g => opt(g.id, g.name, S.stage)).join('')}</select></label>
      <label>対戦（上）<select id="f-h" name="h"></select></label><label>対戦（下）<select id="f-a" name="a"></select></label>
      ${field('日付', 'date', S.date || S.T.start, 'type="date"')}<div class="two">${field('時刻', 'time', '', 'type="time"')}${field('コート', 'court', '', 'maxlength="10"')}</div>
      <p class="sub">トーナメントの試合は「トーナメント」画面で作ります。</p>`, '追加', d => {
      if (d.h === d.a) return '違うチームを選んでください';
      save({ [`matches.${L.uid('m')}`]: { k: 'g', g: d.g, h: d.h, a: d.a, date: d.date, time: d.time, court: d.court.trim() } }, '試合を追加しました');
      S.date = d.date;
    });
    const fill = () => {
      const o = L.list(S.T.teams).filter(t => t.g === f.g.value);
      f.h.innerHTML = o.map(t => opt(`T:${t.id}`, t.name)).join('');
      f.a.innerHTML = o.map((t, i) => opt(`T:${t.id}`, t.name, i === 1 ? `T:${t.id}` : '')).join('');
    };
    f.g.onchange = fill; fill();
  },

  robin() {
    const gs = L.list(S.T.groups).map(g => ({ ...g, pairs: L.missingPairs(S.T, g.id) })).filter(g => g.pairs.length);
    if (!gs.length) return toast('作成できる組み合わせがありません。チームとグループを確認してください');
    openDialog('総当たりを自動作成', `<p class="sub">まだない対戦だけを追加します。登録済みの試合は変わりません。</p>
      <div>${gs.map(g => `<label class="check"><input type="checkbox" name="g-${esc(g.id)}" checked>${esc(g.name)}（${g.pairs.length}試合）</label>`).join('')}</div>
      <div class="two">${field('試合日', 'date', S.T.start, 'type="date"')}${field('コート（、で区切る）', 'courts', '1、2')}</div>
      <div class="two">${field('最初の開始', 'from', '09:00', 'type="time"')}${field('最後の開始', 'last', '16:00', 'type="time"')}</div>
      ${field('試合の間隔（分）', 'step', '40', 'type="number" inputmode="numeric" min="5" max="240"')}
      <p class="sub">時間内に入りきらない試合は「日程未定」になります。</p>`, '作成', d => {
      const chosen = gs.filter(g => d[`g-${g.id}`]), courts = [...new Set(d.courts.split(/[、,，\s]+/).map(s => s.trim()).filter(Boolean))];
      if (!chosen.length) return 'グループを選んでください';
      if (!d.date || !d.from || !d.last) return '日付と時刻を入力してください';
      if (!courts.length) return 'コートを入力してください';
      if (!(+d.step >= 5 && +d.step <= 240)) return '間隔は5〜240分で入力してください';
      // グループを交互に並べ、片方のグループだけが後ろに固まらないようにする
      const pairs = [], max = Math.max(...chosen.map(g => g.pairs.length));
      for (let i = 0; i < max; i++) for (const g of chosen) if (g.pairs[i]) pairs.push(g.pairs[i]);
      const { placed, rest } = L.assignTimes(S.T, pairs, { date: d.date, from: d.from, last: d.last, step: +d.step, courts });
      const p = {};
      for (const x of [...placed, ...rest]) p[`matches.${L.uid('m')}`] = { k: 'g', g: S.T.teams[x.h].g, h: `T:${x.h}`, a: `T:${x.a}`, date: x.date || '', time: x.time || '', court: x.court || '' };
      S.date = d.date;
      save(p, `${pairs.length}試合を作りました${rest.length ? `（うち${rest.length}試合は日程未定）` : ''}`);
    });
  },

  bracket() {
    const T = S.T, bs = L.list(T.brackets), n = L.list(T.groups).length;
    const used = L.list(T.matches).flatMap(m => m.k === 'b' ? [m.h, m.a] : []).filter(r => r?.startsWith('G:')).map(r => +r.split(':')[2]);
    const from = used.length ? Math.max(...used) + 1 : 1;
    const f = openDialog('トーナメントを作る', `${field('名前', 'name', bs.length ? `トーナメント${bs.length + 1}` : 'トーナメント', 'maxlength="30" required')}
      <div class="two"><label>チーム数<select id="f-size" name="size">${[4, 8, 16].map(s => opt(s, `${s}チーム`, 4)).join('')}</select></label>
      ${field('最終順位の始まり', 'start', 1 + bs.reduce((s, b) => s + b.size, 0), 'type="number" inputmode="numeric" min="1" max="200"')}</div>
      <label class="check"><input type="checkbox" name="third" checked>3位決定戦を行う</label>
      ${n ? `<label>枠の自動配置<select id="f-from" name="from">${Array.from({ length: 8 }, (_, i) => opt(i + 1, `各グループ${i + 1}位から順に入れる`, from)).join('')}${opt(0, '自動で入れない', from)}</select></label>` : ''}
      <div id="slots" class="score"></div>`, '作る', d => {
      const size = +d.size, slots = Array.from({ length: size }, (_, i) => d[`s${i}`]);
      if (!d.name.trim()) return '名前を入力してください';
      if (!(+d.start >= 1 && +d.start <= 200)) return '最終順位の始まりは1〜200で入力してください';
      const real = slots.filter(s => s && s !== 'BYE');
      if (new Set(real).size !== real.length) return '同じチーム（枠）が2回選ばれています';
      for (let i = 0; i < size; i += 2) if (slots[i] === 'BYE' && slots[i + 1] === 'BYE') return '不戦勝同士の組み合わせがあります';
      const id = L.uid('b'), p = { [`brackets.${id}`]: { name: d.name.trim(), size, start: +d.start, order: Date.now() } };
      for (const [mid, m] of Object.entries(L.buildBracket(id, size, !!d.third, slots))) p[`matches.${mid}`] = m;
      save(p, 'トーナメントを作りました');
    });
    const fill = () => {
      const size = +f.size.value, r = +(f.from?.value || 0), slots = r ? L.autoSlots(T, size, r) : Array(size).fill('');
      f.querySelector('#slots').innerHTML = Array.from({ length: size / 2 }, (_, i) => `<div class="field"><span>試合${i + 1}</span><div class="two">${[0, 1].map(k => `<select name="s${i * 2 + k}" aria-label="試合${i + 1}の${k ? '下' : '上'}">${refOptions(slots[i * 2 + k])}</select>`).join('')}</div></div>`).join('');
    };
    f.size.onchange = fill; if (f.from) f.from.onchange = fill; fill();
  },

  'edit-bracket'(id) {
    const b = S.T.brackets[id];
    const f = openDialog('トーナメントの変更', `<div class="two">${field('名前', 'name', b.name, 'maxlength="30" required')}${field('最終順位の始まり', 'start', b.start || 1, 'type="number" inputmode="numeric" min="1" max="200"')}</div>`, '保存', d => {
      if (!d.name.trim()) return '名前を入力してください';
      if (!(+d.start >= 1 && +d.start <= 200)) return '最終順位の始まりは1〜200で入力してください';
      save({ [`brackets.${id}.name`]: d.name.trim(), [`brackets.${id}.start`]: +d.start });
    }, '<button type="button" class="btn danger" id="del">削除</button>');
    f.querySelector('#del').onclick = async () => {
      const ms = L.bracketMatches(S.T, id);
      if (!await ask(`「${b.name}」と試合${ms.length}件を、結果も含めて削除します。元には戻せません。`, '削除する')) return;
      save({ [`brackets.${id}`]: DEL, ...drop(ms) }, 'トーナメントを削除しました');
      $('dlg').close();
    };
  },
};

// ---------- 起動 ----------

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b) actions[b.dataset.act](b.dataset.id);
});
document.addEventListener('change', e => {
  if (e.target.id === 'q-stage') S.stage = e.target.value;
  else if (e.target.id === 'q-team') S.team = e.target.value;
  else return;
  render();
});

function route() {
  const [tid, tab] = location.hash.slice(1).split('/');
  S.tab = views[tab] ? tab : 'games';
  if (tid !== (S.tid || '')) {
    stop(); stop = () => {};
    $('dlg').close();
    Object.assign(S, { tid: tid || null, T: undefined, date: null, stage: '', team: '', sync: {}, error: '' });
    if (S.tid) stop = store.onTournament(S.tid, (T, sync) => {
      S.T = T && { teams: {}, groups: {}, brackets: {}, matches: {}, ...T };
      S.sync = sync;
      render();
    }, fail);
  }
  render();
  scrollTo(0, 0);
  const bar = $('tabs').firstElementChild, on = bar?.querySelector('[aria-current]');
  if (on) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  clearTimeout(route.t);
  route.t = setTimeout(() => {
    if (!S.error && (S.tid ? S.T === undefined : S.index === null)) toast('読み込みに時間がかかっています。電波の状態を確認してください');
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
    if (a.error) toast('ログイン状態を確認できませんでした。電波の状態を確認してください');
    render();
  });
  store.onIndex(i => { S.index = i; if (!S.tid) render(); }, fail);
  addEventListener('hashchange', route);
  route();
} catch (e) { fail(e); }
