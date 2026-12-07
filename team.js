// =====================================================================
//  team.js ── 學生手機的程式（中英對照）
// =====================================================================
import { TEAMS, RULES_CARD, TEAM_HINTS, QUICK_QUESTIONS, REVIEW_QUESTIONS, HOW_TO_PLAY, DISCUSSION } from './content.js';
import { $, h, bi, L, txt, param, teamVars, roundLabel, PHASE_LABELS, PHASE_ICONS, fmtLeft, TEAM_IDS } from './common.js';
import { DEFAULTS } from './config.js';
import { complete } from './settings.js';

// ── 1. 從網址知道房號和組別（重新整理也還在） ──
const code = (param('room') || '').toUpperCase();
const team = (param('team') || '').toUpperCase();
if (!code || !TEAMS[team]) {
  location.replace('index.html' + (code ? `?room=${code}` : ''));
  throw new Error('missing room/team');
}

const t = TEAMS[team];
$('#page').style.cssText = teamVars(team);
$('#letter').textContent = team;
$('#core').replaceChildren(bi(t.core));
for (const rule of RULES_CARD) $('#rules').append(h('li', {}, rule));

// ── 2. 連上 Firebase ──
const { watch, serverNow } = await import('./firebase.js');
const { OUTCOMES, testText, requestLab, cancelLab } = await import('./lab.js');
const { roomExists, joinTeam, trackPresence, store } = await import('./rooms.js');
const { timeLeft, tick, ROUND_PHASES } = await import('./game.js');
const { cardById, submitPaper, unsubmitPaper, saveDraft } = await import('./phases.js');
const { QA, askTargets, askQuestion, withdrawQuestion, setVote, answerQuestion, questionText, sortQuestions, pickedQuestions, voteCount } = await import('./qa.js');
const { REASON_MAX, RESULTS, reviewTargets, needsReason, voteComplete, submitReview, reviseHypothesis, abandonProgramme } = await import('./review.js');
const { ASSEMBLY_REASON_MAX, STATUS, scoreStatus, submitAssembly, assemblyComplete } = await import('./ending.js');

const showError = (msg) => { $('#error').replaceChildren(bi(msg)); $('#error').hidden = false; $('#phase').textContent = 'Cannot join'; };
if (!(await roomExists(code))) {
  showError(L(`找不到房間 ${code}。請重新掃描大螢幕上的 QR Code。`, `Room ${code} not found. Please scan the QR code on the big screen again.`));
  throw new Error('no room');
}
store.set('lk_last', JSON.stringify({ room: code, team }));
trackPresence(code, team);
const base = `rooms/${code}`;

// ── 3. 目前資料 ──
let me = {};
let state = { phase: 'lobby', round: 0 };
let settings = DEFAULTS;
let plan = [];
let myAssembly = null;  // 自己這組的年會表決
let reveal = null;      // 揭曉後的真相
let allTeams = {};      // 各組的分數（表決時參考）
let roundNow = {};      // 目前回合的資料（papers、drafts）
let editingName = false;
let ui = { editing: false, mode: null }; // 撰寫時的畫面狀態

const card = () => cardById(plan[(state.round || 1) - 1]);
const myPaper = () => (roundNow.papers || {})[team];
const myDraft = () => (roundNow.drafts || {})[team] || {};
const isHit = () => { const c = card(); return !!c && c.hits.includes(team); };

// ── 4. 報到 ──
$('#joinBtn').onclick = async () => {
  const name = $('#name').value.trim();
  if (!name) { $('#name').focus(); return; }
  $('#joinBtn').disabled = true;
  try { await joinTeam(code, team, name); editingName = false; }
  catch (e) { alert('Check-in failed, please retry: ' + (e.code || e.message)); }
  $('#joinBtn').disabled = false;
  render();
};
$('#rename').onclick = () => { editingName = true; $('#name').value = me.name || ''; render(); $('#name').focus(); };
$('#name').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#joinBtn').click(); });

// ── 5. 操作區（每個階段不同） ──
const LIMIT = { get text() { return settings.hypothesisMaxChars || 80; }, pred: 60 };

function anomalyMini() {
  const c = card();
  if (!c) return null;
  return h('section', { class: 'card anomaly-mini' },
    h('div', { class: 'am-tag' }, bi(L(`📢 第 ${state.round} 回合新發現 #${c.id}`, `Round ${state.round} finding #${c.id}`), { inline: true })),
    h('h2', {}, c.title),
    h('p', {}, c.text),
    h('div', { class: 'hit-banner ' + (isHit() ? 'yes' : 'no') }, bi(isHit()
      ? L('⚠️ 這項發現打中了你們的綱領！', 'This finding challenges your programme!')
      : L('這次沒有直接打中你們。', 'This finding does not directly challenge you.'))));
}

// 有字數計數的輸入框
function textArea(id, value, max, placeholder, onInput) {
  const ta = h('textarea', { id, maxlength: max, placeholder: txt(placeholder) });
  ta.value = value || '';
  const counter = h('div', { class: 'counter' });
  const upd = () => { counter.textContent = `${ta.value.length} / ${max}`; counter.classList.toggle('over', ta.value.length >= max); };
  ta.addEventListener('input', () => { upd(); onInput && onInput(); });
  upd();
  return { ta, el: h('div', {}, ta, counter) };
}

let draftTimer = null;
function queueDraft(get) {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => saveDraft(code, state.round, team, get()).catch(() => {}), 700);
}

function myPaperView(p) {
  return h('div', { class: 'my-paper' },
    p.kind === 'belt' ? h('div', { class: 'pp-text' }, p.text) : '',
    p.prediction ? h('div', { class: 'pp-pred' }, '🔭 ', p.prediction) : (p.kind === 'belt' ? h('div', { class: 'pp-pred', style: 'color:#a35a10' }, bi(L('（沒有附新預測）', '(No new prediction)'), { inline: true })) : ''));
}

function writeAction() {
  const p = myPaper();
  const box = h('section', { class: 'card' });

  // 已經放棄綱領的組：之後的回合不用再寫
  if (me.abandoned) {
    box.append(h('h2', {}, bi(L('🏳️ 你們已經放棄綱領', 'Your programme has been abandoned'))),
      h('p', {}, bi(L('這回合不用撰寫。你們仍然可以發問、審查其他組。', 'No writing for you this round. You can still ask questions and review other labs.'))));
    return box;
  }

  // 已投稿：顯示內容＋修改按鈕
  if (p && !ui.editing) {
    if (p.kind === 'skip') {
      box.append(h('h2', {}, bi(L('⏭ 這回合選擇跳過', 'You chose to skip this round'))),
        h('button', { class: 'btn big', onclick: () => { ui = { editing: true, mode: 'extension' }; unsubmitPaper(code, state.round, team); } },
          bi(L('改成寫延伸預測', 'Write an extended prediction instead'))));
      return box;
    }
    box.append(h('h2', {}, bi(L('✅ 已投稿', 'Submitted'))), myPaperView(p),
      h('button', { class: 'btn big', onclick: () => { ui = { editing: true, mode: p.kind === 'extension' ? 'extension' : null }; unsubmitPaper(code, state.round, team); } },
        bi(L('撤回修改', 'Withdraw and edit'))));
    return box;
  }

  const d = myDraft();

  // 被打中：寫輔助假說（可附新預測）
  if (isHit()) {
    box.append(h('h2', {}, bi(L('✍️ 撰寫輔助假說', 'Write an auxiliary hypothesis'))),
      h('p', { style: 'margin:0 0 10px;color:var(--ink-soft)' }, bi(L('在不改動硬核的前提下，解釋這項新發現。', 'Explain the finding without changing your hard core.'))));
    let hasPred = d.hasPrediction ?? false;
    const getDraft = () => ({ text: hyp.ta.value, prediction: pred.ta.value, hasPrediction: hasPred });
    const hyp = textArea('hyp', d.text, LIMIT.text, L('我們認為…', 'We think that…'), () => queueDraft(getDraft));
    const pred = textArea('pred', d.prediction, LIMIT.pred, L('如果我們是對的，那麼應該會觀察到…', 'If we are right, we should observe…'), () => queueDraft(getDraft));
    const predWrap = h('div', { class: 'field' }, h('label', { for: 'pred' }, bi(L('🔭 新預測', 'New prediction'))), pred.el);
    predWrap.hidden = !hasPred;
    const chk = h('input', { type: 'checkbox', id: 'hasPred' });
    chk.checked = hasPred;
    chk.onchange = () => { hasPred = chk.checked; predWrap.hidden = !hasPred; queueDraft(getDraft); };
    const submit = h('button', { class: 'btn primary big' }, bi(L('📨 投稿', 'Submit')));
    submit.onclick = async () => {
      const text = hyp.ta.value.trim();
      if (!text) { hyp.ta.focus(); return alert('Please write your hypothesis first'); }
      const prediction = hasPred ? pred.ta.value.trim() : '';
      if (hasPred && !prediction) { pred.ta.focus(); return alert('Write the prediction, or untick the box'); }
      submit.disabled = true;
      try { clearTimeout(draftTimer); saveDraft(code, state.round, team, getDraft()).catch(() => {}); await submitPaper(code, state.round, team, { kind: 'belt', text, prediction }); ui = { editing: false, mode: null }; lastKey = null; render(); }
      catch (e) { alert('Submit failed: ' + (e.code || e.message)); submit.disabled = false; }
    };
    box.append(
      h('div', { class: 'field' }, h('label', { for: 'hyp' }, bi(L('🛡️ 輔助假說', 'Auxiliary hypothesis'))), hyp.el),
      h('label', { class: 'check' }, chk, bi(L('附上一個可以檢驗的新預測（選填）', 'Add a new, testable prediction (optional)'))),
      predWrap, submit);
    return box;
  }

  // 沒被打中：選擇寫延伸預測或跳過
  if (ui.mode !== 'extension') {
    box.append(h('h2', {}, bi(L('這回合你們可以…', 'This round you can…'))),
      h('div', { class: 'choice-btns' },
        h('button', { class: 'btn primary big', onclick: () => { ui = { editing: true, mode: 'extension' }; lastKey = null; render(); } },
          bi(L('🔭 寫一個延伸預測', 'Write an extended prediction'))),
        h('button', { class: 'btn big', onclick: () => submitPaper(code, state.round, team, { kind: 'skip', text: '', prediction: '' }) },
          bi(L('⏭ 跳過這回合', 'Skip this round')))));
    return box;
  }
  const getDraft = () => ({ text: '', prediction: ext.ta.value, hasPrediction: true });
  const ext = textArea('ext', d.prediction, LIMIT.text, L('根據我們的硬核，我們預測…', 'Based on our hard core, we predict…'), () => queueDraft(getDraft));
  const submit = h('button', { class: 'btn primary big' }, bi(L('📨 投稿', 'Submit')));
  submit.onclick = async () => {
    const prediction = ext.ta.value.trim();
    if (!prediction) { ext.ta.focus(); return; }
    submit.disabled = true;
    try { clearTimeout(draftTimer); saveDraft(code, state.round, team, getDraft()).catch(() => {}); await submitPaper(code, state.round, team, { kind: 'extension', text: '', prediction }); ui = { editing: false, mode: null }; lastKey = null; render(); }
    catch (e) { alert('Submit failed: ' + (e.code || e.message)); submit.disabled = false; }
  };
  box.append(h('h2', {}, bi(L('🔭 延伸預測', 'Extended prediction'))),
    h('p', { style: 'margin:0 0 10px;color:var(--ink-soft)' }, bi(L('從你們的硬核出發，提出一個可以檢驗的新預測。', 'Starting from your hard core, propose a new testable prediction.'))),
    h('div', { class: 'field' }, ext.el), submit,
    h('button', { class: 'btn', style: 'width:100%;margin-top:10px', onclick: () => { ui = { editing: false, mode: null }; lastKey = null; render(); } }, bi(L('返回', 'Back'), { inline: true })));
  return box;
}

function presentAction() {
  const p = myPaper();
  if (!p || p.kind === 'skip') return null;
  return h('section', { class: 'card' }, h('h2', {}, bi(L('我們這回合的論文', 'Our paper this round'))),
    p.status === 'missing' ? h('p', {}, bi(L('（時間內沒有投稿）', '(No paper submitted in time)'))) : myPaperView(p));
}

// ── 論壇問答 ──
// 發問表單只建立一次（打字時不會被清掉）；問題牆和「被點到的問題」會隨資料更新。
let qa = null;
function qaAction() {
  const targets = askTargets(roundNow.papers, card()).filter((id) => id !== team);
  qa = { to: null, answerKey: null, answerBox: h('div'), wall: h('div', { class: 'qlist' }), count: h('span', { class: 'q-count' }) };

  const ask = h('section', { class: 'card' }, h('h2', {}, bi(L('❓ 發問', 'Ask a question'))));
  if (!targets.length) {
    ask.append(h('p', { style: 'color:var(--ink-soft)' }, bi(L('這回合沒有其他組發表論文。', 'No other lab presented a paper this round.'))));
  } else {
    const pickBtns = targets.map((id) => h('button', { style: teamVars(id), 'aria-pressed': 'false', onclick: () => {
      qa.to = id;
      pickBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
    }, 'data-id': id }, id));
    const msg = textArea('qtext', '', QA.questionMax, L('想問什麼？', 'Your question…'));
    const send = async (payload, btn) => {
      if (!qa.to) return alert('Choose which lab to ask first');
      if (myQuestionCount() >= QA.perTeam) return alert(`Each lab can ask up to ${QA.perTeam} questions per round`);
      btn.disabled = true;
      try { await askQuestion(code, state.round, team, qa.to, payload); return true; }
      catch (e) { alert('Failed to send: ' + (e.code || e.message)); return false; }
      finally { btn.disabled = false; }
    };
    const quick = QUICK_QUESTIONS.map((q, i) => {
      const b = h('button', { class: 'btn quick-btn' }, bi(q));
      b.onclick = () => send({ quick: i }, b);
      return b;
    });
    const sendBtn = h('button', { class: 'btn primary big' }, bi(L('📨 送出問題', 'Send question')));
    sendBtn.onclick = async () => {
      const text = msg.ta.value.trim();
      if (!text) { msg.ta.focus(); return; }
      if (await send({ text }, sendBtn)) { msg.ta.value = ''; msg.ta.dispatchEvent(new Event('input')); }
    };
    ask.append(
      h('div', { class: 'field' }, h('label', {}, bi(L('1. 要問哪一組？', '1. Which lab?'))), h('div', { class: 'team-pick' }, pickBtns)),
      h('div', { class: 'field' }, h('label', {}, bi(L('2. 點一個快捷質詢就直接送出…', '2. Tap a quick question to send it…'))), h('div', { class: 'quick-btns' }, quick)),
      h('div', { class: 'field' }, h('label', { for: 'qtext' }, bi(L('…或自己寫一個問題', '…or write your own'))), msg.el),
      sendBtn, h('p', { class: 'hint-line' }, qa.count));
  }
  const wallCard = h('section', { class: 'card' },
    h('h2', {}, bi(L('🗂 問題牆（替好問題按讚）', 'Question wall (upvote good ones)'))), qa.wall);
  updateQA();
  return [qa.answerBox, ask, wallCard];
}

const allQuestions = () => roundNow.questions || {};
const myQuestionCount = () => Object.values(allQuestions()).filter((q) => q.from === team).length;

function updateQA() {
  if (!qa) return;
  const qs = allQuestions();
  const anon = settings.anonymousQuestions !== false;
  qa.count.replaceChildren(bi(L(`你們已經問了 ${myQuestionCount()} / ${QA.perTeam} 題`, `You have asked ${myQuestionCount()} of ${QA.perTeam}`), { inline: true }));

  // 主席點了問我們的問題 → 回覆區
  const mine = pickedQuestions(qs).filter((q) => q.to === team);
  const aKey = mine.map((q) => `${q.id}:${q.answer ? (q.answer.oral ? 'o' : 't') : '-'}`).join(',');
  if (aKey !== qa.answerKey) {
    qa.answerKey = aKey;
    qa.answerBox.replaceChildren(...mine.map((q) => {
      const box = h('section', { class: 'card picked-card' },
        h('h2', {}, bi(L('🎤 主席點了一個問題給你們！', 'The chair picked a question for you!'))),
        h('div', { class: 'picked-q' }, bi(questionText(q)), anon ? '' : h('div', { class: 'q-from' }, bi(L(`— ${q.from} 組提問`, `— asked by Team ${q.from}`), { inline: true }))));
      if (q.answer) {
        box.append(h('div', { class: 'my-paper' }, q.answer.oral
          ? bi(L('🎤 你們選擇口頭回答', 'You answered out loud'))
          : h('div', {}, '💬 ', q.answer.text)));
        return box;
      }
      const ans = textArea(`ans-${q.id}`, '', QA.answerMax, L('我們的回覆…', 'Our reply…'));
      const send = h('button', { class: 'btn primary big' }, bi(L('💬 送出回覆', 'Send reply')));
      send.onclick = async () => {
        const text = ans.ta.value.trim();
        if (!text) { ans.ta.focus(); return; }
        send.disabled = true;
        try { await answerQuestion(code, state.round, q.id, { text }); } catch (e) { alert('Failed: ' + (e.code || e.message)); send.disabled = false; }
      };
      const oral = h('button', { class: 'btn big', style: 'margin-top:10px' }, bi(L(`🎤 我們口頭回答（${QA.oralSeconds} 秒）`, `We\'ll answer out loud (${QA.oralSeconds} s)`)));
      oral.onclick = () => answerQuestion(code, state.round, q.id, { oral: true });
      box.append(h('div', { class: 'field' }, ans.el), send, oral);
      return box;
    }));
  }

  // 問題牆
  const list = sortQuestions(qs);
  if (!list.length) { qa.wall.replaceChildren(h('p', { class: 'hint-line' }, bi(L('還沒有人發問。', 'No questions yet.')))); return; }
  qa.wall.replaceChildren(...list.map((q) => {
    const own = q.from === team;
    const voted = !!(q.votes || {})[team];
    const vote = h('button', { class: 'vote-btn' + (voted ? ' on' : ''), disabled: own, 'aria-pressed': String(voted),
      title: own ? 'Your own question' : 'Upvote',
      onclick: () => setVote(code, state.round, q.id, team, !voted) }, '👍', h('b', {}, voteCount(q)));
    const meta = [h('span', { class: 'team-chip', style: teamVars(q.to) }, q.to)];
    if (q.picked) meta.push(h('span', { class: 'badge' }, '🎤'));
    if (own) meta.push(h('span', { class: 'q-own' }, bi(L('你們問的', 'yours'), { inline: true })));
    else if (!anon) meta.push(h('span', { class: 'q-own' }, bi(L(`${q.from} 組問`, `from ${q.from}`), { inline: true })));
    if (own && !q.picked) meta.push(h('button', { class: 'link-btn', onclick: () => withdrawQuestion(code, state.round, q.id) }, bi(L('撤回', 'withdraw'), { inline: true })));
    return h('div', { class: 'qitem' + (q.to === team ? ' to-me' : '') }, vote,
      h('div', {}, h('div', { class: 'q-meta' }, meta), h('div', { class: 'q-text' }, bi(questionText(q)))));
  }));
}

// ── 同儕審查 ──
// 每一篇稿件一張卡；點選的答案先留在手機上，按「送出審查」才寫進資料庫。
const KIND_LABEL = { belt: L('輔助假說', 'Auxiliary hypothesis'), extension: L('延伸預測', 'Extended prediction') };
let rvProgress = null;
function reviewAction() {
  const papers = roundNow.papers || {};
  const targets = reviewTargets(papers).filter((id) => id !== team);
  rvProgress = h('p', { class: 'hint-line' });
  const intro = h('section', { class: 'card' },
    h('h2', {}, bi(L('🔍 同儕審查', 'Peer review'))),
    h('p', { style: 'margin:0;color:var(--ink-soft)' }, bi(L('替其他組的稿件回答三個檢核問題。投票匿名。勾到特設相關的選項時，要寫一句理由。', 'Answer three check questions for each other lab\'s paper. Votes are anonymous. If you pick an ad hoc option, add a short reason.'))),
    rvProgress);
  if (!targets.length) {
    intro.append(h('p', {}, bi(L('這回合沒有需要你們審查的稿件。', 'There are no papers for you to review this round.'))));
    return [intro];
  }
  const cards = targets.map((id) => reviewCard(id, papers[id]));
  updateReview();
  return [intro, ...cards];
}

function reviewCard(id, p) {
  const saved = roundNow.reviews?.[id]?.[team];
  let v = saved ? { ...saved } : {};
  let editing = !saved;
  const box = h('section', { class: 'card review-card', style: teamVars(id) });
  const draw = () => {
    const head = h('div', { class: 'rv-head' }, h('span', { class: 'team-chip', style: teamVars(id) }, id),
      h('b', {}, TEAMS[id].icon + ' ' + TEAMS[id].lab.en),
      h('span', { class: 'badge' }, bi(KIND_LABEL[p.kind], { inline: true })));
    const paper = h('div', { class: 'my-paper' },
      p.kind === 'belt' ? h('div', { class: 'pp-text' }, p.text) : '',
      p.prediction ? h('div', { class: 'pp-pred' }, '🔭 ', p.prediction) : h('div', { class: 'pp-pred', style: 'color:#a35a10' }, bi(L('（沒有附新預測）', '(No new prediction)'), { inline: true })));
    if (!editing) {
      const summary = REVIEW_QUESTIONS.filter((q) => v[q.key]).map((q) => h('div', { class: 'rv-sum' }, bi(q.text, { inline: true }), ' → ', h('b', {}, bi(q[v[q.key]], { inline: true }))));
      box.replaceChildren(head, paper, h('div', { class: 'rv-done' }, bi(L('✅ 已送出審查', 'Review submitted'))), ...summary,
        v.reason ? h('div', { class: 'rv-sum' }, '💬 ', v.reason) : '',
        h('button', { class: 'btn', style: 'width:100%;margin-top:8px', onclick: () => { editing = true; draw(); } }, bi(L('修改', 'Edit'), { inline: true })));
      return;
    }
    const qs = REVIEW_QUESTIONS.filter((q) => q.key !== 'testable' || v.prediction === 'yes').map((q, i) => h('div', { class: 'rv-q' },
      h('div', { class: 'rv-qtext' }, `${i + 1}. `, bi(q.text)),
      h('div', { class: 'seg rv-seg' }, ['yes', 'no'].map((ans) => h('button', {
        'aria-pressed': String(v[q.key] === ans), class: ans === q.adHocAnswer ? 'adhoc' : '',
        onclick: () => { v[q.key] = ans; if (q.key === 'prediction' && ans === 'no') v.testable = null; draw(); },
      }, bi(q[ans]))))));
    const parts = [head, paper, ...qs];
    if (v.prediction === 'no') parts.push(h('p', { class: 'hint-line', style: 'text-align:left' }, bi(L('第 2 題選「沒有」，第 3 題自動跳過。', 'No new prediction, so question 3 is skipped.'))));
    if (needsReason(v)) {
      const rs = h('input', { type: 'text', maxlength: REASON_MAX, placeholder: txt(L('一句理由（20 字內）', 'One short reason (max 20)')), class: 'rv-reason' });
      rs.value = v.reason || '';
      rs.oninput = () => { v.reason = rs.value; send.disabled = !voteComplete(v); };
      parts.push(h('div', { class: 'field' }, h('label', {}, bi(L('💬 為什麼？（必填）', 'Why? (required)'))), rs));
    }
    const send = h('button', { class: 'btn primary big', disabled: !voteComplete(v) }, bi(L('📨 送出審查', 'Submit review')));
    send.onclick = async () => {
      if (!voteComplete(v)) return;
      const vote = { core: v.core, prediction: v.prediction, testable: v.prediction === 'yes' ? v.testable : null, reason: needsReason(v) ? (v.reason || '').trim() : '' };
      send.disabled = true;
      try { await submitReview(code, state.round, id, team, vote); v = vote; editing = false; draw(); }
      catch (e) { alert('Failed: ' + (e.code || e.message)); send.disabled = false; }
    };
    parts.push(send);
    box.replaceChildren(...parts);
  };
  draw();
  return box;
}

function updateReview() {
  if (!rvProgress) return;
  const targets = reviewTargets(roundNow.papers).filter((id) => id !== team);
  const done = targets.filter((id) => roundNow.reviews?.[id]?.[team]).length;
  rvProgress.replaceChildren(bi(L(`已審查 ${done} / ${targets.length} 篇`, `Reviewed ${done} of ${targets.length}`), { inline: true }));
}

// ── 實驗室階段（第 7 階段會加上送驗）：先顯示審查結果＋改硬核流程 ──
function labAction() {
  const out = [];
  const verdict = roundNow.verdicts?.[team];
  if (!verdict) return out;
  const res = RESULTS[verdict.result] || RESULTS.none;
  out.push(h('section', { class: 'card' }, h('h2', {}, bi(L('📋 我們的審查結果', 'Our review result'))),
    h('div', { class: 'verdict-big v-' + verdict.result }, res.icon, ' ', bi(res.label)),
    verdict.by === 'chair' ? h('p', { class: 'hint-line' }, bi(L('（由主席裁決）', '(Decided by the chair)'), { inline: true })) : ''));
  if (verdict.result === 'progressive' && !roundNow.revisions?.[team]) out.push(labCard());
  if (verdict.result !== 'core') return out;

  const rev = roundNow.revisions?.[team];
  const box = h('section', { class: 'card picked-card' });
  if (rev) {
    box.append(h('h2', {}, rev.action === 'abandon'
      ? bi(L('🏳️ 你們宣布放棄這個綱領', 'You abandoned your programme'))
      : bi(L('✏️ 已送出修改後的假說', 'Revised hypothesis submitted'))));
    if (rev.text) box.append(h('div', { class: 'my-paper' }, rev.text));
    out.push(box);
    return out;
  }
  const p = myPaper() || {};
  const ta = textArea('revise', p.kind === 'belt' ? p.text : p.prediction, LIMIT.text, L('改寫成不動硬核的版本…', 'Rewrite it without touching the hard core…'));
  const send = h('button', { class: 'btn primary big' }, bi(L('📨 送出修改', 'Submit revision')));
  send.onclick = async () => {
    const text = ta.ta.value.trim();
    if (!text) { ta.ta.focus(); return; }
    send.disabled = true;
    try { await reviseHypothesis(code, state.round, team, text); } catch (e) { alert('Failed: ' + (e.code || e.message)); send.disabled = false; }
  };
  const quit = h('button', { class: 'btn danger big', style: 'margin-top:10px' }, bi(L('🏳️ 宣布放棄綱領', 'Abandon our programme')));
  quit.onclick = () => {
    if (!confirm('Abandon your research programme? This cannot be undone.')) return;
    abandonProgramme(code, state.round, team);
  };
  box.append(h('h2', {}, bi(L('🔥 審查人認為你們改動了硬核！', 'Reviewers say you changed your hard core!'))),
    h('p', { style: 'margin:0 0 10px' }, bi(L('請在實驗室階段結束前（約 1 分鐘）修改假說，或宣布放棄綱領。', 'Before the lab phase ends (about 1 minute), revise your hypothesis or abandon your programme.'))),
    h('div', { class: 'field' }, ta.el), send, quit);
  out.push(box);
  return out;
}

// 實驗室：送驗卡片
const ROLL_MS = 3500; // 主畫面擲骰動畫的時間；手機晚一點才揭曉，避免先爆雷
let revealTimer = null;
function labCard() {
  const e = roundNow.lab?.[team];
  const p = myPaper() || {};
  const box = h('section', { class: 'card lab-card' }, h('h2', {}, bi(L('🧪 實驗室', 'The lab'))),
    h('div', { class: 'my-paper' }, h('div', { class: 'pp-pred' }, '🔭 ', testText(p))));
  if (!e) {
    const funds = me.funds ?? 0;
    const go = h('button', { class: 'btn primary big', disabled: funds < 1 }, bi(L('🧪 花 1 枚經費送驗', 'Spend 1 grant to test it')));
    go.onclick = async () => {
      go.disabled = true;
      try { await requestLab(code, state.round, team); } catch (err) { alert(err.message); go.disabled = false; }
    };
    box.append(h('p', { style: 'margin:0 0 10px' }, bi(L(`你們的修改通過審查！要送去實驗室驗證嗎？（目前經費 💰${funds}）`, `Your revision passed review! Send it to the lab? (Grants: 💰${funds})`))), go,
      funds < 1 ? h('p', { class: 'hint-line' }, bi(L('經費不足，這回合不能送驗。', 'Not enough grants to test this round.'))) : '',
      h('p', { class: 'hint-line' }, bi(L('成立 ⭐＋1；被否證 經費沒了；不確定 退回經費。', 'Confirmed: +1 star. Refuted: grant lost. Inconclusive: grant returned.'))));
    return box;
  }
  if (e.status === 'requested') {
    box.append(h('div', { class: 'verdict-big' }, '⏳ ', bi(L('等待實驗中…請看大螢幕', 'Waiting for the experiment… watch the big screen'))),
      h('button', { class: 'btn', style: 'width:100%;margin-top:10px', onclick: () => cancelLab(code, state.round, team) }, bi(L('取消送驗（退回經費）', 'Cancel (get the grant back)'), { inline: true })));
    return box;
  }
  if (e.status === 'cancelled') {
    box.append(h('p', {}, bi(L('時間到，沒有做實驗，經費已退回。', 'Time ran out. No experiment; the grant was returned.'))));
    return box;
  }
  const wait = (e.rolledAt || 0) + ROLL_MS - serverNow();
  if (wait > 0) {
    clearTimeout(revealTimer);
    revealTimer = setTimeout(() => { lastKey = null; render(); }, wait + 50);
    box.append(h('div', { class: 'verdict-big rolling' }, '🎲 ', bi(L('擲骰中…', 'Rolling…'))));
    return box;
  }
  const o = OUTCOMES[e.outcome];
  box.append(h('div', { class: 'verdict-big o-' + e.outcome }, o.emoji, ' ', bi(o.label)));
  return box;
}

// ── 結局（手機）：年會表決、揭曉、討論、閉幕 ──
// 表決的選擇先留在手機上（asm），按「送出表決」才寫進資料庫。
let asm = null;          // 正在填的表決 { votes, choice, reason }
let asmEditing = false;  // 已送出後按了「修改」
const others = TEAM_IDS.filter((id) => id !== team);
const teamName = (id) => allTeams[id]?.name || TEAMS[id].lab.en;

function assemblyAction() {
  const saved = myAssembly?.at ? myAssembly : null;
  const box = h('section', { class: 'card asm-card' });
  if (saved && !asmEditing) {
    const sw = saved.choice && saved.choice !== 'stay';
    box.append(
      h('h2', {}, bi(L('🗳️ 已送出表決', 'Vote submitted'))),
      ...others.map((id) => h('div', { class: 'rv-sum' }, h('span', { class: 'team-chip', style: teamVars(id) }, id), ' ', teamName(id), ' → ',
        h('b', {}, saved.votes?.[id] === 'keep' ? '👍 Keep' : '👎 Drop'))),
      h('div', { class: 'rv-sum', style: 'margin-top:8px' }, h('b', {}, sw ? `🔀 Switch to ${saved.choice} · ${teamName(saved.choice)}` : '🏠 Keep our programme')),
      saved.reason ? h('div', { class: 'rv-sum' }, '💬 ', saved.reason) : '',
      h('button', { class: 'btn', style: 'width:100%;margin-top:10px', onclick: () => { asmEditing = true; asm = { votes: { ...(saved.votes || {}) }, choice: saved.choice, reason: saved.reason || '' }; lastKey = null; renderAction(); } }, 'Edit'));
    return [box];
  }
  if (!asm) asm = { votes: {}, choice: me.abandoned ? null : null, reason: '' };
  const send = h('button', { class: 'btn primary big', style: 'width:100%' }, '📨 Submit vote');
  const refresh = () => { send.disabled = !assemblyComplete(team, asm); };
  const draw = () => {
    const voteCards = others.map((id) => {
      const tm = allTeams[id] || {};
      return h('div', { class: 'asm-team', style: teamVars(id) },
        h('div', { class: 'rv-head' }, h('span', { class: 'team-chip', style: teamVars(id) }, id), h('b', {}, `${TEAMS[id].icon} ${teamName(id)}`),
          h('span', { class: 'badge' }, `⭐ ${tm.stars || 0} · 🩹 ${tm.patches || 0}`), tm.abandoned ? h('span', { class: 'badge' }, '🏳️') : ''),
        h('div', { class: 'asm-core' }, '🔒 ', TEAMS[id].core.en),
        h('div', { class: 'seg rv-seg' }, ['keep', 'drop'].map((v) => h('button', {
          'aria-pressed': String(asm.votes[id] === v), class: v === 'drop' ? 'adhoc' : '',
          onclick: () => { asm.votes[id] = v; draw(); },
        }, v === 'keep' ? '👍 Keep' : '👎 Drop'))));
    });
    const own = h('div', { class: 'asm-own' },
      h('button', { class: 'btn asm-opt', 'aria-pressed': String(asm.choice === 'stay'), disabled: !!me.abandoned, onclick: () => { asm.choice = 'stay'; draw(); } },
        '🏠 Keep our programme'),
      me.abandoned ? h('p', { class: 'hint-line', style: 'text-align:left;margin:0' }, 'You abandoned your programme, so choose a lab to join.') : '',
      ...others.map((id) => h('button', { class: 'btn asm-opt', style: teamVars(id), 'aria-pressed': String(asm.choice === id), onclick: () => { asm.choice = id; draw(); } },
        `🔀 Switch to ${id} · ${teamName(id)}`)));
    const reason = h('input', { type: 'text', maxlength: ASSEMBLY_REASON_MAX, class: 'rv-reason', placeholder: `One sentence: why? (max ${ASSEMBLY_REASON_MAX})` });
    reason.value = asm.reason || '';
    reason.oninput = () => { asm.reason = reason.value; refresh(); };
    box.replaceChildren(
      h('h2', {}, '🗳️ General vote'),
      h('p', { style: 'margin:0 0 6px;color:var(--ink-soft)' }, 'Should each of the other labs\' programmes survive? Then decide what your own lab will do.'),
      h('h3', { class: 'asm-h' }, '1. The other labs'),
      ...voteCards,
      h('h3', { class: 'asm-h' }, '2. Your own lab'),
      own,
      h('div', { class: 'field' }, h('label', {}, '💬 Why? (required)'), reason),
      send);
    refresh();
  };
  send.onclick = async () => {
    if (!assemblyComplete(team, asm)) return;
    send.disabled = true;
    try { await submitAssembly(code, team, { votes: asm.votes, choice: asm.choice, reason: asm.reason.trim() }); asmEditing = false; asm = null; }
    catch (e) { alert('Failed: ' + (e.code || e.message)); send.disabled = false; }
  };
  draw();
  return [box];
}

function revealAction() {
  if (!reveal) return [h('section', { class: 'card' }, h('div', { class: 'verdict-big rolling' }, '🌌 Nature is about to reveal the answer… watch the big screen.'))];
  return [
    h('section', { class: 'card truth-mini' }, h('div', { class: 'tc-tag' }, '🌌 NATURE\'S ANSWER'), h('p', {}, bi(reveal.truth.text))),
    h('section', { class: 'card', style: teamVars(team) }, h('h2', {}, `${t.icon} About your programme`), h('p', { style: 'margin:0;font-weight:700' }, bi(reveal.teams?.[team] || L('', '')))),
  ];
}

function discussAction() {
  const list = state.more ? DISCUSSION : DISCUSSION.slice(0, 3);
  return [h('section', { class: 'card' }, h('h2', {}, '💭 Questions to discuss'),
    h('ol', { class: 'asm-qs' }, list.map((q) => h('li', {}, bi(q)))))];
}

function endAction() {
  const st = scoreStatus(me);
  return [h('section', { class: 'card', style: 'text-align:center' },
    h('div', { style: 'font-size:56px' }, '🎉'),
    h('h2', {}, 'Thank you for playing!'),
    h('p', { style: 'font-size:20px;font-weight:800;margin:6px 0' }, `⭐ ${me.stars || 0} · 🩹 ${me.patches || 0}`),
    h('span', { class: `st-badge st-${st}` }, STATUS[st].icon, ' ', bi(STATUS[st].label, { inline: true })))];
}

let lastKey = null;
function renderAction() {
  const p = myPaper();
  const v = roundNow.verdicts?.[team];
  const key = [state.phase, state.round, plan[(state.round || 1) - 1], p?.status, p?.kind, p?.at, ui.editing, ui.mode, me.joined, me.abandoned, roundLoaded,
    state.phase === 'lab' ? `${v?.result}/${v?.by}/${roundNow.revisions?.[team]?.action}/${roundNow.lab?.[team]?.status}/${roundNow.lab?.[team]?.outcome}/${me.funds}` : '',
    state.phase === 'verdict' ? `${myAssembly?.at}/${asmEditing}/${others.map((id) => `${allTeams[id]?.name}${allTeams[id]?.stars}${allTeams[id]?.patches}${allTeams[id]?.abandoned}`).join()}` : '', state.phase === 'reveal' ? reveal?.at : '', state.phase === 'discuss' ? state.more : '',
    state.phase === 'end' ? `${me.stars}/${me.patches}` : ''].join('|');
  if (key === lastKey) { if (state.phase === 'qa') updateQA(); if (state.phase === 'review') updateReview(); return; }  // 沒變就不重畫，避免打字打到一半被清掉
  lastKey = key;
  qa = null;
  rvProgress = null;
  const box = $('#action');
  box.replaceChildren();
  if (!me.joined) return;
  const ending = { verdict: assemblyAction, reveal: revealAction, discuss: discussAction, end: endAction }[state.phase];
  if (ending) { box.append(...ending()); return; }
  if (!ROUND_PHASES.includes(state.phase)) return;
  if (state.phase === 'qa') { box.append(...qaAction()); return; }
  if (state.phase === 'review') { box.append(...reviewAction()); return; }
  if (state.phase === 'lab') { box.append(...labAction()); return; }
  const mini = anomalyMini();
  if (mini) box.append(mini);
  if (state.phase === 'write') { box.append(writeAction()); return; }
  if (state.phase === 'present') { const pa = presentAction(); if (pa) box.append(pa); }
}

// ── 5b. 硬核揭曉動畫 ──
// 大螢幕播到「四間研究室，四個起始立場」那張時，每支手機各自跳出自己的硬核。
// 每支手機只播一次（記在這個分頁裡），按 Got it 關掉。
function checkCoreReveal() {
  const s = HOW_TO_PLAY[state.slide || 0];
  if (state.phase !== 'intro' || !s || s.kind !== 'labs' || !me.joined) return;
  const k = `lk_corereveal_${code}_${team}`;
  if (sessionStorage.getItem(k) || $('.core-reveal')) return;
  sessionStorage.setItem(k, '1');
  const ov = h('div', { class: 'core-reveal', style: teamVars(team) },
    h('div', { class: 'cr-box' },
      h('div', { class: 'cr-tag pop', style: '--d:.3s' }, 'YOUR STARTING POSITION'),
      h('div', { class: 'cr-lab pop', style: '--d:.8s' }, h('span', { class: 'cr-letter' }, team), ` ${t.icon} ${me.name || t.lab.en}`),
      h('div', { class: 'cr-core pop', style: '--d:1.6s' }, bi(t.core)),
      h('div', { class: 'cr-lock' }, h('span', { class: 'open' }, '🔓'), h('span', { class: 'shut' }, '🔒')),
      h('div', { class: 'cr-note pop', style: '--d:3.6s' }, 'This is your hard core. You can never change it.'),
      h('button', { class: 'btn big pop', style: '--d:4.4s', onclick: () => ov.remove() }, 'Got it')));
  document.body.append(ov);
  navigator.vibrate?.(120);
}

// ── 6. 整體畫面 ──
let lastPhase = null;
function render() {
  const inLobby = state.phase === 'lobby' || state.phase === 'intro'; // 遊戲說明時也可以先報到
  const showForm = !me.joined || editingName;
  $('#joinCard').hidden = !(showForm && (inLobby || !me.joined));
  $('#joinedCard').hidden = !(inLobby && !showForm);
  $('#nowCard').hidden = inLobby || !me.joined;
  $('#joinBtn').replaceChildren(bi(me.joined ? L('儲存名稱', 'Save name') : L('完成報到', 'Check in')));
  $('#joinedName').replaceChildren(bi(L(`✅ 已報到：${me.name || ''}`, `Checked in as “${me.name || ''}”`)));

  $('#lab').replaceChildren(`${t.icon} ${me.name || t.lab.en}`);
  $('#phase').replaceChildren(
    state.round ? bi(roundLabel(state.round, settings.rounds), { inline: true }) : '',
    state.round ? ' · ' : '',
    bi(PHASE_LABELS[state.phase] || L(state.phase, ''), { inline: true }));
  $('#nowPhase').replaceChildren(PHASE_ICONS[state.phase] || '', ' ', bi(PHASE_LABELS[state.phase] || L('', ''), { inline: true }));
  $('#nowText').replaceChildren(bi(TEAM_HINTS[state.phase] || L('', '')));

  $('#funds').textContent = me.funds ?? '-';
  $('#stars').textContent = me.stars ?? '-';
  $('#patches').textContent = me.patches ?? '-';

  if (state.phase !== lastPhase) {
    $('#rulesCard').open = state.phase === 'lobby' || state.phase === 'intro';
    if (lastPhase !== null) ui = { editing: false, mode: null };
    lastPhase = state.phase;
  }
  renderAction();
  checkCoreReveal();
}

tick(() => {
  const left = timeLeft(state);
  $('#timer').textContent = state.phase === 'intro' ? '' : fmtLeft(left);
  $('#timer').classList.toggle('over', left === 0);
});

// ── 7. 即時監看 ──
let roundUnsub = null;
let watchedRound = null;
let roundLoaded = false;
function watchRound() {
  if (watchedRound === state.round) return;
  watchedRound = state.round;
  if (roundUnsub) roundUnsub();
  roundNow = {};
  roundLoaded = false;
  if (!state.round) return;
  roundUnsub = watch(`${base}/rounds/${state.round}`, (v) => { roundNow = v || {}; roundLoaded = true; render(); });
}
watch(`${base}/teams/${team}`, (v) => { me = v || {}; render(); });
watch(`${base}/state`, (s) => { state = s || { phase: 'lobby', round: 0 }; watchRound(); render(); });
watch(`${base}/meta/settings`, (v) => { settings = complete(v || {}); render(); });
watch(`${base}/plan`, (v) => { plan = v || []; render(); });
watch(`${base}/assembly/${team}`, (v) => { myAssembly = v || null; render(); });
watch(`${base}/reveal`, (v) => { reveal = v || null; render(); });
watch(`${base}/teams`, (v) => { allTeams = v || {}; render(); });
