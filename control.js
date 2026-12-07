// =====================================================================
//  control.js ── 主持人控制頁的程式（含真相小抄）
//  控制頁只有主持人看，所以按鈕用中文；遊戲內容照樣顯示中英對照。
// =====================================================================
import { CARDS, CHAIR_LINES, HOW_TO_PLAY, DISCUSSION } from './content.js';
import { summary, votedCount, publishReveal, hideReveal, setDiscussMore } from './ending.js';
import { HIDDEN_TRUTH, TEAM_TRUTH, CARD_TRUTH, JUDGING_GUIDE } from './truth.js';
import { $, h, bi, zh, setLang, param, TEAM_IDS, teamLabel, teamList, teamVars, fill, PHASE_LABELS, PHASE_ICONS, fmtLeft } from './common.js';
import { watch, get, r, update } from './firebase.js';
import { sortQuestions, pickedQuestions, targetPicked, pickQuestion, unpickQuestion, questionText, voteCount } from './qa.js';
import { RESULTS, reviewTargets, tally, setOverride } from './review.js';
import { OUTCOMES, labEligible, runExperiment, testText } from './lab.js';
import { ensureHost, roomExists, controlUrl, qrSvg } from './rooms.js';
import { nextOf, reached, timeLeft, next, addTime, togglePause, startGame, startIntro, presentNext, setRounds, resetRoom, setSlide, tick } from './game.js';
import { cardById, ensurePlan, setPlanCard, presentOrder, fakeFill } from './phases.js';
import { DEFAULTS } from './config.js';
import { settingsForm, complete } from './settings.js';

// 控制頁只有主持人看：遊戲內容用中英對照（其他畫面只有英文）
setLang('bi');

const code = (param('room') || '').toUpperCase();
const fail = (msg) => { $('#error').textContent = msg; $('#error').hidden = false; $('#room').textContent = '無法控制'; };

if (!code) { fail('網址缺少房號。請從投影主畫面的「控制頁」按鈕進來。'); throw new Error('no code'); }
if (!(await roomExists(code))) { fail(`找不到房間 ${code}。`); throw new Error('no room'); }
const key = await ensureHost(code);
if (!key) { fail('這台裝置還不是主持人。請從投影主畫面的「控制頁」按鈕進來，或掃描主持人 QR Code。'); throw new Error('not host'); }

// 已確認是主持人
$('#room').textContent = '房間 ' + code;
$('#panels').hidden = false;
$('#secret').hidden = false;
$('#hostLink').href = `host.html?room=${code}`;
$('#controlQr').innerHTML = qrSvg(controlUrl(code, key));

// 真相小抄
$('#truth').replaceChildren(bi(HIDDEN_TRUTH.text));
for (const id of TEAM_IDS) $('#teamTruth').append(h('dt', {}, zh(teamLabel(id))), h('dd', {}, zh(TEAM_TRUTH[id])));
for (const c of CARDS) $('#cardTruth').append(h('dt', {}, `#${c.id} ${c.title.zh}`), h('dd', {}, CARD_TRUTH[c.id]));
for (const g of JUDGING_GUIDE) $('#guide').append(h('li', {}, g));

// 目前資料
let state = { phase: 'lobby', round: 0 };
let settings = DEFAULTS;
let teams = {}, presence = {}, plan = [], rounds = {};
let assembly = {}, reveal = null;
const card = () => cardById(plan[(state.round || 1) - 1]);

// 開啟控制頁時，確認已經抽好卡
{
  const s = (await get(r(`rooms/${code}/meta/settings`))).val();
  await ensurePlan(code, (s && s.rounds) || DEFAULTS.rounds);
}

// ── 流程按鈕 ──
const act = (fn) => async () => { try { await fn(); } catch (e) { alert('操作失敗：' + (e.code || e.message)); } };
$('#btnStart').onclick = act(async () => {
  const joined = TEAM_IDS.filter((id) => teams[id]?.joined).length;
  if (joined < 4 && !confirm(`目前只有 ${joined} 組報到，確定要開始嗎？`)) return;
  await startIntro(code, settings);
});
$('#btnPresent').onclick = act(() => presentNext(code, state, presentOrder(rounds[state.round]?.papers, card()).length));
$('#btnNext').onclick = act(() => next(code, state, settings));
$('#btnSkip').onclick = act(() => next(code, state, settings, { skip: true }));
$('#btnAdd').onclick = act(() => addTime(code, state, 30));
$('#btnPrevSlide').onclick = act(() => setSlide(code, state, settings, (state.slide || 0) - 1));
$('#btnNextSlide').onclick = act(() => setSlide(code, state, settings, (state.slide || 0) + 1));
$('#btnIntroPause').onclick = act(() => togglePause(code, state));
$('#btnSkipIntro').onclick = act(async () => { if (confirm('跳過說明，直接開始第 1 回合？')) await startGame(code, settings); });
$('#btnPause').onclick = act(() => togglePause(code, state));
$('#btnReset').onclick = act(async () => {
  if (!confirm('確定要重置房間嗎？\n\n所有回合紀錄、分數都會清空（各組名稱保留），異常卡會重新抽，回到報到畫面。這個動作無法復原。')) return;
  await resetRoom(code);
});
$('#btnFake').onclick = act(async () => {
  const r = await fakeFill(code, state, plan);
  if (r === null) alert('這個階段還沒有假資料可以填（之後的階段會陸續加入）。');
});
$('#btnReshuffle').onclick = act(async () => {
  if (!['lobby', 'intro'].includes(state.phase) && !confirm('只會改「還沒開始」的回合。確定重新抽卡嗎？')) return;
  const fresh = (await import('./phases.js')).makePlan(settings.rounds);
  for (let i = 0; i < settings.rounds; i++) {
    if (!reached(state, settings.rounds, i + 1, 'anomaly')) await setPlanCard(code, i, fresh[i]);
  }
});
$('#roundsSeg').querySelectorAll('button').forEach((b) => {
  b.onclick = act(() => setRounds(code, Number(b.dataset.n)));
});

// ── 異常卡清單（每回合一個下拉選單） ──
function renderPlan() {
  const covered = new Set(plan.flatMap((id) => cardById(id)?.hits || []));
  $('#planList').replaceChildren(...plan.map((id, i) => {
    const locked = !['lobby', 'intro'].includes(state.phase) && reached(state, settings.rounds, i + 1, 'anomaly');
    const sel = h('select', { style: 'font-size:16px;padding:6px;border-radius:8px;flex:1 1 0;width:0;min-width:0', disabled: locked });
    for (const c of CARDS) {
      const o = h('option', { value: c.id }, `#${c.id} ${c.title.zh}（打中 ${c.hits.join('、')}）`);
      if (c.id === Number(id)) o.selected = true;
      sel.append(o);
    }
    sel.onchange = act(() => setPlanCard(code, i, sel.value));
    return h('div', { style: 'display:flex;gap:8px;align-items:center' },
      h('b', { style: 'white-space:nowrap' }, `第 ${i + 1} 回合`), sel, locked ? h('span', { title: '已經發表，不能改' }, '🔒') : '');
  }), h('div', { style: `font-size:14px;color:${covered.size === 4 ? 'var(--ok)' : 'var(--bad)'}` },
    covered.size === 4 ? '✓ 每組至少被打中一次' : `⚠️ 有組別整場都沒被打中：${TEAM_IDS.filter((x) => !covered.has(x)).join('、')}`));
}

// ── 提問匿名開關 ──
$('#btnAnon').onclick = act(() => update(r(`rooms/${code}/meta/settings`), { anonymousQuestions: settings.anonymousQuestions === false }));

// ── 論壇問答：點題 ──
function renderQA() {
  const show = state.phase === 'qa';
  $('#qaCard').hidden = !show;
  if (!show) return;
  const qs = rounds[state.round]?.questions || {};
  const picked = pickedQuestions(qs);
  const goal = settings.questionsPerRound || 2;
  $('#qaPicked').textContent = `已點 ${picked.length} / ${goal} 題${picked.length >= goal ? '（夠了，也可以再多點）' : ''}`;
  const list = sortQuestions(qs);
  if (!list.length) { $('#qaList').replaceChildren(h('div', { style: 'color:var(--ink-soft)' }, '還沒有人發問。')); return; }
  $('#qaList').replaceChildren(...list.map((q) => {
    const blocked = !q.picked && targetPicked(qs, q.to, q.id);
    const btn = q.picked
      ? h('button', { class: 'btn', style: 'white-space:nowrap', onclick: act(() => unpickQuestion(code, state.round, q.id)) }, '撤銷')
      : h('button', { class: 'btn primary', style: 'white-space:nowrap', disabled: blocked, title: blocked ? `${q.to} 組已被點過` : '', onclick: act(() => pickQuestion(code, state.round, q.id)) }, '點這題');
    const ans = q.answer ? (q.answer.oral ? '🎤 口頭回答' : `💬 ${q.answer.text}`) : (q.picked ? '⏳ 等待回答' : '');
    const qt = questionText(q);
    return h('div', { style: `display:grid;grid-template-columns:auto 1fr auto;gap:8px;align-items:center;padding:8px;border:1px solid var(--line);border-radius:10px;background:${q.picked ? '#fffbea' : '#fff'}` },
      h('b', { style: 'font-size:18px;text-align:center;min-width:2em' }, `👍${voteCount(q)}`),
      h('div', { style: 'min-width:0' },
        h('div', { style: 'font-size:13px;color:var(--ink-soft)' }, `${q.from} 組 → `, h('span', { class: 'team-chip', style: teamVars(q.to) }, q.to), blocked ? '（已被點過）' : ''),
        h('div', { style: 'font-weight:700' }, typeof qt === 'string' ? qt : qt.zh),
        ans ? h('div', { style: 'font-size:14px;color:var(--accent)' }, ans) : ''),
      btn);
  }));
}

// ── 同儕審查：裁決平手／覆寫 ──
const RV_SHORT = { progressive: '🌱 進步', adhoc: '🩹 特設', core: '🔥 改硬核' };
function renderReviewPanel() {
  const show = state.phase === 'review' || state.phase === 'lab';
  $('#rvCard').hidden = !show;
  if (!show) return;
  const rd = rounds[state.round] || {};
  const targets = reviewTargets(rd.papers);
  if (!targets.length) { $('#rvList').replaceChildren(h('div', { style: 'color:var(--ink-soft)' }, '這回合沒有需要審查的稿件。')); return; }
  $('#rvList').replaceChildren(...targets.map((id) => {
    const t = tally(rd.reviews?.[id]);
    const o = rd.overrides?.[id];
    const v = rd.verdicts?.[id];
    const rev = rd.revisions?.[id];
    const c = t.count;
    const counts = `改硬核 有${c.core.yes}/沒有${c.core.no}　新預測 有${c.prediction.yes}/沒有${c.prediction.no}　可檢驗 能${c.testable.yes}/不能${c.testable.no}`;
    const needs = !o && (t.result === 'tie' || t.result === 'none');
    const status = v ? `正式結果：${RESULTS[v.result].icon} ${RESULTS[v.result].label.zh}${v.by === 'chair' ? '（主席）' : ''}`
      : `投票結果：${RESULTS[t.result].icon} ${RESULTS[t.result].label.zh}${o ? `　→ 主席裁決：${RV_SHORT[o]}` : ''}`;
    const btns = ['progressive', 'adhoc', 'core'].map((res) => h('button', {
      class: 'btn' + (o === res ? ' primary' : ''), style: 'padding:.4em .6em;font-size:15px',
      onclick: act(() => setOverride(code, state.round, id, o === res ? null : res)),
    }, RV_SHORT[res]));
    return h('div', { style: `padding:10px;border:${needs ? '3px solid var(--gold)' : '1px solid var(--line)'};border-radius:10px;background:#fff` },
      h('div', { style: 'display:flex;gap:8px;align-items:center;margin-bottom:4px' },
        h('span', { class: 'team-chip', style: teamVars(id) }, id),
        h('b', {}, teams[id]?.name || ''),
        h('span', { style: 'margin-left:auto;font-size:13px;color:var(--ink-soft)' }, `${t.n} 組已審查`)),
      h('div', { style: 'font-size:13px;color:var(--ink-soft)' }, counts),
      t.reasons.length ? h('div', { style: 'font-size:13px;color:var(--ink-soft)' }, '理由：' + t.reasons.join('／')) : '',
      h('div', { style: `font-weight:700;margin:4px 0;color:${needs ? '#7a5b00' : 'var(--ink)'}` }, needs ? `⚖️ ${t.result === 'tie' ? '平手' : '沒有人審查'}，請按一個結果` : status),
      rev ? h('div', { style: 'font-weight:700;color:var(--accent)' }, rev.action === 'abandon' ? '🏳️ 這組宣布放棄綱領' : `✏️ 已修改：${rev.text}`) : '',
      h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, btns, o ? h('span', { style: 'font-size:13px;color:var(--ink-soft);align-self:center' }, '（再按一次取消）') : ''));
  }));
}

// ── 實驗判定 ──
const JUDGE = { match: '✅ 符合真相', mismatch: '❌ 不符合', irrelevant: '➖ 無關' };
{
  const odds = settings.labOdds || DEFAULTS.labOdds;
  for (const g of JUDGING_GUIDE) $('#labGuide').append(h('li', {}, g));
  for (const k of Object.keys(JUDGE)) $('#labGuide').append(h('li', {}, `${JUDGE[k]}：成立 ${odds[k].success}%／否證 ${odds[k].fail}%／不確定 ${odds[k].unsure}%`));
}
function renderLab() {
  const show = state.phase === 'lab';
  $('#labCard').hidden = !show;
  if (!show) return;
  const rd = rounds[state.round] || {};
  const eligible = labEligible(rd);
  const c = card();
  if (!eligible.length) { $('#labList').replaceChildren(h('div', { style: 'color:var(--ink-soft)' }, '這回合沒有通過審查（進步的修改）的組，沒有實驗要做。')); return; }
  $('#labList').replaceChildren(...eligible.map((id) => {
    const e = rd.lab?.[id];
    const p = rd.papers?.[id] || {};
    let body;
    if (!e) body = h('div', { style: 'color:var(--ink-soft)' }, `可以送驗，等這組決定是否花經費（目前 💰${teams[id]?.funds ?? 0}）`);
    else if (e.status === 'cancelled') body = h('div', { style: 'color:var(--ink-soft)' }, '時間到沒做，經費已退回');
    else if (e.status === 'rolled') body = h('div', { style: 'font-weight:800' }, `🎲 結果：${OUTCOMES[e.outcome].icon} ${OUTCOMES[e.outcome].short.zh}`);
    else body = h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:6px' }, Object.keys(JUDGE).map((k) =>
      h('button', { class: 'btn' + (k === 'match' ? ' primary' : ''), style: 'padding:.5em .3em;font-size:15px',
        onclick: act(async () => { await runExperiment(code, state.round, id, k, settings.labOdds); }) }, JUDGE[k])));
    return h('div', { style: `padding:10px;border:${e?.status === 'requested' ? '3px solid var(--gold)' : '1px solid var(--line)'};border-radius:10px;background:#fff` },
      h('div', { style: 'display:flex;gap:8px;align-items:center;margin-bottom:4px' },
        h('span', { class: 'team-chip', style: teamVars(id) }, id), h('b', {}, teams[id]?.name || ''),
        e?.status === 'requested' ? h('span', { class: 'badge', style: 'margin-left:auto' }, '⏳ 等你判定') : ''),
      h('div', { style: 'font-weight:700;margin-bottom:4px' }, `🔭 ${testText(p)}`),
      c ? h('div', { style: 'font-size:13px;color:var(--ink-soft);margin-bottom:6px' }, `本回合異常卡真相：${CARD_TRUTH[c.id]}`) : '',
      body);
  }));
}

// ── 畫面 ──
// ── 結局：表決狀況、揭曉真相、討論題目 ──
const STATUS_ZH = { progressive: '📈 進步的', degenerating: '📉 退化的', watch: '👀 待觀察', abandoned: '🏳️ 已放棄' };
const VOTE_ZH = { keep: '👍 保留', drop: '👎 淘汰', tie: '⚖️ 平手', none: '… 還沒有票' };
function renderEndPanel() {
  const phase = state.phase;
  const show = ['verdict', 'reveal', 'discuss', 'end'].includes(phase);
  $('#endCard').hidden = !show;
  if (!show) return;
  const sum = summary(teams, rounds, assembly);
  const table = h('div', { style: 'display:grid;gap:8px' }, sum.map((s) => {
    const a = s.choice;
    const choice = !a?.at ? '⏳ 還沒送出表決' : a.choice === 'stay' ? '🏠 保留自己的綱領' : `🔀 轉投 ${a.choice} 組`;
    return h('div', { style: `border:2px solid ${s.mismatch ? 'var(--bad)' : 'var(--line)'};border-radius:12px;padding:8px 10px` },
      h('div', { style: 'display:flex;align-items:center;gap:6px;font-weight:800' },
        h('span', { class: 'team-chip', style: teamVars(s.id) }, s.id), teams[s.id]?.name || '',
        s.mismatch ? h('span', { class: 'badge', style: 'margin-left:auto;background:var(--bad);color:#fff' }, '⚠️ 表決≠計分') : ''),
      h('div', { style: 'font-size:14px;margin-top:4px' }, `⭐ ${s.tm.stars || 0} 🩹 ${s.tm.patches || 0}　計分：${STATUS_ZH[s.status]}　表決：${VOTE_ZH[s.vote.result]}（👍${s.vote.keep} 👎${s.vote.drop}）`),
      h('div', { style: 'font-size:14px;color:var(--ink-soft)' }, choice, a?.reason ? `　「${a.reason}」` : ''));
  }));
  const parts = [];
  if (phase === 'verdict') {
    parts.push(h('p', { style: 'margin:0 0 8px;font-weight:700' }, `已表決：${votedCount(assembly)} / 4 組`), table);
  }
  if (phase === 'reveal') {
    parts.push(
      h('p', { style: 'margin:0 0 8px;color:var(--ink-soft);font-size:14px' }, '按下去之前，主畫面和手機都看不到真相。'),
      reveal
        ? h('div', { style: 'display:grid;gap:8px' }, h('div', { class: 'badge', style: 'justify-self:start' }, '✅ 真相已經在大螢幕上'),
          h('button', { class: 'btn', onclick: act(() => hideReveal(code)) }, '↩️ 收回真相'))
        : h('button', { class: 'btn primary big', style: 'width:100%', onclick: act(() => publishReveal(code, HIDDEN_TRUTH, TEAM_TRUTH)) }, '🌌 揭曉真相（送上大螢幕）'),
      h('details', { style: 'margin-top:8px' }, h('summary', {}, '各組總結'), table));
  }
  if (phase === 'discuss') {
    parts.push(
      h('button', { class: 'btn', style: 'width:100%;margin-bottom:8px', onclick: act(() => setDiscussMore(code, !state.more)) },
        state.more ? '➖ 只顯示前 3 題' : `➕ 顯示更多討論問題（共 ${DISCUSSION.length} 題）`),
      h('ol', { style: 'margin:0;padding-left:1.3em;display:grid;gap:6px' }, DISCUSSION.map((q, i) =>
        h('li', { style: i >= 3 && !state.more ? 'color:var(--ink-soft)' : 'font-weight:700' }, q.zh))),
      h('details', { style: 'margin-top:8px' }, h('summary', {}, '各組總結（表決 vs 計分）'), table));
  }
  if (phase === 'end') parts.push(table);
  $('#endTitle').textContent = { verdict: '🗳️ 年會表決狀況', reveal: '🌌 揭曉真相', discuss: '💭 討論問題', end: '🎉 最終結果' }[phase];
  $('#endBody').replaceChildren(...parts);
}

// ⚙️ 遊戲設定：打開卡片時才產生表單（編輯中不會被即時更新蓋掉）
$('#setCard').addEventListener('toggle', () => { if ($('#setCard').open) renderSettings(); });
function renderSettings() {
  const started = !['lobby', 'intro'].includes(state.phase);
  $('#setBody').replaceChildren(settingsForm(settings, async (x) => {
    const patch = {};
    for (const [k, v] of Object.entries(x)) patch[`meta/settings/${k}`] = v;
    // 還沒開始遊戲：開局經費直接套用到四組
    if (!started) for (const id of TEAM_IDS) patch[`teams/${id}/funds`] = x.startingFunds;
    await update(r(`rooms/${code}`), patch);
  }, { locked: { funds: started } }));
}

function render() {
  renderEndPanel();
  renderLab();
  renderReviewPanel();
  $('#btnAnon').textContent = settings.anonymousQuestions === false ? '🙋 提問目前：具名（按一下改匿名）' : '🕶 提問目前：匿名（按一下改具名）';
  renderQA();
  const inLobby = state.phase === 'lobby';
  const inIntro = state.phase === 'intro';
  const ended = state.phase === 'end';
  $('#introBox').hidden = !inIntro;
  if (inIntro) {
    const i = Math.min(state.slide || 0, HOW_TO_PLAY.length - 1);
    $('#introNow').textContent = `${HOW_TO_PLAY[i].part === 'rules' ? '規則預覽' : '情境帶入'}・第 ${i + 1} / ${HOW_TO_PLAY.length} 張：${HOW_TO_PLAY[i].icon} ${HOW_TO_PLAY[i].title.zh}`;
    $('#btnPrevSlide').disabled = i === 0;
    const last = i >= HOW_TO_PLAY.length - 1;
    $('#btnNextSlide').textContent = last ? '▶ 開始第 1 回合' : '下一張 ▶';
    $('#btnIntroPause').hidden = last;
    $('#btnIntroPause').textContent = state.pausedLeft != null ? '▶ 繼續自動播放' : '⏸ 暫停自動播放';
    $('#btnSkipIntro').hidden = last;
  }
  $('#btnStart').hidden = !inLobby;
  $('#startHint').hidden = !inLobby;
  $('#flowPhase').textContent = `${PHASE_ICONS[state.phase] || ''} ${state.round ? `R${state.round} · ` : ''}${zh(PHASE_LABELS[state.phase]) || state.phase}`;
  const nx = nextOf(state, settings.rounds);
  $('#flowNext').textContent = nx ? `下一個：${nx.round ? `R${nx.round} · ` : ''}${zh(PHASE_LABELS[nx.phase])}` : '（議程已結束）';
  $('#lobbyBox').hidden = !(inLobby || inIntro);
  $('#gameBox').hidden = inLobby || inIntro || ended;
  $('#btnPause').textContent = state.pausedLeft != null ? '▶ 繼續' : '⏸ 暫停';
  $('#roundsSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.n) === settings.rounds));
  $('#roundsWarn').hidden = settings.rounds !== 3;

  // 論文發表：下一篇
  const presenting = state.phase === 'present';
  $('#btnPresent').hidden = !presenting;
  if (presenting) {
    const o = presentOrder(rounds[state.round]?.papers, card());
    const i = state.presentIdx || 0;
    $('#btnPresent').textContent = i >= o.length ? '📄 顯示全部論文' : `📄 翻開下一篇（${i + 1}/${o.length}：${o[i]} 組）`;
    $('#btnPresent').disabled = i > o.length;
  }

  // 主席台詞
  const c = card();
  const data = { round: state.round, total: settings.rounds };
  if (c) { data.card = c.title; data.hit = teamList(c.hits); }
  const lines = state.phase === 'intro' ? [HOW_TO_PLAY[Math.min(state.slide || 0, HOW_TO_PLAY.length - 1)].chair] : (state.phase === 'lobby' && TEAM_IDS.every((id) => teams[id]?.joined) ? CHAIR_LINES.lobby_all : [...(CHAIR_LINES[state.phase] || []), ...(state.phase === 'verdict' && summary(teams, rounds, assembly).some((x) => x.mismatch) ? CHAIR_LINES.mismatch : [])]);
  $('#chairPreview').replaceChildren(...lines.map((l) => h('div', {}, fill(l, data))));

  $('#teamList').replaceChildren(...TEAM_IDS.map((id) => {
    const tm = teams[id] || {};
    const online = presence[id] && Object.keys(presence[id]).length > 0;
    const p = rounds[state.round]?.papers?.[id];
    const status = state.phase === 'write' ? (p ? (p.kind === 'skip' ? '跳過' : '已投稿') : '撰寫中') : '';
    return h('li', {},
      h('span', { class: 'team-chip', style: teamVars(id) }, id),
      h('span', { class: 'dot' + (online ? ' on' : '') }),
      tm.joined ? tm.name : h('span', { style: 'color:var(--ink-soft)' }, '尚未報到'),
      status ? h('span', { class: 'badge' }, status) : '',
      h('span', { style: 'margin-left:auto;font-weight:700' }, `💰${tm.funds ?? 0} ⭐${tm.stars ?? 0} 🩹${tm.patches ?? 0}`));
  }));
  renderPlan();
}

tick(() => {
  const left = timeLeft(state);
  $('#flowTimer').textContent = fmtLeft(left) + (state.pausedLeft != null ? '（暫停）' : '');
  $('#flowTimer').classList.toggle('over', left === 0);
});

watch(`rooms/${code}/state`, (v) => { state = v || { phase: 'lobby', round: 0 }; render(); });
watch(`rooms/${code}/meta/settings`, (v) => { settings = complete(v || {}); render(); });
watch(`rooms/${code}/teams`, (v) => { teams = v || {}; render(); });
watch(`rooms/${code}/presence`, (v) => { presence = v || {}; render(); });
watch(`rooms/${code}/plan`, (v) => { plan = v || []; render(); });
watch(`rooms/${code}/rounds`, (v) => { rounds = v || {}; render(); });
watch(`rooms/${code}/assembly`, (v) => { assembly = v || {}; render(); });
watch(`rooms/${code}/reveal`, (v) => { reveal = v || null; render(); });
