// =====================================================================
//  qa.js ── 論壇問答（問題牆、按讚、主席點題、回覆）
//
//  資料放在 rooms/{房號}/rounds/{回合}/questions/{問題id}：
//    from: 發問的組   to: 被問的組   text: 問題內容   quick: 是不是快捷質詢
//    at: 發問時間     votes: { B: true, C: true }（哪些組按了讚）
//    picked: 主席點題的時間（沒被點就沒有這一項）
//    answer: { text: 書面回覆, oral: true 表示口頭回答, at }
// =====================================================================
import { r, push, set, update, remove, serverTimestamp } from './firebase.js';
import { QUICK_QUESTIONS } from './content.js';
import { TEAM_IDS } from './common.js';

export const QA = {
  questionMax: 60,      // 問題字數上限
  answerMax: 60,        // 書面回覆字數上限
  perTeam: 3,           // 每組每回合最多發問幾題
  oralSeconds: 30,      // 口頭回答的時間
};

const path = (code, round, qid = '') => `rooms/${code}/rounds/${round}/questions${qid ? '/' + qid : ''}`;

// 可以被提問的組：這回合有發表論文的組（被打中的組＋寫延伸預測的組）
export function askTargets(papers = {}, card) {
  const hits = card ? card.hits : [];
  return TEAM_IDS.filter((id) => hits.includes(id) || (papers[id] && papers[id].kind === 'extension'));
}

export const voteCount = (q) => Object.keys(q.votes || {}).length;

// 把問題變成陣列並排序：讚數多的在前，同票先問的在前
export function sortQuestions(questions = {}) {
  return Object.entries(questions)
    .map(([id, q]) => ({ id, ...q }))
    .sort((a, b) => voteCount(b) - voteCount(a) || (a.at || 0) - (b.at || 0));
}
// 被主席點到的問題，依點題順序
export function pickedQuestions(questions = {}) {
  return Object.entries(questions)
    .filter(([, q]) => q.picked)
    .map(([id, q]) => ({ id, ...q }))
    .sort((a, b) => a.picked - b.picked);
}
// 每組最多被點一題：這一組是不是已經被點過了
export function targetPicked(questions = {}, to, exceptId = null) {
  return Object.entries(questions).some(([id, q]) => q.picked && q.to === to && id !== exceptId);
}

// ── 學生手機的動作 ──
export function askQuestion(code, round, from, to, { text = '', quick = null }) {
  return push(r(path(code, round)), { from, to, text, quick, at: serverTimestamp() });
}
// 問題要顯示的文字：快捷質詢用中英對照，自己打的照原文
export const questionText = (q) => (q.quick != null && QUICK_QUESTIONS[q.quick]) ? QUICK_QUESTIONS[q.quick] : (q.text || '');
export function withdrawQuestion(code, round, qid) {
  return remove(r(path(code, round, qid)));
}
export function setVote(code, round, qid, team, on) {
  return set(r(`${path(code, round, qid)}/votes/${team}`), on ? true : null);
}
export function answerQuestion(code, round, qid, { text = '', oral = false }) {
  return set(r(`${path(code, round, qid)}/answer`), { text, oral, at: serverTimestamp() });
}

// ── 主持人的動作 ──
export function pickQuestion(code, round, qid) {
  return set(r(`${path(code, round, qid)}/picked`), serverTimestamp());
}
export function unpickQuestion(code, round, qid) {
  return update(r(path(code, round, qid)), { picked: null, answer: null });
}

// ── 假資料（測試用） ──
// 自己打的問題照原文顯示，所以假資料中英文都有
const FAKE_Q = [
  'How do you know it is not an instrument problem?',
  'If the prediction fails, will you give up?',
  'How does this hypothesis relate to your hard core?',
  'How soon could we see a result?',
];
export async function fakeQA(code, round, papers, card) {
  const targets = askTargets(papers, card);
  if (!targets.length) return;
  const patch = {};
  TEAM_IDS.forEach((from, i) => {
    const others = targets.filter((t) => t !== from);
    if (!others.length) return;
    for (let k = 0; k < 2; k++) {
      const to = others[(i + k) % others.length];
      const votes = {};
      for (const v of TEAM_IDS) if (v !== from && Math.random() < 0.45) votes[v] = true;
      const id = push(r(path(code, round))).key;
      const q = k === 0
        ? { text: '', quick: i % QUICK_QUESTIONS.length }
        : { text: FAKE_Q[i % FAKE_Q.length], quick: null };
      patch[id] = { from, to, ...q, at: Date.now() + i * 10 + k, votes };
    }
  });
  await update(r(path(code, round)), patch);
}
