// =====================================================================
//  ending.js ── 結局：判決（計分）、年會表決、不一致標示、揭曉真相、回顧
//
//  年會表決放在 rooms/{房號}/assembly/{投票的組}：
//    votes:  { B: 'keep' | 'drop', C: ..., D: ... }   對其他三組的綱領投票
//    choice: 'stay' 或 'A'～'D'                       自己保留綱領，或轉投哪一組
//    reason: 一句理由                                  at: 送出時間
//
//  真相放在 rooms/{房號}/reveal：只有控制頁（讀得到 truth.js）按「揭曉」才會寫進去，
//  主畫面和手機在那之前都拿不到真相。
// =====================================================================
import { r, get, set, update, serverTimestamp } from './firebase.js';
import { L, TEAM_IDS } from './common.js';
import { ASSEMBLY } from './content.js';

export const ASSEMBLY_REASON_MAX = 40;

// ── 計分判決：星星比補丁多 → 進步的；比較少 → 退化的；一樣 → 待觀察 ──
export const STATUS = {
  progressive: { icon: '📈', label: L('進步的綱領', 'Progressive') },
  degenerating: { icon: '📉', label: L('退化的綱領', 'Degenerating') },
  watch: { icon: '👀', label: L('待觀察（星星＝補丁）', 'Too close to call') },
  abandoned: { icon: '🏳️', label: L('已放棄綱領', 'Abandoned') },
};
export function scoreStatus(tm = {}) {
  if (tm.abandoned) return 'abandoned';
  const s = tm.stars || 0;
  const p = tm.patches || 0;
  return s > p ? 'progressive' : s < p ? 'degenerating' : 'watch';
}

// 同儕審查被判「進步」「特設」「改硬核」各幾次（所有回合加總）
export function reviewCounts(rounds = {}, id) {
  const c = { progressive: 0, adhoc: 0, core: 0 };
  for (const rd of Object.values(rounds || {})) {
    const v = rd?.verdicts?.[id];
    if (v && c[v.result] != null) c[v.result]++;
  }
  return c;
}

// ── 年會表決的結果 ──
export const VOTE = {
  keep: { icon: '👍', label: ASSEMBLY.keep },
  drop: { icon: '👎', label: ASSEMBLY.drop },
  tie: { icon: '⚖️', label: L('平手', 'Tied') },
  none: { icon: '…', label: L('還沒有票', 'No votes yet') },
};
export function voteTally(assembly = {}, id) {
  let keep = 0;
  let drop = 0;
  for (const [voter, a] of Object.entries(assembly || {})) {
    if (voter === id) continue;
    const v = a?.votes?.[id];
    if (v === 'keep') keep++;
    if (v === 'drop') drop++;
  }
  const result = keep + drop === 0 ? 'none' : keep > drop ? 'keep' : drop > keep ? 'drop' : 'tie';
  return { keep, drop, result };
}

// 表決和計分不一致：計分「進步」卻被投「淘汰」，或計分「退化」卻被投「保留」
export function isMismatch(status, vote) {
  return (status === 'progressive' && vote === 'drop') || (status === 'degenerating' && vote === 'keep');
}

// 每一組的總結（判決畫面、回顧、閉幕都會用）
export function summary(teams = {}, rounds = {}, assembly = {}) {
  return TEAM_IDS.map((id) => {
    const tm = teams[id] || {};
    const status = scoreStatus(tm);
    const vote = voteTally(assembly, id);
    return { id, tm, status, vote, reviews: reviewCounts(rounds, id), mismatch: isMismatch(status, vote.result), choice: assembly?.[id] || null };
  });
}
export const votedCount = (assembly = {}) => TEAM_IDS.filter((id) => assembly?.[id]?.at).length;

// ── 學生手機：送出表決 ──
export function submitAssembly(code, team, { votes, choice, reason }) {
  return set(r(`rooms/${code}/assembly/${team}`), { votes, choice, reason, at: serverTimestamp() });
}
export function withdrawAssembly(code, team) {
  return set(r(`rooms/${code}/assembly/${team}`), null);
}
// 表單是否填完整
export function assemblyComplete(team, { votes = {}, choice, reason = '' }) {
  const others = TEAM_IDS.filter((id) => id !== team);
  return others.every((id) => votes[id] === 'keep' || votes[id] === 'drop') && !!choice && reason.trim().length > 0;
}

// ── 控制頁：揭曉真相（把 truth.js 的內容送上主畫面） ──
export function publishReveal(code, truth, teamTruth) {
  return set(r(`rooms/${code}/reveal`), { truth, teams: teamTruth, at: serverTimestamp() });
}
export function hideReveal(code) {
  return set(r(`rooms/${code}/reveal`), null);
}

// ── 討論：顯示更多題目（主畫面和控制頁同步） ──
export function setDiscussMore(code, on) {
  return update(r(`rooms/${code}/state`), { more: on ? true : null });
}

// ── 回顧用：某回合問某組、讚數最多的問題 ──
export function topQuestion(questions = {}, to) {
  return Object.values(questions || {})
    .filter((q) => q.to === to)
    .sort((a, b) => Object.keys(b.votes || {}).length - Object.keys(a.votes || {}).length || (a.at || 0) - (b.at || 0))[0] || null;
}

// ── 假資料（測試用）：每組都投票 ──
const FAKE_REASONS = [
  'Our core still explains Fact 1 best.',
  'Their predictions keep coming true.',
  'We trust the hot-spring data more now.',
  'Too many patches. Time to move on.',
];
export async function fakeAssembly(code) {
  const teams = (await get(r(`rooms/${code}/teams`))).val() || {};
  const patch = {};
  TEAM_IDS.forEach((id, i) => {
    const votes = {};
    for (const o of TEAM_IDS) if (o !== id) votes[o] = (teams[o]?.stars || 0) >= (teams[o]?.patches || 0) || Math.random() < 0.3 ? 'keep' : 'drop';
    const switchTo = TEAM_IDS.find((o) => o !== id && (teams[o]?.stars || 0) > (teams[id]?.stars || 0));
    const choice = teams[id]?.abandoned || (switchTo && i % 2) ? (switchTo || TEAM_IDS.find((o) => o !== id)) : 'stay';
    patch[id] = { votes, choice, reason: FAKE_REASONS[i], at: Date.now() + i };
  });
  await update(r(`rooms/${code}/assembly`), patch);
}
