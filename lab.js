// =====================================================================
//  lab.js ── 實驗室：花經費送驗、主持人判定、擲骰、計分
//
//  資料放在 rooms/{房號}/rounds/{回合}/lab/{組}：
//    { status: 'requested' | 'rolled' | 'cancelled', outcome: 'success' | 'fail' | 'unsure', at, rolledAt }
//
//  ⚠️ 主持人按的「符合／不符合／無關」只在主持人的裝置上用來擲骰，
//     不會寫進資料庫；資料庫只會記錄擲出來的結果（outcome）。
// =====================================================================
import { r, get, set, update, runTransaction, serverTimestamp } from './firebase.js';
import { TEAM_IDS } from './common.js';
import { DEFAULTS } from './config.js';

export const OUTCOMES = {
  success: { icon: '✓', emoji: '⭐', label: { zh: '預測成立！得到 1 顆星', en: 'Confirmed! +1 star' }, short: { zh: '成立', en: 'Confirmed' } },
  fail: { icon: '✗', emoji: '💥', label: { zh: '預測被否證，經費沒了', en: 'Refuted. The grant is lost.' }, short: { zh: '被否證', en: 'Refuted' } },
  unsure: { icon: '?', emoji: '🌫️', label: { zh: '結果不確定，取回 1 枚經費', en: 'Inconclusive. 1 grant returned.' }, short: { zh: '不確定', en: 'Inconclusive' } },
};

// 要送驗的內容：有新預測就驗預測，沒有就驗假說本身
export const testText = (p = {}) => p.prediction || p.text || '';

// 可以送實驗室的組：審查結果是「進步的修改」，而且沒有改寫或放棄
export function labEligible(round = {}) {
  return TEAM_IDS.filter((id) => round.verdicts?.[id]?.result === 'progressive' && !round.revisions?.[id]);
}

// ── 學生：花 1 枚經費送驗 ──
export async function requestLab(code, round, team) {
  const res = await runTransaction(r(`rooms/${code}/teams/${team}/funds`), (n) => {
    if (n === null) return null;   // 還沒讀到資料：先不改，Firebase 會用最新資料重跑
    if (n < 1) return;             // 沒錢：取消交易
    return n - 1;
  });
  if (!res.committed || res.snapshot.val() === null) throw new Error('Not enough grants');
  await set(r(`rooms/${code}/rounds/${round}/lab/${team}`), { status: 'requested', at: serverTimestamp() });
}
// 還沒擲骰前可以取消，經費退回
export async function cancelLab(code, round, team) {
  const cur = (await get(r(`rooms/${code}/rounds/${round}/lab/${team}`))).val();
  if (!cur || cur.status !== 'requested') return;
  await set(r(`rooms/${code}/rounds/${round}/lab/${team}`), null);
  await runTransaction(r(`rooms/${code}/teams/${team}/funds`), (n) => (n || 0) + 1);
}

// ── 主持人：依判定擲骰（判定只在這台裝置上用） ──
export function rollOutcome(judgement, odds = DEFAULTS.labOdds) {
  const o = odds[judgement] || DEFAULTS.labOdds[judgement];
  const x = Math.random() * 100;
  if (x < o.success) return 'success';
  if (x < o.success + o.fail) return 'fail';
  return 'unsure';
}
export async function runExperiment(code, round, team, judgement, odds) {
  const cur = (await get(r(`rooms/${code}/rounds/${round}/lab/${team}`))).val();
  if (!cur || cur.status !== 'requested') throw new Error('這組沒有在等待實驗');
  const outcome = rollOutcome(judgement, odds);
  await update(r(`rooms/${code}/rounds/${round}/lab/${team}`), { status: 'rolled', outcome, rolledAt: serverTimestamp() });
  if (outcome === 'success') await runTransaction(r(`rooms/${code}/teams/${team}/stars`), (n) => (n || 0) + 1);
  if (outcome === 'unsure') await runTransaction(r(`rooms/${code}/teams/${team}/funds`), (n) => (n || 0) + 1);
  return outcome;
}

// ── 實驗室時間到：還在排隊沒擲骰的，經費退回 ──
export async function closeLab(code, round) {
  const lab = (await get(r(`rooms/${code}/rounds/${round}/lab`))).val() || {};
  for (const [team, e] of Object.entries(lab)) {
    if (e.status !== 'requested') continue;
    await set(r(`rooms/${code}/rounds/${round}/lab/${team}/status`), 'cancelled');
    await runTransaction(r(`rooms/${code}/teams/${team}/funds`), (n) => (n || 0) + 1);
  }
}

// ── 假資料：可以送驗的組都送驗 ──
export async function fakeLab(code, round) {
  const data = (await get(r(`rooms/${code}/rounds/${round}`))).val() || {};
  for (const team of labEligible(data)) {
    if (data.lab?.[team]) continue;
    try { await requestLab(code, round, team); } catch { /* 沒經費就略過 */ }
  }
}
