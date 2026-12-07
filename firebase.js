// =====================================================================
//  firebase.js ── 連上 Firebase（資料庫＋匿名登入）
// ---------------------------------------------------------------------
//  其他檔案只要 import 這裡的東西，就能讀寫共用的「網路筆記本」。
// =====================================================================
import { FIREBASE_CONFIG, FIREBASE_SDK_VERSION as V } from './config.js';

const base = `https://www.gstatic.com/firebasejs/${V}`;
const [appMod, authMod, dbMod] = await Promise.all([
  import(`${base}/firebase-app.js`),
  import(`${base}/firebase-auth.js`),
  import(`${base}/firebase-database.js`),
]);

export const app = appMod.initializeApp(FIREBASE_CONFIG);
export const auth = authMod.getAuth(app);
export const db = dbMod.getDatabase(app);

export const {
  ref, get, set, update, remove, push, onValue, onDisconnect,
  serverTimestamp, runTransaction,
} = dbMod;

// 匿名登入：每個瀏覽器會拿到一個固定代號（uid），重新整理也不會變
export const ready = (async () => {
  await auth.authStateReady();
  if (!auth.currentUser) await authMod.signInAnonymously(auth);
  return auth.currentUser.uid;
})();

// 小工具：用路徑字串取得位置，例如 r('rooms/K7Q2/state')
export const r = (path) => ref(db, path);

// 監看某個位置，資料一變就呼叫 cb(新資料)
export function watch(path, cb) {
  return onValue(r(path), (snap) => cb(snap.val()));
}

// 伺服器時間和本機時間的差（之後倒數計時用，讓每台裝置看到的秒數一致）
let offset = 0;
onValue(r('.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
export const serverNow = () => Date.now() + offset;
