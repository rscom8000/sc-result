// データの読み書き。設定があればFirebase、なければこの端末の中だけに保存する（お試しモード）
//
//   tournaments/{id}  大会1つ分のデータをまとめた1件（読み取り回数を減らすため）
//   meta/index        大会一覧（items）と、チーム名の控え（names は登録した名前、past は削除した大会の分。ロゴを自動で付けるために使う）。編集者だけが読める
//   meta/admin        編集できる人だけが読める場所。読めるかどうかで編集できるかを判定する
//   meta/owner        管理者だけが読める場所。読めるかどうかで管理者かを判定する
//   logos/{id}        チームのロゴの画像1枚（data に文字列で入れる）。同じidの中身は変わらない
//   members/{email}   管理者が編集を許可したGoogleアカウント。管理者だけが読み書きできる
//   requests/{uid}    編集の許可の申請。本人が作り、管理者が許可するか断ると消える
//
// update の patch は { 'matches.m1.hs': 3, 'teams.t1': DEL } のような「場所: 値」の形

import { firebaseConfig } from './firebase-config.js';
import { TEST_TOURNAMENTS } from './testdata.js';
import { keepTeams, changedNames, toKeep, keptCups } from './suggest.js';

export const DEL = Symbol('delete');
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';

// 許可の記録に使うメールアドレスの形（前後の空白を取り、半角の小文字にする）。メールアドレスでなければ ''
export function memberKey(text) {
  const s = String(text ?? '').normalize('NFKC').trim().toLowerCase();
  return /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(s) ? s : '';
}

// 一覧に書く内容。hidden（非表示の印）は、変えるときだけ書く
const pick = ({ name, start, end, venue, category, hidden }) => ({ name, start, end, venue, category, ...(typeof hidden === 'boolean' ? { hidden } : {}) });

// カップ戦 cups にあるチーム名のうち、控え names にまだないもの。なければ null
function missing(cups, names) {
  const all = Object.assign({}, ...[...cups].sort((a, b) => String(a?.start || '').localeCompare(String(b?.start || ''))).map(c => toKeep(Object.values(c?.teams || {}), c?.start)));
  const list = Object.entries(all).filter(([key]) => !names?.[key]);
  return list.length ? Object.fromEntries(list) : null;
}

export const createStore = () => firebaseConfig ? firebaseStore(firebaseConfig) : demoStore();

// ---------- お試しモード ----------

function demoStore() {
  const KEY = 'sc-result-demo', LOGOS = 'sc-result-demo-logos', PAST = 'sc-result-demo-past', NAMES = 'sc-result-demo-names';
  let db, logos = {}, past = {}, names = {}, tellIndex = () => {}, tellDoc = () => {};
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { /* 保存できない環境では毎回テスト用のカップ戦から始める */ }
  try { logos = JSON.parse(localStorage.getItem(LOGOS)) || {}; past = JSON.parse(localStorage.getItem(PAST)) || {}; names = JSON.parse(localStorage.getItem(NAMES)) || {}; } catch { /* 同上 */ }
  const copy = x => JSON.parse(JSON.stringify(x));
  if (!db) db = copy(TEST_TOURNAMENTS);
  const index = () => Object.fromEntries(Object.entries(db).map(([id, t]) => [id, pick(t)]));
  const save = async () => {
    try { for (const [key, v] of [[KEY, db], [LOGOS, logos], [PAST, past], [NAMES, names]]) localStorage.setItem(key, JSON.stringify(v)); } catch { /* 同上 */ }
    tellIndex(); tellDoc();
  };
  return {
    mode: 'demo',
    onAuth: cb => cb({ user: null, admin: true, owner: false }),
    onIndex(cb) {
      tellIndex = () => cb(index());
      tellIndex();
      return () => { tellIndex = () => {}; };
    },
    onTournament(id, cb) {
      tellDoc = () => cb(db[id] ? copy(db[id]) : null, {});
      tellDoc();
      return () => { tellDoc = () => {}; };
    },
    create(id, data) { db[id] = copy(data); return save(); },
    update(id, patch, info, images) {
      Object.assign(logos, images);
      Object.assign(names, changedNames(db[id], patch));
      for (const [path, v] of Object.entries(patch)) {
        const keys = path.split('.'), last = keys.pop();
        const at = keys.reduce((o, k) => o[k] ??= {}, db[id]);
        if (v === DEL) delete at[last]; else at[last] = copy(v);
      }
      return save();
    },
    remove(id) {
      const kept = keepTeams(db[id]);
      if (kept) past[id] = copy(kept);
      delete db[id];
      return save();
    },
    async allCups() {
      const cups = [...Object.values(db), ...Object.values(past)], more = missing(cups, names);
      if (more) { Object.assign(names, more); await save(); }
      return copy([...cups, ...keptCups(names)]);
    },
    logo: async id => logos[id] || '',
  };
}

// ---------- Firebase ----------

async function firebaseStore(config) {
  const [{ initializeApp }, A, F] = await Promise.all(
    ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => import(SDK + f)));
  const app = initializeApp(config);
  const auth = A.getAuth(app);
  // 電波が切れても入力を失わないよう、送信待ちのデータを端末に残す
  const db = F.initializeFirestore(app, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
  });
  const indexRef = F.doc(db, 'meta', 'index');
  const ref = id => F.doc(db, 'tournaments', id);
  const seen = {}; // 開いているカップ戦の、いまのデータ。変更するときに、前のチーム名を控えるために使う

  return {
    mode: 'firebase',
    onAuth(cb) {
      const canRead = name => F.getDocFromServer(F.doc(db, 'meta', name)).then(() => true, e => {
        if (e.code === 'permission-denied') return false;
        throw e;
      });
      A.onAuthStateChanged(auth, async user => {
        if (!user) return cb({ user: null, admin: false, owner: false });
        let admin = false, owner = false, requested = false, error = null;
        try {
          [admin, owner] = await Promise.all([canRead('admin'), canRead('owner')]);
          if (!admin) requested = (await F.getDocFromServer(F.doc(db, 'requests', user.uid))).exists();
        } catch (e) { error = e; }
        if (auth.currentUser === user) cb({ user, admin, owner, requested, error });
      });
    },
    // 編集できる人と、許可の申請（管理者だけが読める）
    onAccess(cb, fail) {
      const now = {}, tell = () => { if (now.members && now.requests) cb(now); };
      const watch = (name, read) => F.onSnapshot(F.collection(db, name), s => { now[name] = s.docs.map(read); tell(); }, fail);
      const stops = [
        watch('members', d => ({ email: d.id, name: String(d.data().name || '') })),
        watch('requests', d => ({ uid: d.id, email: String(d.data().email || ''), name: String(d.data().name || '') })),
      ];
      return () => stops.forEach(stop => stop());
    },
    // 編集の許可を申請する。アドレスは本人のものしか書けない（firestore.rules で確かめる）
    request() {
      const { uid, email, displayName } = auth.currentUser;
      return F.setDoc(F.doc(db, 'requests', uid), { email, name: (displayName || '').slice(0, 100), at: F.serverTimestamp() });
    },
    // 編集を許可する。申請からの許可なら uid があり、その申請も消す
    allow({ uid, email, name = '' }) {
      const b = F.writeBatch(db);
      b.set(F.doc(db, 'members', memberKey(email)), { name, at: F.serverTimestamp() });
      if (uid) b.delete(F.doc(db, 'requests', uid));
      return b.commit();
    },
    deny: uid => F.deleteDoc(F.doc(db, 'requests', uid)),
    revoke: email => F.deleteDoc(F.doc(db, 'members', email)),
    login: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    logout: () => A.signOut(auth),
    // 大会一覧（編集者だけが読める）。戻り値は、読むのをやめる関数
    onIndex(cb, fail) {
      return F.onSnapshot(indexRef, s => {
        if (!s.exists() && s.metadata.fromCache) return;
        cb(s.data()?.items || {});
      }, fail);
    },
    onTournament(id, cb, fail) {
      return F.onSnapshot(ref(id), { includeMetadataChanges: true }, s => {
        if (!s.exists() && s.metadata.fromCache) return;
        seen[id] = s.data();
        cb(s.exists() ? s.data() : null, { pending: s.metadata.hasPendingWrites, offline: s.metadata.fromCache });
      }, fail);
    },
    // すべてのカップ戦のデータと、控えたチーム名（編集者だけが読める）。過去のチームのロゴを探すために使う
    // まだ控えていないチーム名があれば、ここで控える（足すだけで、ほかのデータは変えない）
    async allCups() {
      const [cups, index] = await Promise.all([F.getDocs(F.collection(db, 'tournaments')), F.getDoc(indexRef)]);
      const { past = {}, names = {} } = index.data() || {}, list = [...cups.docs.map(d => d.data()), ...Object.values(past)], more = missing(list, names);
      if (more) F.setDoc(indexRef, { names: more }, { merge: true }).catch(e => console.error(e));
      return [...list, ...keptCups(names)];
    },
    // ロゴの画像。中身は変わらないので、一度読んだら端末に残っているものを使う。なければ ''
    logo(id) {
      const r = F.doc(db, 'logos', id);
      return F.getDocFromCache(r).then(s => s.exists() ? s : F.getDoc(r), () => F.getDoc(r)).then(s => s.data()?.data || '');
    },
    create(id, data) {
      const b = F.writeBatch(db);
      b.set(ref(id), data);
      b.set(indexRef, { items: { [id]: pick(data) } }, { merge: true });
      return b.commit();
    },
    // info は一覧にも書く内容、images は一緒に登録するロゴの画像 { id: data }
    update(id, patch, info, images = {}) {
      const p = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === DEL ? F.deleteField() : v]));
      const b = F.writeBatch(db);
      b.update(ref(id), p);
      for (const [k, data] of Object.entries(images)) b.set(F.doc(db, 'logos', k), { data });
      const names = changedNames(seen[id], patch), keep = Object.keys(names).length > 0;
      if (info || keep) b.set(indexRef, { ...(info ? { items: { [id]: pick(info) } } : {}), ...(keep ? { names } : {}) }, { merge: true });
      return b.commit();
    },
    // カップ戦を削除する。チーム名とロゴは、控えに残す
    async remove(id) {
      const kept = keepTeams((await F.getDoc(ref(id))).data());
      const b = F.writeBatch(db);
      b.delete(ref(id));
      b.set(indexRef, { items: { [id]: F.deleteField() }, ...(kept ? { past: { [id]: kept } } : {}) }, { merge: true });
      return b.commit();
    },
  };
}
