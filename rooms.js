// =====================================================================
//  rooms.js ── 房間：建立、主持人身分、報到、在線狀態
// =====================================================================
import { r, ready, get, set, update, push, onValue, onDisconnect, serverTimestamp } from './firebase.js';
import { hostDefaults } from './settings.js';
import { TEAM_IDS } from './common.js';
import { makePlan } from './phases.js';

// 房號用的字母：拿掉容易看錯的 0/O、1/I
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rand = (n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => ALPHA[x % ALPHA.length]).join('');

// localStorage 有時候會被瀏覽器擋住，所以包一層保護
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 忽略 */ } },
};

// 建立新房間：拿到房號，並讓這台裝置成為主持人
export async function createRoom() {
  const uid = await ready;
  let code;
  for (let i = 0; i < 20; i++) {
    code = rand(4);
    if (!(await get(r(`rooms/${code}/meta`))).exists()) break;
  }
  const settings = hostDefaults(); // 原始預設值，或這台電腦存的「新房間預設」
  const key = rand(16); // 主持人鑰匙：拿到它的裝置才能控制遊戲

  await set(r(`hostKeys/${code}`), key);
  const teams = {};
  for (const id of TEAM_IDS) {
    teams[id] = { joined: false, name: '', funds: settings.startingFunds, stars: 0, patches: 0 };
  }
  await set(r(`rooms/${code}`), {
    meta: { createdAt: serverTimestamp(), settings },
    hosts: { [uid]: key },
    state: { phase: 'lobby', round: 0 },
    plan: makePlan(settings.rounds),
    teams,
  });
  store.set(`lk_hostkey_${code}`, key);
  return { code, key };
}

// 這台裝置是不是主持人？（網址或本機有鑰匙，就登記成主持人）
export async function ensureHost(code) {
  const uid = await ready;
  const key = new URLSearchParams(location.search).get('key') || store.get(`lk_hostkey_${code}`);
  if (key) {
    try {
      await set(r(`rooms/${code}/hosts/${uid}`), key);
      store.set(`lk_hostkey_${code}`, key);
      return key;
    } catch { return null; }
  }
  return null;
}

export async function roomExists(code) {
  await ready;
  return (await get(r(`rooms/${code}/meta`))).exists();
}

// 研究室報到（或修改名稱）
export function joinTeam(code, team, name) {
  return update(r(`rooms/${code}/teams/${team}`), { joined: true, name, joinedAt: serverTimestamp() });
}

// 在線狀態：手機連著網路時登記，斷線時 Firebase 會自動刪掉
export function trackPresence(code, team) {
  onValue(r('.info/connected'), (s) => {
    if (!s.val()) return;
    const p = push(r(`rooms/${code}/presence/${team}`));
    onDisconnect(p).remove();
    set(p, true);
  });
}

// 給學生掃的網址
export function teamUrl(code, team) {
  return new URL(`team.html?room=${code}&team=${team}`, location.href).href;
}
export function joinUrl(code) {
  return new URL(`index.html?room=${code}`, location.href).href;
}
export function controlUrl(code, key) {
  return new URL(`control.html?room=${code}&key=${key}`, location.href).href;
}

// 產生 QR Code（SVG 圖），需要頁面先載入 qrcode-generator 套件
export function qrSvg(text) {
  const q = window.qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}
