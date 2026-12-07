// =====================================================================
//  common.js ── 各頁面共用的小工具（含中英對照）
// =====================================================================
import { TEAMS, GAME } from './content.js';

export const TEAM_IDS = ['A', 'B', 'C', 'D'];

// ── 中英對照 ─────────────────────────────────────────────
// 雙語文字的格式是 { zh: '中文', en: 'English' }
export const L = (zh, en) => ({ zh, en });
export const isBi = (v) => !!v && typeof v === 'object' && !(v instanceof Node) && 'zh' in v;
export const zh = (v) => (isBi(v) ? v.zh : (v ?? ''));
export const en = (v) => (isBi(v) ? v.en : (v ?? ''));
// 介面語言：'en'＝只顯示英文（主畫面、學生手機、首頁）；'bi'＝中英對照（主持人控制頁）
let LANG = 'en';
export const setLang = (mode) => { LANG = mode; };

// 純文字版（給 alert、title 等只能放一行字的地方）
export const txt = (v) => (isBi(v) ? (LANG === 'en' ? (v.en || v.zh) : (v.en ? `${v.en} / ${v.zh}` : v.zh)) : (v ?? ''));

// 變成畫面元素：只顯示英文（LANG='en'），或英文在上、中文在下（LANG='bi'）；inline: true 時排成同一行
export function bi(v, { inline = false } = {}) {
  if (!isBi(v)) return document.createTextNode(v ?? '');
  const w = document.createElement('span');
  w.className = inline ? 'bi bi-inline' : 'bi';
  const add = (cls, lang, t) => { const s = document.createElement('span'); s.className = cls; s.lang = lang; s.textContent = t; w.append(s); };
  if (v.en && LANG === 'en') {
    // 只顯示英文；中文開頭的表情符號（例如 ⚠️ 📢）搬到英文前面
    const m = (v.zh || '').match(/^((?:\p{Extended_Pictographic}|[\uFE0F\u200D])+\s*)/u);
    add('bi-main', 'en', m && !v.en.startsWith(m[1].trim()) ? m[1] + v.en : v.en);
  }
  else if (v.en) {
    // 中文開頭的表情符號（例如 ⚠️ 📢）搬到英文前面，讓它跟著主要文字
    let z = v.zh, e = v.en;
    const m = z.match(/^((?:\p{Extended_Pictographic}|[️‍])+\s*)/u);
    if (m && !e.startsWith(m[1].trim())) { e = m[1] + e; z = z.slice(m[1].length); }
    add('bi-main', 'en', e); add('bi-sub', 'zh-Hant', z);
  }
  else add('bi-main', 'zh-Hant', v.zh);
  return w;
}

// 找元素
export const $ = (sel, root = document) => root.querySelector(sel);

// 建立元素：h('div', { class: 'x' }, '文字', 雙語文字, 子元素...)
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    if (isBi(c)) el.append(bi(c));
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// 讀網址參數，例如 team.html?room=K7Q2&team=A
export const param = (name) => new URLSearchParams(location.search).get(name);

// 把台詞裡的 {代號} 換成即時資料。台詞和資料都可以是雙語。
export function fill(template, data = {}) {
  const all = { conference: GAME.conference, ...data };
  const one = (str, lang) => (str || '').replace(/\{(\w+)\}/g, (m, key) => {
    const v = all[key];
    if (v == null) return '…';
    return isBi(v) ? v[lang] : String(v);
  });
  if (isBi(template)) return { zh: one(template.zh, 'zh'), en: one(template.en, 'en') };
  return one(template, 'zh');
}

// 組名：例如「A 組 生物發光研究室 / Team A Bioluminescence Lab」
export function teamLabel(id, customName) {
  const t = TEAMS[id];
  return {
    zh: `${id} 組 ${customName || t.lab.zh}`,
    en: `Team ${id}${customName ? ` “${customName}”` : ` ${t.lab.en}`}`,
  };
}
// 多組名字串在一起：「A 組、C 組」
export function teamList(ids = []) {
  return { zh: ids.map((id) => `${id} 組`).join('、'), en: ids.map((id) => `Team ${id}`).join(', ') };
}

// 秒數 → 「1:05」
export function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

// 各階段的名稱
export const PHASE_LABELS = {
  intro: L('遊戲說明', 'How to Play'),
  lobby: L('報到中', 'Check-in'),
  anomaly: L('異常發表', 'New Finding'),
  write: L('撰寫保護帶', 'Writing the Belt'),
  present: L('論文發表', 'Paper Session'),
  qa: L('論壇問答', 'Open Q&A'),
  review: L('同儕審查', 'Peer Review'),
  lab: L('實驗室', 'The Lab'),
  verdict: L('判決與年會表決', 'Verdict & General Vote'),
  reveal: L('事後之明', 'Hindsight'),
  discuss: L('討論與 Q&A', 'Discussion'),
  end: L('閉幕', 'Closing'),
};

// 各階段的圖示
export const PHASE_ICONS = {
  intro: '📖', lobby: '🪪', anomaly: '📢', write: '✍️', present: '🎤', qa: '💬', review: '🔍',
  lab: '🧪', verdict: '🗳️', reveal: '🌌', discuss: '💭', end: '🎉',
};

// 「第 1 / 2 回合 / Round 1 of 2」
export const roundLabel = (n, total) => L(`第 ${n} / ${total} 回合`, `Round ${n} of ${total}`);

// 倒數顯示：null → 不顯示；0 → 時間到
export function fmtLeft(sec) {
  if (sec == null) return '';
  if (sec <= 0) return 'Time\'s up';
  return fmtTime(sec);
}

// 把組別顏色設成 CSS 變數，給樣式使用
export function teamVars(id) {
  return `--team:${TEAMS[id].color}`;
}
