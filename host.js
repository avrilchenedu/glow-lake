// =====================================================================
//  host.js ── 投影主畫面的程式（中英對照）
// =====================================================================
import { GAME, FACTS, TEAMS, CHAIR_LINES, TEAM_HINTS, REVIEW_QUESTIONS, HOW_TO_PLAY, DISCUSSION } from './content.js';
import { summary, votedCount, topQuestion, STATUS, VOTE, setDiscussMore } from './ending.js';
import {
  $, h, bi, L, TEAM_IDS, param, fill, teamVars, teamLabel, teamList, roundLabel,
  PHASE_LABELS, PHASE_ICONS, fmtLeft,
} from './common.js';
import { watch, serverNow } from './firebase.js';
import { QA, sortQuestions, pickedQuestions, targetPicked, pickQuestion, questionText, voteCount } from './qa.js';
import { RESULTS, reviewTargets, tally } from './review.js';
import { OUTCOMES, labEligible, testText } from './lab.js';
import { createRoom, ensureHost, roomExists, teamUrl, joinUrl, controlUrl, qrSvg } from './rooms.js';
import { agenda, indexOf, reached, timeLeft, next, addTime, togglePause, startGame, startIntro, presentNext, setSlide, tick, ROUND_PHASES } from './game.js';
import { cardById, presentOrder, writeStatus } from './phases.js';
import { DEFAULTS } from './config.js';
import { complete } from './settings.js';
import { sound } from './sound.js';

$('#title').replaceChildren(bi(GAME.title));
$('#conf').replaceChildren(bi(GAME.conference));
const showMsg = (t) => { $('#msg').textContent = t; $('#msg').hidden = false; };

// ── 1. 取得房號（從首頁「建立新房間」來的，就先建立） ──
let code = (param('room') || '').toUpperCase();
try {
  if (param('new') === '1' || !code) {
    showMsg('Creating room…');
    ({ code } = await createRoom());
    history.replaceState(null, '', `host.html?room=${code}`);
  } else if (!(await roomExists(code))) {
    showMsg(`Room ${code} not found.`);
    throw new Error('no room');
  }
} catch (e) {
  if (e.message !== 'no room') showMsg('Connection failed: ' + (e.code || e.message));
  throw e;
}
$('#msg').hidden = true;
const base = `rooms/${code}`;

// ── 2. 目前的資料（Firebase 一變就更新） ──
let state = { phase: 'lobby', round: 0 };
let slideOf = () => HOW_TO_PLAY[Math.min(Math.max(state.slide || 0, 0), HOW_TO_PLAY.length - 1)];
let settings = DEFAULTS;
let teams = {};
let presence = {};
let plan = [];
let rounds = {};
let assembly = {};   // 年會表決
let reveal = null;   // 控制頁揭曉後才有真相

const card = () => cardById(plan[(state.round || 1) - 1]);
const roundData = (n = state.round) => rounds[n] || {};
const order = () => presentOrder(roundData().papers, card());

// ── 3. 主持人控制列 ──
const key = await ensureHost(code);
if (key) {
  $('#hostControls').hidden = false;
  $('#openControl').href = controlUrl(code, key);
}
$('#toggleControls').onclick = () => {
  const bar = $('#hostControls');
  bar.classList.toggle('collapsed');
  $('#toggleControls').textContent = bar.classList.contains('collapsed') ? '⚙️' : '⚙️ Hide';
};
const act = (fn) => async () => { try { await fn(); } catch (e) { alert('Failed: ' + (e.code || e.message)); } };
$('#btnStart').onclick = act(async () => {
  const n = joinedCount();
  if (n < 4 && !confirm(`Only ${n} of 4 labs have checked in. Start anyway?`)) return;
  await startIntro(code, settings);
});
$('#btnPresent').onclick = act(() => presentNext(code, state, order().length));
$('#btnNext').onclick = act(() => next(code, state, settings));
$('#btnSkip').onclick = act(() => next(code, state, settings, { skip: true }));
$('#btnAdd').onclick = act(() => addTime(code, state, 30));
$('#btnPause').onclick = act(() => togglePause(code, state));
$('#btnMore').onclick = act(() => setDiscussMore(code, !state.more));
$('#btnPrevSlide').onclick = act(() => setSlide(code, state, settings, (state.slide || 0) - 1));
$('#btnNextSlide').onclick = act(() => setSlide(code, state, settings, (state.slide || 0) + 1));
// 全螢幕（按鈕或 F 鍵）：投影時把瀏覽器的網址列和分頁藏起來
const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
$('#btnFull').onclick = toggleFull;
addEventListener('fullscreenchange', () => { $('#btnFull').textContent = document.fullscreenElement ? '⛶ Exit full screen' : '⛶ Full screen'; });
addEventListener('keydown', (e) => { if ((e.key === 'f' || e.key === 'F') && !e.target.matches('input, textarea')) toggleFull(); });
// 音效（按鈕或 M 鍵）：大聲 → 小聲 → 靜音
$('#btnSound').onclick = () => sound.cycle();
sound.onChange(() => { $('#btnSound').textContent = sound.label(); });
addEventListener('keydown', (e) => { if ((e.key === 'm' || e.key === 'M') && !e.target.matches('input, textarea')) sound.cycle(); });
if (key) {
  addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea')) return;
    if (state.phase === 'intro') {
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); $('#btnNextSlide').click(); }
      if (e.key === 'ArrowLeft') $('#btnPrevSlide').click();
      if (e.key === 'p' || e.key === 'P') $('#btnPause').click();
      return;
    }
    if (e.key === 'ArrowRight') $('#btnNext').click();
    if (e.key === '+' || e.key === '=') $('#btnAdd').click();
    if (e.key === 'p' || e.key === 'P') $('#btnPause').click();
    if (e.key === ' ' && state.phase === 'present') { e.preventDefault(); $('#btnPresent').click(); }
  });
}

// ── 4. 報到畫面 ──
$('#roomCode').textContent = code;
$('#bigCode').textContent = code;
$('#miniQr').innerHTML = qrSvg(joinUrl(code));
$('#story').replaceChildren(bi(GAME.story));
for (const f of FACTS) $('#facts').append(h('li', {}, h('b', {}, `Fact ${f.id}　`), f.text));

const joinCards = {};
for (const id of TEAM_IDS) {
  const t = TEAMS[id];
  const status = h('div', { class: 'join-status' });
  const qr = h('div', { class: 'join-qr' });
  qr.innerHTML = qrSvg(teamUrl(code, id));
  const cardEl = h('article', { class: 'join-card', style: teamVars(id) },
    h('div', { class: 'join-head' }, h('span', { class: 'letter' }, id), h('div', {},
      h('div', { class: 'lab' }, t.icon, ' ', t.lab), h('div', { class: 'core-line' }, '🔒 ', t.core))),
    qr, status);
  joinCards[id] = { card: cardEl, status };
  $('#joinGrid').append(cardEl);
}

const isOnline = (id) => presence[id] && Object.keys(presence[id]).length > 0;
const joinedCount = () => TEAM_IDS.filter((id) => teams[id]?.joined).length;

function renderLobby() {
  for (const id of TEAM_IDS) {
    const tm = teams[id] || {};
    const { card: c, status } = joinCards[id];
    c.classList.toggle('joined', !!tm.joined);
    status.replaceChildren(tm.joined
      ? h('span', {}, h('span', { class: 'dot' + (isOnline(id) ? ' on' : '') }), `✅ ${tm.name || id}`)
      : h('span', { class: 'waiting' }, bi(L('⏳ 等待掃描報到', 'Waiting to check in'), { inline: true })));
  }
  checkAutoStart();
  renderJoinProgress();
}
function renderJoinProgress() {
  const left = autoLeft();
  $('#joinProgress').classList.toggle('all-in', left != null);
  $('#joinProgress').textContent = left != null
    ? `🎉 All 4 labs are here! Starting in ${left}…`
    : `${joinedCount()} of 4 labs checked in`;
}

// ── 4a. 四組都報到 → 4 秒後自動開始播放遊戲說明 ──
// 只要大螢幕停在報到畫面、而且四組都已報到，就會自動開始（重新整理或重置後也一樣）。
const loaded = { state: false, teams: false };
let autoTimer = null;
let autoAt = 0;  // 自動開始的時間點
const AUTO_DELAY = 4; // 秒
function checkAutoStart() {
  const stop = () => { clearTimeout(autoTimer); autoTimer = null; };
  if (!key || !loaded.state || !loaded.teams || state.phase !== 'lobby' || joinedCount() < 4) return stop();
  if (autoTimer) return;
  autoAt = Date.now() + AUTO_DELAY * 1000;
  autoTimer = setTimeout(async () => {
    autoTimer = null;
    if (state.phase === 'lobby' && joinedCount() === 4) await startIntro(code, settings).catch(() => {});
  }, AUTO_DELAY * 1000);
}
const autoLeft = () => (autoTimer ? Math.max(0, Math.ceil((autoAt - Date.now()) / 1000)) : null);

// ── 4b. 遊戲說明：基本規則預覽（動畫）→ 情境帶入（動畫） ──
// 每張投影片的元素依序跳出來：class="pop" 加上 style="--d:秒數" 就是「幾秒後出現」。
let shownSlide = null;
let advancedFrom = null;
const pop = (d, attrs = {}, ...kids) => h(attrs.tag || 'div', { ...attrs, tag: null, class: `pop ${attrs.class || ''}`, style: `--d:${d}s;${attrs.style || ''}` }, ...kids);
const RULES_N = HOW_TO_PLAY.filter((s) => s.part === 'rules').length;

function renderIntro() {
  const n = HOW_TO_PLAY.length;
  const i = Math.min(Math.max(state.slide || 0, 0), n - 1);
  const s = HOW_TO_PLAY[i];
  $('#slideDots').replaceChildren(...HOW_TO_PLAY.map((x, j) => h('span', { class: 'dot-step' + (x.part === 'story' ? ' is-story' : '') + (j === i ? ' now' : j < i ? ' done' : '') })));
  $('#slideHint').replaceChildren(s.part === 'rules' ? `Rules ${i + 1} / ${RULES_N}` : 'The story');
  if (shownSlide === i) return; // 同一張不重畫（避免動畫重播）
  shownSlide = i;
  advancedFrom = null;
  const body = [];

  if (s.kind === 'programme') {
    body.push(h('div', { class: 'slide-programme' },
      h('div', { class: 'demo-stage' },
        h('div', { class: 'demo-ring', style: '--d:1.6s' }, h('div', { class: 'demo-belt-label' }, 'PROTECTIVE BELT')),
        h('div', { class: 'demo-core', style: '--d:.3s' }, h('div', {}, '🔒'), h('div', {}, 'HARD CORE')),
        h('div', { class: 'demo-hit', style: '--d:4.2s' }, '⚡'),
        h('div', { class: 'demo-hit low', style: '--d:5.6s' }, '⚡')),
      h('div', { class: 'slide-defs' },
        pop(.7, { tag: 'p' }, h('b', {}, '🔒'), bi(s.core)),
        pop(1.9, { tag: 'p' }, h('b', {}, '🛡️'), bi(s.belt)),
        pop(4.8, { tag: 'p', class: 'hit-note' }, h('b', {}, '⚡'), bi(s.hit)))));
  }
  if (s.kind === 'round') {
    body.push(h('ol', { class: 'slide-steps' }, s.steps.map((st, k) => pop(.5 + k * 1.7, { tag: 'li' },
      h('span', { class: 'st-icon' }, PHASE_ICONS[st.phase]),
      h('div', {}, h('div', { class: 'st-name' }, bi(PHASE_LABELS[st.phase], { inline: true }),
        settings.timers?.[st.phase] ? h('span', { class: 'st-time' }, ` · ${Math.round(settings.timers[st.phase] / 6) / 10} min`) : ''),
      h('div', { class: 'st-text' }, bi(st.text)))))));
  }
  if (s.kind === 'scoring') {
    body.push(h('div', { class: 'slide-scoring' },
      h('div', {},
        pop(.3, { tag: 'h3' }, bi(s.checks, { inline: true })),
        h('ol', { class: 'slide-checks' }, REVIEW_QUESTIONS.map((q, k) => pop(.7 + k * .6, { tag: 'li' }, bi(q.text, { inline: true })))),
        h('ul', { class: 'slide-outcomes' }, s.outcomes.map((o, k) => pop(2.8 + k * 1.1, { tag: 'li' }, h('span', { class: 'oc-icon' }, o.icon), bi(o.text))))),
      h('div', {},
        pop(6.4, { tag: 'h3' }, '🧪 ', bi(PHASE_LABELS.lab, { inline: true })),
        pop(6.8, { tag: 'p' }, bi(s.lab)),
        h('ul', { class: 'slide-outcomes' }, s.labOutcomes.map((o, k) => pop(7.6 + k * .8, { tag: 'li' }, h('span', { class: 'oc-icon' }, o.icon), bi(o.text)))))),
    pop(10.6, { class: 'slide-rule rule-in' }, '⚖️ ', bi(s.rule)));
  }
  if (s.kind === 'story') {
    body.push(h('div', { class: 'story-wrap' },
      h('div', { class: 'lake-scene' },
        h('div', { class: 'sky-stars' }), h('div', { class: 'moon' }),
        h('div', { class: 'hill' }),
        h('div', { class: 'lake' }, h('div', { class: 'lake-glow' })),
        h('div', { class: 'scene-year' }, h('span', { class: 'y1' }, '10 years ago'), h('span', { class: 'y2' }, 'Today'))),
      h('div', { class: 'story-lines' }, s.points.map((p, k) => pop(1 + k * 3.2, { tag: 'p' }, bi(p))))));
  }
  if (s.kind === 'facts') {
    body.push(pop(.3, { tag: 'p', class: 'slide-lead' }, bi(s.lead)),
      h('ol', { class: 'slide-facts' }, FACTS.map((f, k) => pop(1.2 + k * 3, { tag: 'li', class: 'fact-in' },
        h('span', { class: 'fact-icon' }, s.icons[k] || '📌'), h('b', {}, `Fact ${f.id}`), bi(f.text)))));
  }
  if (s.kind === 'labs') {
    body.push(h('div', { class: 'slide-cores' }, TEAM_IDS.map((id, k) => pop(.4 + k * .8, { class: `slide-core fly-${id}`, style: teamVars(id) },
      h('div', { class: 'sc-head' }, h('span', { class: 'team-chip' }, id), ` ${TEAMS[id].icon} `, bi(TEAMS[id].lab, { inline: true }),
        teams[id]?.name ? h('span', { class: 'sc-name' }, `“${teams[id].name}”`) : ''),
      h('div', { class: 'sc-core' }, h('span', { class: 'sc-lock', style: `--d:${1.2 + k * .8}s` }, '🔒'), bi(TEAMS[id].core))))),
      pop(4.2, { class: 'slide-ready phone-note' }, bi(s.phone)),
      pop(5.6, { tag: 'p', class: 'slide-lead' }, bi(s.ready)));
  }
  $('#slide').replaceChildren(h('div', { class: `slide-inner part-${s.part}` },
    h('h2', { class: 'slide-title' }, h('span', { class: 'slide-icon' }, s.icon), bi(s.title)),
    ...body));
  $('#slide').classList.toggle('night', s.part === 'story');
}

// 每 0.25 秒：進度條；時間到自動換下一張（只有主持人的大螢幕會換）
function introTick(left) {
  if (state.phase !== 'intro') return;
  const s = slideOf();
  const bar = $('#slideBar');
  bar.parentElement.hidden = !s.sec;
  if (s.sec) bar.style.width = `${Math.min(100, (1 - (left ?? s.sec) / s.sec) * 100)}%`;
  bar.parentElement.classList.toggle('paused', state.pausedLeft != null);
  if (key && s.sec && left === 0 && state.pausedLeft == null && advancedFrom !== state.slide) {
    advancedFrom = state.slide;
    setSlide(code, state, settings, (state.slide || 0) + 1).catch(() => { advancedFrom = null; });
  }
}

// ── 5. 主席對話框 ──
function chairLines() {
  const data = { round: state.round, total: settings.rounds };
  const c = card();
  if (c) { data.card = c.title; data.hit = teamList(c.hits); }
  let lines = CHAIR_LINES[state.phase] || [];
  if (state.phase === 'lobby' && joinedCount() === 4) lines = CHAIR_LINES.lobby_all;
  if (state.phase === 'intro') lines = [slideOf().chair];
  if (state.phase === 'verdict' && summary(teams, rounds, assembly).some((x) => x.mismatch)) lines = [...lines, ...CHAIR_LINES.mismatch];
  if (state.phase === 'present') {
    const o = order();
    const i = state.presentIdx || 0;
    if (!o.length) lines = CHAIR_LINES.present_empty;
    else if (i === 0) lines = CHAIR_LINES.present;
    else if (i <= o.length) { lines = CHAIR_LINES.present_item; data.team = teamLabel(o[i - 1], teams[o[i - 1]]?.name); }
    else lines = CHAIR_LINES.present_done;
  }
  if (state.phase === 'qa') {
    const last = pickedQuestions(roundData().questions).pop();
    if (last) { lines = last.answer ? CHAIR_LINES.qa_answered : CHAIR_LINES.qa_pick; data.team = teamLabel(last.to, teams[last.to]?.name); }
  }
  if (state.phase === 'review') {
    const rd = roundData();
    const tied = reviewTargets(rd.papers).find((id) => !rd.overrides?.[id] && tally(rd.reviews?.[id]).result === 'tie');
    if (tied) { lines = [...lines, ...CHAIR_LINES.review_tie]; data.team = teamLabel(tied, teams[tied]?.name); }
  }
  if (state.phase === 'lab') {
    const rd = roundData();
    const core = TEAM_IDS.find((id) => rd.verdicts?.[id]?.result === 'core' && !rd.revisions?.[id]);
    const last = Object.entries(rd.lab || {}).filter(([, e]) => e.status === 'rolled' && labRevealed(e)).sort((a, b) => a[1].rolledAt - b[1].rolledAt).pop();
    if (last) { lines = CHAIR_LINES[`lab_${last[1].outcome}`]; data.team = teamLabel(last[0], teams[last[0]]?.name); }
    if (core) { lines = [...lines, ...CHAIR_LINES.review_core]; data.team = teamLabel(core, teams[core]?.name); }
  }
  return lines.map((l) => fill(l, data));
}
function renderChair() {
  const lines = chairLines();
  document.querySelectorAll('.chair-lines').forEach((box) => {
    box.replaceChildren(...lines.map((l) => h('div', { class: 'line' }, l)));
  });
}

// ── 6. 異常卡 ──
function anomalyCard(c, { big = false } = {}) {
  if (!c) return h('div', {}, '');
  return h('div', { class: 'anomaly-card' + (big ? ' big' : '') },
    h('div', { class: 'ac-num' }, h('div', { class: 'tag' }, bi(L('新發現', 'NEW FINDING'))), h('div', { class: 'num' }, `#${c.id}`)),
    h('div', { class: 'ac-body' }, h('h2', {}, c.title), h('p', {}, c.text)),
    h('div', { class: 'hits' }, h('span', { class: 'label' }, bi(L('打中', 'Challenges'))),
      h('div', { class: 'hit-chips' }, c.hits.map((id) => h('span', { class: 'team-chip', style: teamVars(id) }, id)))));
}

function renderStage() {
  const panel = $('#stagePanel');
  const inRound = ROUND_PHASES.includes(state.phase);
  panel.classList.toggle('as-card', inRound);
  if (inRound) {
    panel.replaceChildren(anomalyCard(card(), { big: state.phase === 'anomaly' }));
    return;
  }
  panel.replaceChildren(
    h('div', { class: 'stage-icon' }, PHASE_ICONS[state.phase] || ''),
    h('div', {},
      h('div', { class: 'stage-tag' }, bi(GAME.conference, { inline: true })),
      h('h2', {}, PHASE_LABELS[state.phase] || state.phase),
      h('p', {}, TEAM_HINTS[state.phase] || '')));
}

// ── 7. 稿件（論文）顯示 ──
const KIND = {
  belt: L('輔助假說', 'Auxiliary hypothesis'),
  extension: L('延伸預測', 'Extended prediction'),
};
function paperView(id, p, { big = false } = {}) {
  const tm = teams[id] || {};
  const body = [];
  if (!p || p.status === 'missing') {
    body.push(h('p', { class: 'paper-missing' }, bi(L('（時間內沒有投稿）', '(No paper submitted in time)'))));
  } else {
    if (p.kind === 'belt') body.push(h('p', { class: 'paper-text' }, p.text));
    body.push(p.prediction
      ? h('div', { class: 'paper-pred' }, h('span', { class: 'k' }, '🔭 ', bi(L('新預測', 'New prediction'), { inline: true })), h('div', {}, p.prediction))
      : h('div', { class: 'paper-pred none' }, bi(L('（沒有附上新預測）', '(No new prediction)'), { inline: true })));
  }
  return h('article', { class: 'paper' + (big ? ' big' : ''), style: teamVars(id) },
    h('div', { class: 'paper-head' },
      h('span', { class: 'team-chip' }, id),
      h('span', { class: 'paper-team' }, `${TEAMS[id].icon} ${tm.name || ''}`, h('span', { class: 'paper-lab' }, TEAMS[id].lab)),
      h('span', { class: 'paper-kind' }, KIND[p?.kind] || KIND.belt)),
    ...body);
}

// 主畫面上能不能看到某回合某組的稿件（發表前保密）
function paperVisible(k, id) {
  if (k < state.round) return true;
  if (k > state.round) return false;
  if (reached(state, settings.rounds, k, 'qa')) return true;
  if (state.phase === 'present') return order().indexOf(id) > -1 && order().indexOf(id) < (state.presentIdx || 0);
  return false;
}

// ── 8. 四組研究綱領板 ──
function beltItems(id) {
  const items = [];
  for (let k = 1; k <= settings.rounds; k++) {
    const p = rounds[k]?.papers?.[id];
    if (!p || p.kind === 'skip' || !paperVisible(k, id)) continue;
    const rev = rounds[k]?.revisions?.[id];
    const v = rounds[k]?.verdicts?.[id];
    let text = p.status === 'missing' ? L('（沒有投稿）', '(no paper)') : (p.kind === 'belt' ? p.text : p.prediction);
    if (rev && rev.action === 'revise') text = '✏️ ' + rev.text;
    const vr = rev ? RESULTS[rev.action === 'abandon' ? 'abandoned' : 'revised'] : (v ? RESULTS[v.result] : null);
    items.push(h('div', { class: 'belt-item' },
      h('span', { class: 'r' }, `R${k}`),
      h('span', { class: 'txt' }, p.kind === 'extension' ? '➕ ' : '', text),
      h('span', { class: 'marks' },
        p.prediction ? h('span', { class: 'mark pred', title: 'Has prediction' }, '🔭') : '',
        vr ? h('span', { class: 'mark verdict', title: vr.label.en }, vr.icon) : '',
        labMark(rounds[k]?.lab?.[id]))));
  }
  return items.length ? items : [h('div', { class: 'belt-empty' }, bi(L('（尚無輔助假說）', '(No auxiliary hypotheses yet)'), { inline: true }))];
}

function boardStatus(id) {
  const c = card();
  const hit = c && c.hits.includes(id) && ROUND_PHASES.includes(state.phase);
  if (state.phase === 'write') {
    const s = writeStatus(roundData().papers, roundData().drafts, id);
    const labels = {
      done: L('已投稿 ✓', 'Submitted ✓'), writing: L('撰寫中…', 'Writing…'), skip: L('跳過', 'Skipped'),
      missing: L('未投稿', 'Missing'), idle: L('尚未開始', 'Not started'),
    };
    return h('span', { class: `status ws-${s.key}` }, hit ? h('span', { class: 'hit-tag' }, '⚠️') : '', bi(labels[s.key], { inline: true }));
  }
  if (state.phase === 'lab') {
    const e = roundData().lab?.[id];
    if (e?.status === 'requested') return h('span', { class: 'status lab-wait' }, bi(L('🧪 送驗中…', '🧪 In the lab…'), { inline: true }));
    if (!e && labEligible(roundData()).includes(id)) return h('span', { class: 'status' }, bi(L('🧪 可以送驗', '🧪 May test'), { inline: true }));
  }
  return h('span', { class: 'status' }, hit ? h('span', { class: 'hit-tag' }, '⚠️') : '',
    h('span', { class: 'dot' + (isOnline(id) ? ' on' : '') }));
}

function renderBoards() {
  const c = card();
  $('#boards').replaceChildren(...TEAM_IDS.map((id) => {
    const t = TEAMS[id];
    const tm = teams[id] || {};
    const hit = c && c.hits.includes(id) && ROUND_PHASES.includes(state.phase);
    return h('article', { class: 'board' + (hit ? ' hit' : ''), style: teamVars(id) },
      h('div', { class: 'board-head' },
        h('h3', {}, `${t.icon} ${id} · ${tm.name || ''}`, tm.abandoned ? h('span', { title: 'Programme abandoned' }, ' 🏳️') : '', h('span', { class: 'board-lab' }, t.lab)),
        boardStatus(id)),
      h('div', { class: 'program' },
        h('div', { class: 'core' }, h('span', { class: 'k' }, '🔒'), t.core),
        h('div', { class: 'belt-label' }, bi(L('保護帶', 'PROTECTIVE BELT'), { inline: true })),
        h('div', { class: 'belt' }, beltItems(id))),
      h('div', { class: 'stats' },
        h('span', { title: 'Grants' }, '💰 ', tm.funds ?? 0),
        h('span', { title: 'Stars' }, '⭐ ', tm.stars ?? 0),
        h('span', { title: 'Patches' }, '🩹 ', tm.patches ?? 0)));
  }));
}

// ── 9. 論文發表：翻牌 ──
let shownIdx = null;
function renderPresent() {
  const stage = $('#presentStage');
  const o = order();
  const i = state.presentIdx || 0;
  const papers = roundData().papers || {};
  const queue = h('div', { class: 'present-queue' }, o.map((id, j) =>
    h('span', { class: 'team-chip qchip' + (j < i ? ' done' : '') + (j === i - 1 ? ' now' : ''), style: teamVars(id) }, id)));

  if (!o.length) { stage.replaceChildren(queue, h('div', { class: 'present-empty' }, bi(L('本場沒有投稿', 'No papers this session')))); shownIdx = i; return; }

  if (i > o.length) {
    // 全部發表完：一次列出所有論文
    if (shownIdx !== i) {
      stage.replaceChildren(queue, h('div', { class: 'present-all' }, o.map((id) => paperView(id, papers[id]))));
      shownIdx = i;
    }
    return;
  }
  if (shownIdx === i) return; // 同一篇不重畫，避免動畫重播
  shownIdx = i;
  const id = o[Math.max(i - 1, 0)];
  const back = h('div', { class: 'flip-face back', style: teamVars(id) },
    h('div', { class: 'back-letter' }, id),
    h('div', { class: 'back-name' }, TEAMS[id].lab),
    h('div', { class: 'back-hint' }, bi(L(i === 0 ? '按「下一篇」翻開第一篇' : '論文', i === 0 ? 'Press “Next paper” to reveal' : 'Paper'))));
  const front = h('div', { class: 'flip-face front' }, paperView(id, papers[id], { big: true }));
  const flip = h('div', { class: 'flip' }, h('div', { class: 'flip-inner' }, back, front));
  stage.replaceChildren(queue, flip);
  if (i > 0) setTimeout(() => flip.classList.add('flipped'), 60);
}

// ── 9b. 論壇問答：問題牆＋對話泡泡 ──
const anon = () => settings.anonymousQuestions !== false;
const askerLabel = (q) => anon() ? L('匿名提問', 'Anonymous') : teamLabel(q.from, teams[q.from]?.name);
async function hostPick(q) {
  if (!key) return;
  const qs = roundData().questions || {};
  if (targetPicked(qs, q.to, q.id)) return alert(`Team ${q.to} has already been asked a question this round (max one per lab).`);
  try { await pickQuestion(code, state.round, q.id); } catch (e) { alert('Failed: ' + (e.code || e.message)); }
}
// 已經出現過的問題／對話，重畫時不再播放滑入動畫
const seenQ = new Set();
const fresh = (k) => { if (seenQ.has(k)) return ' seen'; seenQ.add(k); return ''; };
function renderQA() {
  const qs = roundData().questions || {};
  const wall = sortQuestions(qs).filter((q) => !q.picked);
  const picked = pickedQuestions(qs);
  const wallItems = wall.length ? wall.map((q, i) => h('div', {
    class: 'hq' + fresh('q' + q.id) + (i === 0 ? ' top' : '') + (targetPicked(qs, q.to) ? ' blocked' : '') + (key ? ' pickable' : ''), style: teamVars(q.to),
    title: key ? 'Click to put this question to the lab' : '', onclick: () => hostPick(q),
  },
    h('div', { class: 'hq-votes' }, h('span', { class: 'n' }, voteCount(q)), '👍'),
    h('div', { class: 'hq-body' },
      h('div', { class: 'hq-to' }, bi(L('問', 'To'), { inline: true }), ' ', h('span', { class: 'team-chip' }, q.to), ' ',
        h('span', { class: 'hq-lab' }, teams[q.to]?.name || TEAMS[q.to].lab.en),
        anon() ? '' : h('span', { class: 'hq-from' }, bi(L(`${q.from} 組提問`, `from ${q.from}`), { inline: true }))),
      h('div', { class: 'hq-text' }, bi(questionText(q))))))
    : [h('div', { class: 'qa-empty' }, bi(L('還沒有問題。用手機對任何一篇論文發問吧！', 'No questions yet. Ask any paper a question on your phone!')))];
  const floor = picked.length ? picked.map((q) => {
    const a = q.answer;
    const reply = a
      ? (a.oral ? h('div', { class: 'bubble answer oral', style: teamVars(q.to) }, h('div', { class: 'who' }, teamLabel(q.to, teams[q.to]?.name)), bi(L('🎤 口頭回答', 'Answered out loud')))
        : h('div', { class: 'bubble answer', style: teamVars(q.to) }, h('div', { class: 'who' }, teamLabel(q.to, teams[q.to]?.name)), h('div', { class: 'txt' }, a.text)))
      : h('div', { class: 'bubble answer waiting', style: teamVars(q.to) }, h('div', { class: 'who' }, teamLabel(q.to, teams[q.to]?.name)),
        h('div', { class: 'txt' }, '🎤 ', h('span', { class: 'oral-left', 'data-until': q.picked + QA.oralSeconds * 1000 }, '')));
    return h('div', { class: 'exchange' + fresh('x' + q.id + (q.answer ? 'a' : '')) },
      h('div', { class: 'bubble ask' }, h('div', { class: 'who' }, askerLabel(q)), h('div', { class: 'txt' }, bi(questionText(q)))),
      reply);
  }) : [h('div', { class: 'qa-empty' }, bi(L(key ? '在左邊點一個問題，就會請那一組回答。' : '等待主席點題…', key ? 'Click a question on the left to put it to that lab.' : 'Waiting for the chair to pick a question…')))];
  $('#qaStage').replaceChildren(
    h('section', { class: 'qa-col' }, h('h3', {}, '🗂 ', bi(L('問題牆', 'Question wall'), { inline: true }), h('span', { class: 'qa-sub' }, bi(L('依讚數排序', 'sorted by upvotes'), { inline: true }))), h('div', { class: 'qa-list' }, wallItems)),
    h('section', { class: 'qa-col floor' }, h('h3', {}, '🎤 ', bi(L('台上問答', 'On the floor'), { inline: true })), h('div', { class: 'qa-list' }, floor)));
  updateOral();
}
function updateOral() {
  document.querySelectorAll('.oral-left').forEach((el) => {
    const left = Math.max(0, Math.ceil((Number(el.dataset.until) - serverNow()) / 1000));
    el.textContent = left > 0 ? `${left} s` : 'Time\'s up';
  });
}

// ── 9c. 同儕審查：每篇稿件一張長條圖卡 ──
function renderReview() {
  const rd = roundData();
  const papers = rd.papers || {};
  const targets = reviewTargets(papers);
  if (!targets.length) {
    $('#reviewStage').replaceChildren(h('div', { class: 'review-empty' }, bi(L('這回合沒有需要審查的稿件。', 'No papers to review this round.'))));
    return;
  }
  const voters = (id) => TEAM_IDS.filter((x) => x !== id && teams[x]?.joined).length || 3;
  $('#reviewStage').replaceChildren(...targets.map((id) => {
    const p = papers[id];
    const t = tally(rd.reviews?.[id]);
    const o = rd.overrides?.[id];
    const res = o || t.result;
    const bars = REVIEW_QUESTIONS.map((q) => {
      const c = t.count[q.key];
      const total = c.yes + c.no;
      if (q.key === 'testable' && !total && t.n) return h('div', {}, h('div', { class: 'bar-q' }, bi(q.text, { inline: true })), h('div', { class: 'bar-skip' }, bi(L('（第 2 題都選「沒有」，跳過）', '(Skipped: no new prediction)'), { inline: true })));
      const bar = (ans) => h('div', { class: `bar ${ans}` + (ans === q.adHocAnswer ? ' adhoc' : '') },
        h('div', { class: 'fill', style: `width:${total ? (c[ans] / total) * 100 : 0}%` }),
        h('div', { class: 'lbl' }, h('span', {}, bi(q[ans], { inline: true })), h('span', {}, c[ans])));
      return h('div', {}, h('div', { class: 'bar-q' }, bi(q.text, { inline: true })), h('div', { class: 'bar-row' }, bar('yes'), bar('no')));
    });
    const r = RESULTS[res] || RESULTS.none;
    return h('article', { class: 'rv-card', style: teamVars(id) },
      h('h3', {}, h('span', { class: 'team-chip' }, id), `${TEAMS[id].icon} ${teams[id]?.name || TEAMS[id].lab.en}`,
        h('span', { class: 'rv-n' }, bi(L(`${t.n} / ${voters(id)} 組已審查`, `${t.n} of ${voters(id)} reviewed`), { inline: true }))),
      h('div', { class: 'rv-paper' }, p.kind === 'extension' ? '➕ ' : '', p.kind === 'belt' ? p.text : p.prediction, p.kind === 'belt' && p.prediction ? h('div', {}, '🔭 ', p.prediction) : ''),
      h('div', { class: 'bars' }, bars,
        t.reasons.length ? h('div', { class: 'rv-reasons' }, t.reasons.map((x) => h('span', {}, '💬 ', x))) : ''),
      h('div', { class: 'rv-result r-' + res }, r.icon, ' ', bi(r.label, { inline: true }), o ? h('span', { style: 'font-weight:600' }, bi(L('（主席裁決）', ' (chair)'), { inline: true })) : ''));
  }));
}

// ── 9d. 實驗室：擲骰動畫 ──
// 新出現的擲骰結果會排隊，一個一個在大螢幕上播；播完才在綱領板上標結果、主席才宣布。
// 打開主畫面時已經存在的結果，直接視為播過（重新整理不會重播）。
const revealedRolls = new Set();
const labQueue = [];
let labInit = false;
let labPlaying = null;
const labRevealed = (e) => revealedRolls.has(e.rolledAt);
function labMark(e) {
  if (!e || e.status !== 'rolled' || !labRevealed(e)) return '';
  const o = OUTCOMES[e.outcome];
  return h('span', { class: 'mark ' + e.outcome, title: o.short.en }, o.icon);
}
function checkLabRolls() {
  for (const [k, rd] of Object.entries(rounds)) {
    for (const [id, e] of Object.entries(rd?.lab || {})) {
      if (e.status !== 'rolled' || typeof e.rolledAt !== 'number') continue;
      if (revealedRolls.has(e.rolledAt) || labPlaying === e.rolledAt || labQueue.some((q) => q.e.rolledAt === e.rolledAt)) continue;
      if (!labInit || state.phase !== 'lab') { revealedRolls.add(e.rolledAt); continue; }
      else labQueue.push({ id, e, round: Number(k) });
    }
  }
  labInit = true;
  playNextRoll();
}
function playNextRoll() {
  if (labPlaying || !labQueue.length) return;
  const { id, e, round } = labQueue.shift();
  labPlaying = e.rolledAt;
  const p = rounds[round]?.papers?.[id] || {};
  const o = OUTCOMES[e.outcome];
  const die = h('div', { class: 'die spinning' }, '?');
  const result = h('div', { class: 'lab-result' });
  $('#labOverlay').replaceChildren(h('div', { class: 'lab-box', style: teamVars(id) },
    h('div', { class: 'lab-title' }, '🧪 ', bi(L('實驗室', 'THE LAB'), { inline: true })),
    h('div', { class: 'lab-team' }, h('span', { class: 'team-chip' }, id), ' ', teamLabel(id, teams[id]?.name)),
    h('div', { class: 'lab-pred' }, '🔭 ', testText(p)),
    die, result));
  $('#labOverlay').hidden = false;
  const faces = ['✓', '✗', '?'];
  let i = 0, delay = 60;
  const spin = () => {
    die.textContent = faces[i++ % faces.length];
    sound.play('dieTick');
    delay *= 1.12;
    if (delay < 420) setTimeout(spin, delay); else land();
  };
  const land = () => {
    die.className = 'die landed ' + e.outcome;
    die.textContent = o.icon;
    sound.play(e.outcome);
    result.replaceChildren(h('div', { class: 'lab-outcome ' + e.outcome }, o.emoji, ' ', bi(o.label)));
    setTimeout(() => {
      revealedRolls.add(e.rolledAt);
      labPlaying = null;
      $('#labOverlay').hidden = true;
      renderAll();
      playNextRoll();
    }, 3500);
  };
  spin();
}

// ── 9b. 結局：判決＋年會表決、事後之明（揭曉＋回顧）、討論、閉幕 ──
const ENDING = ['verdict', 'reveal', 'discuss', 'end'];
const teamHead = (id) => h('div', { class: 'ed-head' },
  h('span', { class: 'team-chip' }, id), ` ${TEAMS[id].icon} `, h('b', {}, teams[id]?.name || TEAMS[id].lab.en),
  teams[id]?.name ? h('span', { class: 'ed-lab' }, TEAMS[id].lab) : '');
const statusBadge = (st) => h('span', { class: `st-badge st-${st}` }, STATUS[st].icon, ' ', bi(STATUS[st].label, { inline: true }));
const voteBadge = (v) => h('span', { class: `vt-badge vt-${v}` }, VOTE[v].icon, ' ', bi(VOTE[v].label, { inline: true }));
const choiceLine = (id, a) => {
  if (!a?.at) return h('div', { class: 'vd-choice waiting' }, '⏳ ', bi(L('還在表決…', 'Still voting…'), { inline: true }));
  const sw = a.choice && a.choice !== 'stay';
  return h('div', { class: 'vd-choice' + (sw ? ' switch' : '') },
    sw ? h('span', {}, '🔀 ', bi(L('轉投', 'Switches to'), { inline: true }), ' ', h('span', { class: 'team-chip', style: teamVars(a.choice) }, a.choice))
      : h('span', {}, '🏠 ', bi(L('保留自己的綱領', 'Keeps its own programme'), { inline: true })),
    a.reason ? h('q', {}, a.reason) : '');
};

function renderVerdict() {
  const sum = summary(teams, rounds, assembly);
  const voted = votedCount(assembly);
  return [
    h('div', { class: 'ed-top' },
      h('div', { class: 'ed-legend' },
        h('span', {}, '📊 ', bi(L('計分：星星比補丁多＝進步的', 'Scores: more ⭐ than 🩹 = progressive'), { inline: true })),
        h('span', {}, '🗳️ ', bi(L('表決：其他三組投「保留」或「淘汰」', 'Vote: the other three labs say keep or drop'), { inline: true }))),
      h('span', { class: 'ed-progress' + (voted === 4 ? ' done' : '') }, `🗳️ ${voted} / 4 labs have voted`)),
    h('div', { class: 'vd-grid' }, sum.map((s) => h('article', { class: 'vd-card' + (s.mismatch ? ' mismatch' : ''), style: teamVars(s.id) },
      teamHead(s.id),
      h('div', { class: 'vd-row' }, h('span', { class: 'vd-k' }, 'Scores'),
        h('span', { class: 'vd-nums' }, h('span', {}, `⭐ ${s.tm.stars || 0}`), h('span', {}, `🩹 ${s.tm.patches || 0}`), h('span', {}, `💰 ${s.tm.funds ?? 0}`)), statusBadge(s.status)),
      h('div', { class: 'vd-row small' }, h('span', { class: 'vd-k' }, 'Peer review'),
        h('span', {}, `🌱 ${s.reviews.progressive} progressive · 🩹 ${s.reviews.adhoc} ad hoc`, s.reviews.core ? ` · 🔥 ${s.reviews.core} core` : '')),
      h('div', { class: 'vd-row' }, h('span', { class: 'vd-k' }, 'The meeting'),
        h('div', { class: 'vd-split' },
          h('i', { class: 'keep', style: `width:${(s.vote.keep / 3) * 100}%` }, s.vote.keep ? `👍 ${s.vote.keep}` : ''),
          h('i', { class: 'drop', style: `width:${(s.vote.drop / 3) * 100}%` }, s.vote.drop ? `👎 ${s.vote.drop}` : '')),
        voteBadge(s.vote.result)),
      s.mismatch ? h('div', { class: 'mismatch-flag' }, '⚠️ ', bi(L('表決和計分不一致！', 'The vote does not match the scores!'), { inline: true })) : '',
      choiceLine(s.id, s.choice)))),
  ];
}

function paperLine(p) {
  if (!p) return L('（這回合沒有寫）', '(nothing this round)');
  if (p.kind === 'skip') return L('（跳過）', '(skipped)');
  if (p.status === 'missing') return L('（沒有投稿）', '(no paper)');
  return p.kind === 'belt' ? p.text : `➕ ${p.prediction}`;
}
function renderReveal() {
  if (!reveal) {
    return [h('div', { class: 'reveal-wait' }, h('div', { class: 'rw-icon' }, '🌌'),
      h('div', {}, bi(L('大自然即將揭曉答案…', 'Nature is about to reveal the answer…'))))];
  }
  const sum = summary(teams, rounds, assembly);
  return [
    h('section', { class: 'truth-card' },
      h('div', { class: 'tc-tag' }, '🌌 NATURE\'S ANSWER'),
      h('p', {}, bi(reveal.truth.text))),
    h('div', { class: 'hs-grid' }, sum.map((s, j) => h('article', { class: 'hs-card', style: `${teamVars(s.id)};--d:${1.2 + j * .5}s` },
      teamHead(s.id),
      h('div', { class: 'hs-truth' }, bi(reveal.teams?.[s.id] || L('', ''))),
      ...Array.from({ length: settings.rounds }, (_, i) => {
        const k = i + 1;
        const rd = rounds[k] || {};
        const p = rd.papers?.[s.id];
        const rev = rd.revisions?.[s.id];
        const v = rd.verdicts?.[s.id];
        const vr = rev ? RESULTS[rev.action === 'abandon' ? 'abandoned' : 'revised'] : (v ? RESULTS[v.result] : null);
        const lab = rd.lab?.[s.id];
        const q = topQuestion(rd.questions, s.id);
        return h('div', { class: 'hs-round' },
          h('span', { class: 'r' }, `R${k}`),
          h('div', {},
            h('div', { class: 'hs-text' }, rev?.action === 'revise' ? `✏️ ${rev.text}` : paperLine(p)),
            p?.prediction && p.kind === 'belt' ? h('div', { class: 'hs-pred' }, '🔭 ', p.prediction) : '',
            h('div', { class: 'hs-marks' },
              vr ? h('span', {}, vr.icon, ' ', bi(vr.label, { inline: true })) : '',
              lab?.status === 'rolled' ? h('span', {}, OUTCOMES[lab.outcome].emoji, ' ', bi(OUTCOMES[lab.outcome].short, { inline: true })) : ''),
            q ? h('div', { class: 'hs-q' }, '❓ ', questionText(q), ` (👍 ${voteCount(q)})`) : ''));
      }),
      h('div', { class: 'hs-foot' }, statusBadge(s.status), voteBadge(s.vote.result))))),
  ];
}

function renderDiscuss() {
  const sum = summary(teams, rounds, assembly);
  const mism = sum.filter((s) => s.mismatch);
  const list = state.more ? DISCUSSION : DISCUSSION.slice(0, 3);
  return [
    h('ol', { class: 'ds-list' }, list.map((q, i) => h('li', { class: 'pop', style: `--d:${.2 + i * .4}s` }, bi(q)))),
    !state.more && DISCUSSION.length > 3 ? h('div', { class: 'ds-more' }, `+ ${DISCUSSION.length - 3} more questions`) : '',
    mism.length ? h('div', { class: 'ed-note' }, '⚠️ ', bi(L('這一場表決和計分不一致的組：', 'This game, the vote and the scores disagreed on:'), { inline: true }), ' ',
      ...mism.map((s) => h('span', { class: 'ds-mm' }, h('span', { class: 'team-chip', style: teamVars(s.id) }, s.id), ` ${STATUS[s.status].icon} vs ${VOTE[s.vote.result].icon}`))) : '',
  ];
}

function renderEnd() {
  const sum = summary(teams, rounds, assembly);
  return [
    h('div', { class: 'end-hero' }, h('div', { class: 'end-icon' }, '🎉'), h('h2', {}, bi(L(`感謝參與${GAME.conference.zh}！`, `Thank you for joining ${GAME.conference.en}!`)))),
    h('div', { class: 'end-grid' }, sum.map((s, j) => h('article', { class: 'end-card pop', style: `${teamVars(s.id)};--d:${.3 + j * .3}s` },
      teamHead(s.id),
      h('div', { class: 'vd-nums' }, h('span', {}, `⭐ ${s.tm.stars || 0}`), h('span', {}, `🩹 ${s.tm.patches || 0}`)),
      statusBadge(s.status), voteBadge(s.vote.result)))),
  ];
}

let endKey = null;
function renderEnding() {
  const key = JSON.stringify([state.phase, state.more, teams, rounds, assembly, reveal?.at, settings.rounds]);
  if (key === endKey) return;
  endKey = key;
  const fn = { verdict: renderVerdict, reveal: renderReveal, discuss: renderDiscuss, end: renderEnd }[state.phase];
  $('#endStage').className = `end-stage es-${state.phase}`;
  $('#endStage').replaceChildren(...fn());
}

// ── 10. 右側：議程 ──
function renderAgenda() {
  const list = agenda(settings.rounds);
  const cur = indexOf(state, settings.rounds);
  const groups = [];
  list.forEach((a, i) => {
    if (a.phase === 'lobby' || a.phase === 'intro') return;
    const label = a.round ? L(`第 ${a.round} 回合`, `Round ${a.round}`) : L('閉幕議程', 'Closing');
    let g = groups.find((x) => x.label.zh === label.zh);
    if (!g) groups.push(g = { label, items: [] });
    g.items.push({ ...a, i });
  });
  $('#sideTitle').replaceChildren('📋 ', bi(L('議程', 'Agenda'), { inline: true }));
  $('#sideBody').replaceChildren(...groups.map((g) => h('div', { class: 'agenda-group' },
    h('div', { class: 'agenda-label' }, bi(g.label, { inline: true })),
    h('ol', { class: 'agenda' }, g.items.map((a) => h('li', {
      class: a.i < cur ? 'done' : a.i === cur ? 'now' : '',
    }, h('span', {}, PHASE_ICONS[a.phase]), bi(PHASE_LABELS[a.phase], { inline: true })))))));
}

// ── 11. 標題列與倒數 ──
function renderHeader() {
  $('#phaseName').replaceChildren(bi(PHASE_LABELS[state.phase] || L(state.phase, '')));
  $('#round').replaceChildren(state.round ? bi(roundLabel(state.round, settings.rounds), { inline: true }) : '');
  const inLobby = state.phase === 'lobby';
  const inIntro = state.phase === 'intro';
  const ended = state.phase === 'end';
  $('#btnStart').hidden = !inLobby;
  $('#btnPresent').hidden = state.phase !== 'present';
  $('#btnMore').hidden = state.phase !== 'discuss';
  $('#btnMore').textContent = state.more ? '➖ Fewer questions' : '➕ More questions';
  $('#btnPrevSlide').hidden = !inIntro;
  $('#btnNextSlide').hidden = !inIntro;
  $('#btnPrevSlide').disabled = !(state.slide > 0);
  $('#btnNextSlide').textContent = (state.slide || 0) >= HOW_TO_PLAY.length - 1 ? '▶ Start Round 1' : 'Next ▶';
  for (const b of ['#btnNext', '#btnSkip', '#btnAdd']) $(b).hidden = inLobby || ended || inIntro;
  $('#btnPause').hidden = inLobby || ended || (inIntro && !slideOf().sec);
  $('#btnPause').textContent = state.pausedLeft != null ? '▶ Resume' : '⏸ Pause';
}
// ── 11b. 音效 ──
// 需要大家動腦、動手的階段，倒數時播背景音樂；越接近時間到越緊張。
const MUSIC_PHASES = ['anomaly', 'write', 'qa', 'review', 'lab', 'verdict'];
let lastSec = null;
let lastTimerKey = '';
function timerSounds(left) {
  const running = left != null && state.pausedLeft == null && state.phase !== 'intro' && state.phase !== 'lobby';
  let lv = 0;
  if (running && left > 0 && MUSIC_PHASES.includes(state.phase)) lv = left > 60 ? 1 : left > 10 ? 2 : 3;
  sound.music(lv);
  const k = `${state.phase}|${state.round}`;
  if (k !== lastTimerKey) { lastTimerKey = k; lastSec = null; }
  const sec = left == null ? null : Math.ceil(left);
  if (running && lastSec != null && sec < lastSec) {
    if (sec >= 1 && sec <= 10) sound.play('tick', sec);
    if (sec === 0) sound.play('timeUp');
  }
  lastSec = sec;
}

let prevState = null;
function stateSounds(s, p) {
  if (!p) return;
  if (s.phase !== p.phase || s.round !== p.round) {
    if (s.phase === 'anomaly') sound.play('round');
    else if (s.phase === 'end') sound.play('end');
    else if (s.phase !== 'lobby') sound.play('phase');
    return;
  }
  if (s.phase === 'intro' && (s.slide || 0) !== (p.slide || 0)) return sound.play('flip');
  if ((s.presentIdx || 0) > (p.presentIdx || 0)) return sound.play('flip');
  if (s.pausedLeft != null && p.pausedLeft == null) return sound.play('pause');
  if (s.pausedLeft == null && p.pausedLeft != null) return sound.play('resume');
  if (s.pausedLeft != null && s.pausedLeft > p.pausedLeft) return sound.play('addTime');
  if (s.endsAt && p.endsAt && s.endsAt - p.endsAt > 5000) sound.play('addTime');
}

let prevJoined = null;
function joinSounds() {
  const n = joinedCount();
  if (prevJoined != null && n > prevJoined) sound.play(n === 4 ? 'allJoined' : 'join');
  prevJoined = n;
}

let prevCounts = null;
function roundSounds() {
  const rd = roundData();
  const c = {
    round: state.round,
    papers: Object.values(rd.papers || {}).filter((p) => p.status === 'submitted').length,
    qs: Object.keys(rd.questions || {}).length,
  };
  if (prevCounts && prevCounts.round === c.round) {
    if (c.papers > prevCounts.papers) sound.play('submit');
    else if (c.qs > prevCounts.qs) sound.play('question');
  }
  prevCounts = c;
}

tick(() => {
  const left = timeLeft(state);
  const el = $('#timer');
  el.textContent = fmtLeft(left);
  el.hidden = left == null || state.phase === 'intro';
  introTick(left);
  if (state.phase === 'lobby' && autoTimer) renderJoinProgress();
  el.classList.toggle('low', left != null && left <= 10);
  el.classList.toggle('over', left === 0);
  el.classList.toggle('paused', state.pausedLeft != null);
  updateOral();
  timerSounds(left);
});


function renderAll() {
  const inLobby = state.phase === 'lobby';
  const inIntro = state.phase === 'intro';
  const presenting = state.phase === 'present';
  $('#intro').hidden = !inIntro;
  $('#lobby').hidden = !inLobby;
  $('#game').hidden = inLobby || inIntro;
  $('#roomMini').hidden = inLobby || inIntro;
  renderHeader();
  renderChair();
  if (inIntro) { renderIntro(); return; }
  if (inLobby) { renderLobby(); return; }
  const ending = ENDING.includes(state.phase);
  $('#stagePanel').hidden = ending;
  $('#endStage').hidden = !ending;
  $('#game').classList.toggle('wide', (state.phase === 'reveal' && !!reveal) || state.phase === 'end');
  if (ending) {
    for (const id of ['#boards', '#presentStage', '#qaStage', '#reviewStage']) $(id).hidden = true;
    renderEnding();
    renderAgenda();
    return;
  }
  renderStage();
  const asking = state.phase === 'qa';
  const reviewing = state.phase === 'review';
  $('#boards').hidden = presenting || asking || reviewing;
  $('#presentStage').hidden = !presenting;
  $('#qaStage').hidden = !asking;
  $('#reviewStage').hidden = !reviewing;
  if (presenting) renderPresent();
  else {
    shownIdx = null;
    if (asking) renderQA(); else if (reviewing) renderReview(); else renderBoards();
  }
  renderAgenda();
}

// ── 12. 監看 Firebase ──
let revealInit = false;
watch(`${base}/state`, (v) => { state = v || { phase: 'lobby', round: 0 }; loaded.state = true; stateSounds(state, prevState); prevState = state; roundSounds(); renderAll(); });
watch(`${base}/meta/settings`, (v) => { settings = complete(v || {}); renderAll(); });
watch(`${base}/teams`, (v) => { teams = v || {}; loaded.teams = true; joinSounds(); renderAll(); });
watch(`${base}/assembly`, (v) => { assembly = v || {}; renderAll(); });
watch(`${base}/reveal`, (v) => { if (v && !reveal && revealInit) sound.play('reveal'); revealInit = true; reveal = v || null; renderAll(); });
watch(`${base}/presence`, (v) => { presence = v || {}; renderAll(); });
watch(`${base}/plan`, (v) => { plan = v || []; renderAll(); });
watch(`${base}/rounds`, (v) => { rounds = v || {}; checkLabRolls(); roundSounds(); renderAll(); });
