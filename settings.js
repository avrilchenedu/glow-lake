// =====================================================================
//  settings.js ── 遊戲設定（控制頁的「⚙️ 遊戲設定」卡片）
//
//  設定存在 rooms/{房號}/meta/settings，主畫面、手機、控制頁都會即時讀到。
//  勾選「以後新房間也用這組設定」時，會另外存在這台電腦的瀏覽器裡（localStorage），
//  之後在這台電腦開新房間就會直接套用。
// =====================================================================
import { DEFAULTS } from './config.js';
import { h } from './common.js';

const STORE_KEY = 'lk_defaults';

// 可以調整倒數的階段（依遊戲順序）
export const TIMER_PHASES = [
  ['lobby', '報到'], ['anomaly', '異常發表'], ['write', '撰寫保護帶'], ['present', '論文發表'],
  ['qa', '論壇問答'], ['review', '同儕審查'], ['lab', '實驗室'],
  ['verdict', '判決與年會表決'], ['reveal', '事後之明'], ['discuss', '討論'],
];
const ODDS_ROWS = [['match', '✅ 符合真相'], ['mismatch', '❌ 不符合'], ['irrelevant', '➖ 無關']];
const ODDS_COLS = [['success', '成功'], ['fail', '失敗'], ['unsure', '不確定']];

// 把（可能只有一部分的）設定補齊成完整的一份
export function complete(s = {}) {
  const odds = {};
  for (const [k] of ODDS_ROWS) odds[k] = { ...DEFAULTS.labOdds[k], ...(s.labOdds?.[k] || {}) };
  return { ...DEFAULTS, ...s, timers: { ...DEFAULTS.timers, ...(s.timers || {}) }, labOdds: odds };
}

// 這台電腦存的「新房間預設值」
export function hostDefaults() {
  try { return complete(JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); } catch { return complete(); }
}
function saveHostDefaults(s) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* 無痕模式存不了，沒關係 */ }
}
export function clearHostDefaults() {
  try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
}

// ── 表單 ─────────────────────────────────────────────
const num = (name, value, { min, max, step = 1, suffix = '' } = {}) =>
  h('label', { class: 'set-field' },
    h('input', { type: 'number', name, value, min, max, step, inputmode: 'decimal' }),
    suffix ? h('span', {}, suffix) : '');

// 產生表單（current = 目前房間的設定）。onSave(newSettings, alsoDefault) 由控制頁提供。
export function settingsForm(current, onSave, { locked = {} } = {}) {
  const s = complete(current);
  const form = h('form', { class: 'set-form' });

  const timerRows = TIMER_PHASES.map(([k, label]) => h('div', { class: 'set-row' },
    h('span', {}, label),
    num(`t_${k}`, Math.round((s.timers[k] || 0) / 6) / 10, { min: 0, max: 30, step: 0.5, suffix: '分鐘' })));

  const oddsTable = h('table', { class: 'set-odds' },
    h('tr', {}, h('th', {}, ''), ...ODDS_COLS.map(([, l]) => h('th', {}, l)), h('th', {}, '合計')),
    ...ODDS_ROWS.map(([row, label]) => {
      const sum = h('td', { class: 'set-sum', 'data-row': row });
      return h('tr', {}, h('th', {}, label),
        ...ODDS_COLS.map(([col]) => h('td', {}, h('input', { type: 'number', name: `o_${row}_${col}`, value: s.labOdds[row][col], min: 0, max: 100, step: 5 }))),
        sum);
    }));

  const msg = h('p', { class: 'set-msg' });
  const alsoDefault = h('input', { type: 'checkbox', name: 'alsoDefault' });

  form.append(
    h('h3', {}, '⏱ 每個階段的倒數'),
    h('p', { class: 'set-hint' }, '填 0 = 這個階段不倒數，等你按「下一階段」。改了之後，從下一個階段開始生效。'),
    h('div', { class: 'set-grid' }, ...timerRows),

    h('h3', {}, '🎲 遊戲規則'),
    h('div', { class: 'set-grid' },
      h('div', { class: 'set-row' }, h('span', {}, '開局經費'),
        num('startingFunds', s.startingFunds, { min: 0, max: 10, suffix: '💰' })),
      h('div', { class: 'set-row' }, h('span', {}, '每回合主席點幾題'),
        num('questionsPerRound', s.questionsPerRound, { min: 1, max: 4, suffix: '題' })),
      h('div', { class: 'set-row' }, h('span', {}, '假說字數上限'),
        num('hypothesisMaxChars', s.hypothesisMaxChars, { min: 30, max: 200, step: 10, suffix: '字' }))),
    locked.funds ? h('p', { class: 'set-hint' }, '※ 遊戲已經開始，改「開局經費」要按「重置房間」後才會生效。') : '',

    h('h3', {}, '🧪 實驗機率（%，每一列要加起來 100）'),
    oddsTable,

    h('label', { class: 'set-check' }, alsoDefault, ' 以後在這台電腦開新房間，也用這組設定'),
    h('div', { class: 'btns' },
      h('button', { type: 'submit', class: 'btn primary' }, '💾 儲存設定'),
      h('button', { type: 'button', class: 'btn', onclick: () => fill(complete(DEFAULTS)) }, '↺ 填回原始預設值')),
    msg);

  const read = () => {
    const v = (n) => Number(form.elements[n].value);
    const timers = {};
    for (const [k] of TIMER_PHASES) timers[k] = Math.round(v(`t_${k}`) * 60);
    const labOdds = {};
    for (const [row] of ODDS_ROWS) {
      labOdds[row] = {};
      for (const [col] of ODDS_COLS) labOdds[row][col] = v(`o_${row}_${col}`);
    }
    return {
      timers, labOdds,
      startingFunds: v('startingFunds'),
      questionsPerRound: v('questionsPerRound'),
      hypothesisMaxChars: v('hypothesisMaxChars'),
    };
  };
  function fill(x) {
    for (const [k] of TIMER_PHASES) form.elements[`t_${k}`].value = Math.round((x.timers[k] || 0) / 6) / 10;
    for (const [row] of ODDS_ROWS) for (const [col] of ODDS_COLS) form.elements[`o_${row}_${col}`].value = x.labOdds[row][col];
    for (const n of ['startingFunds', 'questionsPerRound', 'hypothesisMaxChars']) form.elements[n].value = x[n];
    check();
  }
  // 檢查數字：每列機率要等於 100，其他要在範圍內
  function check() {
    const x = read();
    let ok = true;
    for (const [row] of ODDS_ROWS) {
      const sum = ODDS_COLS.reduce((a, [col]) => a + (x.labOdds[row][col] || 0), 0);
      const cell = form.querySelector(`[data-row="${row}"]`);
      cell.textContent = sum;
      cell.classList.toggle('bad', sum !== 100);
      if (sum !== 100) ok = false;
    }
    for (const el of form.querySelectorAll('input[type=number]')) {
      const bad = el.value === '' || !Number.isFinite(Number(el.value)) || Number(el.value) < Number(el.min) || Number(el.value) > Number(el.max);
      el.classList.toggle('bad', bad);
      if (bad) ok = false;
    }
    msg.textContent = ok ? '' : '⚠️ 有紅色的欄位要修正（機率每列要加起來 100）。';
    msg.className = 'set-msg' + (ok ? '' : ' bad');
    return ok;
  }
  form.addEventListener('input', check);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!check()) return;
    const x = read();
    msg.textContent = '儲存中…';
    try {
      await onSave(x);
      if (alsoDefault.checked) saveHostDefaults(complete({ ...current, ...x }));
      msg.textContent = '✅ 已儲存' + (alsoDefault.checked ? '（也設成這台電腦的新房間預設）' : '');
      msg.className = 'set-msg ok';
    } catch (err) {
      msg.textContent = '儲存失敗：' + (err.code || err.message);
      msg.className = 'set-msg bad';
    }
  });
  check();
  return form;
}
