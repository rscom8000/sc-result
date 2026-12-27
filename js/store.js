// データの読み書き。設定があればFirebase、なければこの端末の中だけに保存する（お試しモード）
//
//   tournaments/{id}  大会1つ分のデータをまとめた1件（読み取り回数を減らすため）
//   meta/index        大会一覧
//   meta/admin        Googleでログインした編集者だけが読める場所。読めるかどうかで編集できるかを判定する
//
// update の patch は { 'matches.m1.hs': 3, 'teams.t1': DEL } のような「場所: 値」の形

import { firebaseConfig } from './firebase-config.js';
import { sample } from './logic.js';

export const DEL = Symbol('delete');
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
const pick = ({ name, start, end, venue, category }) => ({ name, start, end, venue, category });

export const createStore = () => firebaseConfig ? firebaseStore(firebaseConfig) : demoStore();

// ---------- お試しモード ----------

function demoStore() {
  const KEY = 'sc-result-demo';
  let db, tellIndex = () => {}, tellDoc = () => {};
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { /* 保存できない環境では毎回見本から始める */ }
  if (!db) {
    const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.toLocaleDateString('sv-SE'); };
    db = { mihon: sample(d(-1), d(0)) };
  }
  const copy = x => JSON.parse(JSON.stringify(x));
  const index = () => Object.fromEntries(Object.entries(db).map(([id, t]) => [id, pick(t)]));
  const save = async () => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* 同上 */ }
    tellIndex(); tellDoc();
  };
  return {
    mode: 'demo',
    onAuth: cb => cb({ user: null, admin: true }),
    onIndex(cb) { tellIndex = () => cb(index()); tellIndex(); },
    onTournament(id, cb) {
      tellDoc = () => cb(db[id] ? copy(db[id]) : null, {});
      tellDoc();
      return () => { tellDoc = () => {}; };
    },
    create(id, data) { db[id] = copy(data); return save(); },
    update(id, patch) {
      for (const [path, v] of Object.entries(patch)) {
        const keys = path.split('.'), last = keys.pop();
        const at = keys.reduce((o, k) => o[k] ??= {}, db[id]);
        if (v === DEL) delete at[last]; else at[last] = copy(v);
      }
      return save();
    },
    remove(id) { delete db[id]; return save(); },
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

  return {
    mode: 'firebase',
    onAuth(cb) {
      A.onAuthStateChanged(auth, async user => {
        if (!user) return cb({ user: null, admin: false });
        let admin = false, error = null;
        try { await F.getDocFromServer(F.doc(db, 'meta', 'admin')); admin = true; }
        catch (e) { if (e.code !== 'permission-denied') error = e; }
        if (auth.currentUser === user) cb({ user, admin, error });
      });
    },
    login: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    logout: () => A.signOut(auth),
    onIndex(cb, fail) {
      F.onSnapshot(indexRef, s => {
        if (s.exists() || !s.metadata.fromCache) cb(s.data()?.items || {});
      }, fail);
    },
    onTournament(id, cb, fail) {
      return F.onSnapshot(ref(id), { includeMetadataChanges: true }, s => {
        if (!s.exists() && s.metadata.fromCache) return;
        cb(s.exists() ? s.data() : null, { pending: s.metadata.hasPendingWrites, offline: s.metadata.fromCache });
      }, fail);
    },
    create(id, data) {
      const b = F.writeBatch(db);
      b.set(ref(id), data);
      b.set(indexRef, { items: { [id]: pick(data) } }, { merge: true });
      return b.commit();
    },
    update(id, patch, info) {
      const p = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === DEL ? F.deleteField() : v]));
      const b = F.writeBatch(db);
      b.update(ref(id), p);
      if (info) b.set(indexRef, { items: { [id]: pick(info) } }, { merge: true });
      return b.commit();
    },
    remove(id) {
      const b = F.writeBatch(db);
      b.delete(ref(id));
      b.set(indexRef, { items: { [id]: F.deleteField() } }, { merge: true });
      return b.commit();
    },
  };
}
