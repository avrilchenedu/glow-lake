// =====================================================================
//  review.js ── 同儕審查：投票、計票、判定、主席裁決／覆寫、改硬核流程
//
//  資料放在 rooms/{房號}/rounds/{回合}/ 底下：
//    reviews/{被審的組}/{投票的組} = { core, prediction, testable, reason, at }
//        core／prediction／testable 是 'yes' 或 'no'；第 2 題選 no 時 testable 是 null
//    overrides/{組} = 'progressive' | 'adhoc' | 'core'   主席的裁決或覆寫
//    verdicts/{組}  = { result, by: 'votes' | 'chair' }  審查階段結束時寫入的正式結果
//    revisions/{組} = { action: 'revise' | 'abandon', text, at }  改硬核的組在實驗室階段的選擇
// =====================================================================
import { r, get, set, update, runTransaction, serverTimestamp } from './firebase.js';
import { REVIEW_QUESTIONS } from './content.js';
import { TEAM_IDS } from './common.js';

export const REASON_MAX = 20;

// 判定結果的名稱
export const RESULTS = {
  progressive: { icon: '🌱', label: { zh: '進步的修改', en: 'Progressive' } },
  adhoc: { icon: '🩹', label: { zh: '特設（記 1 個補丁）', en: 'Ad hoc (1 patch)' } },
  core: { icon: '🔥', label: { zh: '改動了硬核', en: 'Changed the hard core' } },
  tie: { icon: '⚖️', label: { zh: '平手，請主席裁決', en: 'Tied: the chair decides' } },
  none: { icon: '…', label: { zh: '還沒有人審查', en: 'No reviews yet' } },
  revised: { icon: '✏️', label: { zh: '已修改假說', en: 'Hypothesis revised' } },
  abandoned: { icon: '🏳️', label: { zh: '放棄綱領', en: 'Programme abandoned' } },
};

// 要被審查的稿件：有交輔助假說的組，以及寫延伸預測的組（沒交、跳過的不審）
export function reviewTargets(papers = {}) {
  return TEAM_IDS.filter((id) => {
    const p = papers[id];
    return p && p.status === 'submitted' && (p.kind === 'belt' || p.kind === 'extension');
  });
}

// 某一票是不是勾了「特設相關」的選項（這時必須寫理由）
export function needsReason(v = {}) {
  return REVIEW_QUESTIONS.some((q) => v[q.key] && v[q.key] === q.adHocAnswer);
}
// 某一票是不是填完整了
export function voteComplete(v = {}) {
  if (!v.core || !v.prediction) return false;
  if (v.prediction === 'yes' && !v.testable) return false;
  if (needsReason(v) && !(v.reason || '').trim()) return false;
  return true;
}

// ── 計票 ──
// 回傳每一題的票數，以及依多數決算出的結果
export function tally(votes = {}) {
  const list = Object.values(votes);
  const count = {};
  for (const q of REVIEW_QUESTIONS) {
    count[q.key] = { yes: 0, no: 0 };
    for (const v of list) if (v[q.key] === 'yes' || v[q.key] === 'no') count[q.key][v[q.key]]++;
  }
  const n = list.length;
  const reasons = list.map((v) => (v.reason || '').trim()).filter(Boolean);
  const out = (result, tieOn = null) => ({ n, count, reasons, result, tieOn });

  if (!n) return out('none');
  const c = count.core, p = count.prediction, t = count.testable;
  if (c.yes > c.no) return out('core');
  if (c.yes === c.no) return out('tie', 'core');
  if (p.no > p.yes) return out('adhoc');
  if (p.no === p.yes) return out('tie', 'prediction');
  if (t.no > t.yes) return out('adhoc');
  if (t.no === t.yes && t.no > 0) return out('tie', 'testable');
  return out('progressive');
}

// 最後結果：主席的覆寫優先；否則看投票（平手或沒人投 → null，需要主席裁決）
export function finalResult(round, id) {
  const o = round?.overrides?.[id];
  if (o) return { result: o, by: 'chair' };
  const t = tally(round?.reviews?.[id]);
  if (t.result === 'tie' || t.result === 'none') return null;
  return { result: t.result, by: 'votes' };
}

// ── 學生投票 ──
export function submitReview(code, round, target, voter, vote) {
  return set(r(`rooms/${code}/rounds/${round}/reviews/${target}/${voter}`), { ...vote, at: serverTimestamp() });
}

// ── 主席：裁決平手／覆寫 ──
// 審查已經結束（已經有正式結果）時，覆寫會立刻改正式結果和補丁數
export async function setOverride(code, round, id, result) {
  await set(r(`rooms/${code}/rounds/${round}/overrides/${id}`), result || null);
  const verdict = (await get(r(`rooms/${code}/rounds/${round}/verdicts/${id}`))).val();
  if (!verdict) return;
  const data = (await get(r(`rooms/${code}/rounds/${round}`))).val() || {};
  const f = finalResult(data, id);
  if (f) await applyVerdict(code, round, id, f);
}

// 寫入正式結果，並調整補丁數（特設 +1；從特設改成別的就 -1）
export async function applyVerdict(code, round, id, { result, by }) {
  const vRef = r(`rooms/${code}/rounds/${round}/verdicts/${id}`);
  const old = (await get(vRef)).val();
  const delta = (result === 'adhoc' ? 1 : 0) - (old && old.result === 'adhoc' ? 1 : 0);
  await set(vRef, { result, by });
  if (delta) await runTransaction(r(`rooms/${code}/teams/${id}/patches`), (n) => Math.max(0, (n || 0) + delta));
}

// 審查階段結束：每一組都要有結果；有平手沒裁決就擋下來
export async function closeReview(code, round) {
  const data = (await get(r(`rooms/${code}/rounds/${round}`))).val() || {};
  const targets = reviewTargets(data.papers);
  const pending = targets.filter((id) => !finalResult(data, id));
  if (pending.length) {
    throw new Error(`還有 ${pending.join('、')} 組平手或沒有人審查，請先在控制頁裁決。\nTied or unreviewed: ${pending.join(', ')}. The chair must decide first.`);
  }
  for (const id of targets) await applyVerdict(code, round, id, finalResult(data, id));
}

// ── 改動硬核的組：1 分鐘內修改，或宣布放棄綱領（和實驗室階段同時進行） ──
export async function reviseHypothesis(code, round, id, text) {
  await set(r(`rooms/${code}/rounds/${round}/revisions/${id}`), { action: 'revise', text, at: serverTimestamp() });
}
export async function abandonProgramme(code, round, id) {
  await set(r(`rooms/${code}/rounds/${round}/revisions/${id}`), { action: 'abandon', at: serverTimestamp() });
  await update(r(`rooms/${code}/teams/${id}`), { abandoned: round });
}

// ── 假資料（測試用）：每組替其他組投票 ──
const FAKE_REASONS = ['Nothing new', 'Only explains the past', 'Too vague to test', 'Changes the hard core', 'Just a patch'];
export async function fakeReviews(code, round, papers = {}, existing = {}) {
  const targets = reviewTargets(papers);
  const patch = {};
  for (const target of targets) {
    const p = papers[target];
    for (const voter of TEAM_IDS) {
      if (voter === target || existing[target]?.[voter] || Math.random() < 0.1) continue;
      const hasPred = !!p.prediction;
      const v = {
        core: Math.random() < 0.15 ? 'yes' : 'no',
        prediction: hasPred ? (Math.random() < 0.85 ? 'yes' : 'no') : (Math.random() < 0.2 ? 'yes' : 'no'),
      };
      v.testable = v.prediction === 'yes' ? (Math.random() < 0.75 ? 'yes' : 'no') : null;
      v.reason = needsReason(v) ? FAKE_REASONS[Math.floor(Math.random() * FAKE_REASONS.length)] : '';
      v.at = Date.now();
      patch[`${target}/${voter}`] = v;
    }
  }
  await update(r(`rooms/${code}/rounds/${round}/reviews`), patch);
}
