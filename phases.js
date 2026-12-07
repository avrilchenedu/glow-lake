// =====================================================================
//  phases.js ── 每回合的遊戲邏輯：抽異常卡、投稿、發表順序、假資料
// =====================================================================
import { r, get, set, update, serverTimestamp } from './firebase.js';
import { CARDS } from './content.js';
import { TEAM_IDS } from './common.js';
import { fakeQA, pickedQuestions, answerQuestion } from './qa.js';
import { closeReview, fakeReviews } from './review.js';
import { closeLab, fakeLab } from './lab.js';

export const cardById = (id) => CARDS.find((c) => c.id === Number(id)) || null;

// ── 抽卡：聰明隨機 ─────────────────────────────────────────
// 規則：整場抽到的卡加起來，要讓每一組至少被打中一次；
// 如果抽到「全部打中」的卡（例如水壩），把它放在最後一回合當壓軸。
export function makePlan(rounds) {
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  let best = null;
  for (let i = 0; i < 500; i++) {
    const pick = shuffle(CARDS).slice(0, rounds);
    const covered = new Set(pick.flatMap((c) => c.hits));
    if (covered.size === TEAM_IDS.length) { best = pick; break; }
  }
  best = best || shuffle(CARDS).slice(0, rounds);
  const all = best.filter((c) => c.hits.length === TEAM_IDS.length);
  const rest = best.filter((c) => c.hits.length !== TEAM_IDS.length);
  return [...rest, ...all].map((c) => c.id);
}

export async function ensurePlan(code, rounds, force = false) {
  const cur = (await get(r(`rooms/${code}/plan`))).val();
  if (force || !Array.isArray(cur) || cur.length !== rounds) {
    await set(r(`rooms/${code}/plan`), makePlan(rounds));
  }
}

// 主持人指定某一回合的卡
export function setPlanCard(code, roundIndex, cardId) {
  return set(r(`rooms/${code}/plan/${roundIndex}`), Number(cardId));
}

// ── 投稿 ──────────────────────────────────────────────────
// 每組每回合一份「稿件」：
//   kind: 'belt'（被打中，寫輔助假說）／'extension'（沒被打中，寫延伸預測）／'skip'（跳過）
//   text: 輔助假說內容；prediction: 新預測（可空白）
//   status: 'submitted'（已投稿）／'missing'（時間到沒交）
export function submitPaper(code, round, team, paper) {
  return set(r(`rooms/${code}/rounds/${round}/papers/${team}`), { ...paper, status: 'submitted', at: serverTimestamp() });
}
export function unsubmitPaper(code, round, team) {
  return set(r(`rooms/${code}/rounds/${round}/papers/${team}`), null);
}
export function saveDraft(code, round, team, draft) {
  return set(r(`rooms/${code}/rounds/${round}/drafts/${team}`), draft);
}

// 發表順序：被打中的組先（A→D），再來是有寫延伸預測的組
export function presentOrder(papers = {}, card) {
  const hits = card ? card.hits : [];
  // 被打中的組（放棄綱領而跳過的組不發表）
  const first = TEAM_IDS.filter((id) => hits.includes(id) && !(papers[id] && papers[id].kind === 'skip'));
  const ext = TEAM_IDS.filter((id) => !hits.includes(id) && papers[id] && papers[id].kind === 'extension');
  return [...first, ...ext];
}

// 寫作狀態（主畫面用）
export function writeStatus(papers = {}, drafts = {}, id) {
  const p = papers[id];
  if (p && p.kind === 'skip') return { key: 'skip', label: '跳過' };
  if (p && p.status === 'submitted') return { key: 'done', label: '已投稿 ✓' };
  if (p && p.status === 'missing') return { key: 'missing', label: '未投稿' };
  const d = drafts[id];
  if (d && (d.text || d.prediction)) return { key: 'writing', label: '撰寫中…' };
  return { key: 'idle', label: '尚未開始' };
}

// ── 離開階段前的結算（「下一階段」會執行，「跳過」不會） ──
export const onExit = {
  // 撰寫時間到：有草稿就自動幫忙投稿；被打中卻什麼都沒寫的，記為「未投稿」
  async write({ code, state }) {
    const round = state.round;
    const [plan, data, teams] = await Promise.all([
      get(r(`rooms/${code}/plan`)).then((s) => s.val() || []),
      get(r(`rooms/${code}/rounds/${round}`)).then((s) => s.val() || {}),
      get(r(`rooms/${code}/teams`)).then((s) => s.val() || {}),
    ]);
    const card = cardById(plan[round - 1]);
    const papers = data.papers || {};
    const drafts = data.drafts || {};
    const patch = {};
    for (const id of TEAM_IDS) {
      if (papers[id]) continue;
      if (teams[id] && teams[id].abandoned) { patch[id] = { kind: 'skip', text: '', prediction: '', status: 'submitted', abandoned: true }; continue; }
      const hit = card && card.hits.includes(id);
      const d = drafts[id] || {};
      const text = (d.text || '').trim();
      const prediction = d.hasPrediction === false ? '' : (d.prediction || '').trim();
      if (hit && text) patch[id] = { kind: 'belt', text, prediction, status: 'submitted', auto: true };
      else if (!hit && prediction) patch[id] = { kind: 'extension', text: '', prediction, status: 'submitted', auto: true };
      else if (hit) patch[id] = { kind: 'belt', text: '', prediction: '', status: 'missing' };
    }
    if (Object.keys(patch).length) await update(r(`rooms/${code}/rounds/${round}/papers`), patch);
  },
  // 審查時間到：計票寫入正式結果（有平手沒裁決會擋下來）
  async review({ code, state }) {
    await closeReview(code, state.round);
  },
  // 實驗室時間到：還沒擲骰的退回經費
  async lab({ code, state }) {
    await closeLab(code, state.round);
  },
};

// ── 假資料（測試用） ───────────────────────────────────────
const FAKE_BELT = {
  A: { text: 'The organisms are too small for the school microscope to see.', prediction: 'A stronger microscope will show tiny organisms in the night water.' },
  B: { text: 'Lumenite only dissolves and glows when the water is warm enough.', prediction: 'Water near the hot spring has more lumenite than the middle of the lake.' },
  C: { text: 'The lakebed stores moonlight for a long time, so short weather changes do not matter.', prediction: '' },
  D: { text: 'The reactants from the hot spring slowly spread across the whole lake.', prediction: 'When the hot spring flows faster, the whole lake gets brighter.' },
};
const FAKE_EXT = {
  A: 'Warming lake water to 25°C will make it glow more.',
  B: 'Rocky shores glow more than sandy shores.',
  C: 'The night after a full moon, the lake is brighter than at a new moon.',
  D: 'Mixing and heating spring water with lake water in the lab will make it glow briefly.',
};

export async function fakeWrite(code, round, card) {
  const patch = {};
  TEAM_IDS.forEach((id, i) => {
    const hit = card && card.hits.includes(id);
    if (hit) patch[id] = { kind: 'belt', ...FAKE_BELT[id], status: 'submitted' };
    else if (i % 2 === 0) patch[id] = { kind: 'extension', text: '', prediction: FAKE_EXT[id], status: 'submitted' };
    else patch[id] = { kind: 'skip', text: '', prediction: '', status: 'submitted' };
  });
  await update(r(`rooms/${code}/rounds/${round}/papers`), patch);
}

// 依目前階段填入假資料（之後的階段會加更多）
export async function fakeFill(code, state, plan) {
  const card = cardById((plan || [])[state.round - 1]);
  if (state.phase === 'write' || state.phase === 'anomaly') return fakeWrite(code, state.round, card);
  if (state.phase === 'qa') {
    const data = (await get(r(`rooms/${code}/rounds/${state.round}`))).val() || {};
    // 已經有被點、還沒回覆的問題 → 假裝回覆；否則 → 假裝發問、按讚
    const waiting = pickedQuestions(data.questions).filter((q) => !q.answer);
    if (waiting.length) {
      return Promise.all(waiting.map((q, i) => answerQuestion(code, state.round, q.id,
        i % 2 ? { oral: true } : { text: 'We would test it next winter, under the ice.' })));
    }
    return fakeQA(code, state.round, data.papers || {}, card);
  }
  if (state.phase === 'review') {
    const data = (await get(r(`rooms/${code}/rounds/${state.round}`))).val() || {};
    return fakeReviews(code, state.round, data.papers || {}, data.reviews || {});
  }
  if (state.phase === 'lab') return fakeLab(code, state.round);
  if (state.phase === 'verdict') return (await import('./ending.js')).fakeAssembly(code);
  return null;
}
