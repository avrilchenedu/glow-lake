// =====================================================================
//  game.js ── 流程引擎：階段順序、倒數計時、主持人按鈕的動作
// =====================================================================
import { r, get, update, serverNow } from './firebase.js';
import { TEAM_IDS } from './common.js';
import { DEFAULTS } from './config.js';
import { HOW_TO_PLAY } from './content.js';
import { onExit, ensurePlan } from './phases.js';

// 每一回合依序經過的階段
export const ROUND_PHASES = ['anomaly', 'write', 'present', 'qa', 'review', 'lab'];

// 整場遊戲的議程：報到 → 遊戲說明 → 每回合 6 個階段 → 判決 → 揭曉 → 討論 → 閉幕
export function agenda(rounds) {
  const list = [{ phase: 'lobby', round: 0 }, { phase: 'intro', round: 0 }];
  for (let i = 1; i <= rounds; i++) for (const p of ROUND_PHASES) list.push({ phase: p, round: i });
  for (const p of ['verdict', 'reveal', 'discuss', 'end']) list.push({ phase: p, round: 0 });
  return list;
}

export function indexOf(state, rounds) {
  return agenda(rounds).findIndex((a) => a.phase === state.phase && a.round === (state.round || 0));
}
export function nextOf(state, rounds) {
  const list = agenda(rounds);
  return list[indexOf(state, rounds) + 1] || null;
}
// 某回合的某階段是不是已經開始（或過了）
export function reached(state, rounds, round, phase) {
  const target = agenda(rounds).findIndex((a) => a.phase === phase && a.round === round);
  return indexOf(state, rounds) >= target;
}

// 剩下幾秒（沒有倒數的階段回傳 null）
export function timeLeft(state) {
  if (!state) return null;
  if (state.pausedLeft != null) return state.pausedLeft;
  if (!state.endsAt) return null;
  return Math.max(0, (state.endsAt - serverNow()) / 1000);
}

// ── 主持人動作 ──────────────────────────────────────────────
export async function goTo(code, target, settings = DEFAULTS) {
  const sec = (settings.timers || {})[target.phase];
  await update(r(`rooms/${code}/state`), {
    phase: target.phase,
    round: target.round,
    endsAt: sec ? serverNow() + sec * 1000 : null,
    pausedLeft: null,
    presentIdx: null,
    slide: null,
    startedAt: serverNow(),
  });
}

export async function startGame(code, settings) {
  await ensurePlan(code, settings.rounds);
  await goTo(code, { phase: 'anomaly', round: 1 }, settings);
}

// 「下一階段」會先做這個階段的結算（onExit）；「跳過」不會
export async function next(code, state, settings, { skip = false } = {}) {
  const target = nextOf(state, settings.rounds);
  if (!target) return;
  if (!skip && onExit[state.phase]) await onExit[state.phase]({ code, state, settings });
  if (target.phase === 'intro') return setSlide(code, state, settings, 0);
  if (state.phase === 'intro') return startGame(code, settings);
  await goTo(code, target, settings);
}

export async function addTime(code, state, sec = 30) {
  if (state.pausedLeft != null) {
    await update(r(`rooms/${code}/state`), { pausedLeft: state.pausedLeft + sec });
  } else {
    const base = Math.max(state.endsAt || 0, serverNow());
    await update(r(`rooms/${code}/state`), { endsAt: base + sec * 1000 });
  }
}

export async function togglePause(code, state) {
  if (state.pausedLeft != null) {
    await update(r(`rooms/${code}/state`), { endsAt: serverNow() + state.pausedLeft * 1000, pausedLeft: null });
  } else if (state.endsAt) {
    await update(r(`rooms/${code}/state`), { pausedLeft: Math.ceil(timeLeft(state)), endsAt: null });
  }
}

// 遊戲說明：換到第 i 張投影片。每張有自己的秒數（sec），時間到主畫面會自動換下一張；
// 最後一張沒有秒數，等主持人按「開始第 1 回合」。超過最後一張就直接開始第 1 回合。
export async function setSlide(code, state, settings, i) {
  const total = HOW_TO_PLAY.length;
  if (i >= total) return startGame(code, settings);
  i = Math.max(0, i);
  const sec = HOW_TO_PLAY[i].sec;
  await update(r(`rooms/${code}/state`), {
    phase: 'intro', round: 0, slide: i,
    endsAt: sec ? serverNow() + sec * 1000 : null,
    pausedLeft: null, presentIdx: null, startedAt: serverNow(),
  });
}
// 報到完成 → 開始播放遊戲說明（第一張）
export const startIntro = (code, settings) => setSlide(code, {}, settings, 0);

// 論文發表：翻開下一篇（total = 這回合要發表的篇數）
export async function presentNext(code, state, total) {
  const i = Math.min((state.presentIdx || 0) + 1, total + 1);
  await update(r(`rooms/${code}/state`), { presentIdx: i });
}

export async function setRounds(code, n) {
  await update(r(`rooms/${code}/meta/settings`), { rounds: n });
  await ensurePlan(code, n, true);
}

// 重置房間：回到報到畫面。各組名稱保留，分數與遊戲紀錄清空，重新抽卡。
export async function resetRoom(code) {
  const settings = { ...DEFAULTS, ...((await get(r(`rooms/${code}/meta/settings`))).val() || {}) };
  const patch = {
    state: { phase: 'lobby', round: 0 },
    rounds: null, questions: null, assembly: null, reveal: null,
  };
  for (const id of TEAM_IDS) {
    patch[`teams/${id}/funds`] = settings.startingFunds;
    patch[`teams/${id}/stars`] = 0;
    patch[`teams/${id}/patches`] = 0;
    patch[`teams/${id}/abandoned`] = null;
  }
  await update(r(`rooms/${code}`), patch);
  await ensurePlan(code, settings.rounds, true);
}

// 倒數顯示用：每 0.25 秒呼叫一次 cb()
export function tick(cb) {
  cb();
  return setInterval(cb, 250);
}
