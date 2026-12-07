// =====================================================================
//  sound.js ── 投影主畫面的音效與倒數音樂
//  全部用瀏覽器內建的 Web Audio 即時合成，不需要任何音檔（也沒有版權問題）。
//
//  用法（host.js）：
//    sound.music(0~3)   倒數背景音樂的緊張程度：0 關、1 低、2 中、3 最後衝刺
//    sound.play('名稱')  播一個短音效，名稱見下面的 FX
//    sound.cycle()      切換 大聲 → 小聲 → 靜音
//
//  瀏覽器規定：使用者要先在頁面上點一下或按一個鍵，網頁才能發出聲音。
// =====================================================================

const MODES = {
  on: { vol: 0.9, label: '🔊 Sound' },
  quiet: { vol: 0.35, label: '🔉 Quiet' },
  off: { vol: 0, label: '🔇 Muted' },
};
const ORDER = ['on', 'quiet', 'off'];

let mode = localStorage.getItem('lk_sound') || 'on';
if (!MODES[mode]) mode = 'on';
let ctx = null;
let master = null;
let musicBus = null;
let noiseBuf = null;
const listeners = new Set();

const unlocked = () => !!ctx && ctx.state === 'running';
const notify = () => listeners.forEach((fn) => fn());

function init() {
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.connect(ctx.destination);
  master = ctx.createGain();
  master.gain.value = MODES[mode].vol;
  master.connect(comp);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.55;
  musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  ctx.onstatechange = notify;
}

// 第一次點擊或按鍵時打開聲音
function unlock() {
  init();
  if (ctx && ctx.state !== 'running') ctx.resume().then(notify).catch(() => {});
}
addEventListener('pointerdown', unlock, true);
addEventListener('keydown', unlock, true);
init(); // 有些瀏覽器若之前互動過，會直接允許

// ── 基本樂器 ─────────────────────────────────────────────────
function tone(freq, t, dur, { type = 'sine', vol = 0.3, attack = 0.005, out = master, cutoff = 0, slideTo = 0 } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (cutoff) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    o.connect(f);
    node = f;
  }
  node.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}
function noise(t, dur, { vol = 0.2, hp = 6000, out = master } = {}) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = hp;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.05);
}
const kick = (t, vol = 0.8, out = master) => tone(110, t, 0.28, { vol, slideTo: 38, out });
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const chord = (notes, t, dur, opts) => notes.forEach((n, i) => tone(hz(n), t + i * (opts?.strum || 0), dur, opts));

// ── 短音效 ───────────────────────────────────────────────────
const FX = {
  // 有一組報到
  join(t) { tone(hz(76), t, 0.15, { type: 'triangle', vol: 0.35 }); tone(hz(83), t + 0.09, 0.35, { type: 'triangle', vol: 0.35 }); },
  // 四組都到齊
  allJoined(t) { chord([60, 64, 67, 72], t, 0.9, { type: 'triangle', vol: 0.22, strum: 0.08 }); },
  // 換階段
  phase(t) {
    chord([69, 73, 76], t, 0.5, { type: 'sine', vol: 0.28, strum: 0.11 });
    tone(hz(81), t + 0.33, 0.9, { type: 'sine', vol: 0.22 });
  },
  // 新回合（出現新的異常現象）
  round(t) {
    kick(t, 0.7);
    chord([57, 60, 64], t, 1.4, { type: 'sawtooth', vol: 0.08, cutoff: 900, attack: 0.08 });
    tone(hz(45), t, 1.6, { type: 'triangle', vol: 0.3 });
  },
  // 有一組投稿
  submit(t) { tone(hz(84), t, 0.25, { type: 'sine', vol: 0.25 }); tone(hz(91), t + 0.06, 0.3, { type: 'sine', vol: 0.15 }); },
  // 有人提問
  question(t) { tone(hz(72), t, 0.12, { type: 'square', vol: 0.06, cutoff: 2500 }); tone(hz(79), t + 0.07, 0.18, { type: 'square', vol: 0.06, cutoff: 2500 }); },
  // 翻下一篇論文
  flip(t) { noise(t, 0.18, { vol: 0.25, hp: 2500 }); tone(hz(67), t + 0.05, 0.2, { type: 'triangle', vol: 0.15 }); },
  // ＋30 秒
  addTime(t) { tone(hz(72), t, 0.1, { type: 'triangle', vol: 0.25 }); tone(hz(79), t + 0.08, 0.1, { type: 'triangle', vol: 0.25 }); tone(hz(84), t + 0.16, 0.2, { type: 'triangle', vol: 0.25 }); },
  // 暫停／繼續
  pause(t) { tone(hz(64), t, 0.25, { type: 'sine', vol: 0.25, slideTo: hz(57) }); },
  resume(t) { tone(hz(57), t, 0.25, { type: 'sine', vol: 0.25, slideTo: hz(64) }); },
  // 最後 10 秒每秒一聲（最後 3 秒比較高）
  tick(t, n) { tone(n <= 3 ? 1320 : 880, t, 0.09, { type: 'square', vol: n <= 3 ? 0.14 : 0.08, cutoff: 3000 }); },
  // 時間到
  timeUp(t) {
    tone(hz(45), t, 2.2, { type: 'sawtooth', vol: 0.18, cutoff: 700 });
    tone(hz(52), t, 2.2, { type: 'sawtooth', vol: 0.12, cutoff: 700 });
    tone(hz(69), t, 1.8, { type: 'sine', vol: 0.3 });
    kick(t, 0.9);
  },
  // 實驗室擲骰：轉動時每一下
  dieTick(t) { noise(t, 0.04, { vol: 0.35, hp: 3000 }); tone(1800 + Math.random() * 600, t, 0.03, { type: 'square', vol: 0.03 }); },
  success(t) { chord([60, 64, 67, 72], t, 1.2, { type: 'triangle', vol: 0.22, strum: 0.07 }); tone(hz(84), t + 0.3, 1, { type: 'sine', vol: 0.18 }); },
  fail(t) { tone(hz(55), t, 0.9, { type: 'sawtooth', vol: 0.18, cutoff: 900, slideTo: hz(43) }); kick(t, 0.7); },
  unsure(t) { tone(hz(62), t, 0.6, { type: 'sine', vol: 0.2, slideTo: hz(63) }); tone(hz(68), t + 0.2, 0.7, { type: 'sine', vol: 0.15, slideTo: hz(67) }); },
  // 揭曉真相
  reveal(t) {
    tone(hz(38), t, 3.5, { type: 'sine', vol: 0.4, attack: 0.4 });
    noise(t, 2.5, { vol: 0.08, hp: 4000 });
    [62, 69, 74, 76, 81].forEach((n, i) => tone(hz(n), t + 0.5 + i * 0.28, 2.4 - i * 0.2, { type: 'sine', vol: 0.18, attack: 0.05 }));
  },
  // 閉幕
  end(t) { chord([60, 64, 67], t, 0.6, { type: 'triangle', vol: 0.2 }); chord([65, 69, 72], t + 0.45, 0.6, { type: 'triangle', vol: 0.2 }); chord([67, 71, 74, 79], t + 0.9, 1.8, { type: 'triangle', vol: 0.22, strum: 0.04 }); },
};

function play(name, arg) {
  if (!unlocked() || mode === 'off' || !FX[name]) return;
  FX[name](ctx.currentTime + 0.02, arg);
}

// ── 倒數背景音樂 ─────────────────────────────────────────────
// A 小調的低音頑固音型＋心跳鼓＋滴答聲；越接近時間到，速度越快、聲部越多。
const BARS = [
  { bass: 33, arp: [57, 60, 64, 69] },  // Am
  { bass: 33, arp: [57, 60, 64, 72] },  // Am
  { bass: 29, arp: [53, 57, 60, 65] },  // F
  { bass: 28, arp: [52, 56, 59, 64] },  // E（升 G，製造懸疑）
];
const TEMPO = [0, 96, 112, 132];
let level = 0;
let step = 0;
let nextAt = 0;
let timer = null;

function scheduleStep(t, s) {
  const bar = BARS[Math.floor(s / 16) % BARS.length];
  const i = s % 16;
  const out = musicBus;
  // 低音：每個八分音符一下
  if (i % 2 === 0) tone(hz(bar.bass), t, 0.22, { type: 'triangle', vol: 0.32, out });
  if (i % 4 === 0) tone(hz(bar.bass + 12), t, 0.12, { type: 'square', vol: 0.05, cutoff: 600, out });
  // 心跳鼓
  const beats = level >= 2 ? [0, 3, 8, 11] : [0, 3];
  if (beats.includes(i)) kick(t, i % 8 === 0 ? 0.55 : 0.35, out);
  // 滴答聲
  if (level === 1 ? i % 4 === 2 : level === 2 ? i % 2 === 1 : true) noise(t, 0.03, { vol: level === 3 ? 0.07 : 0.09, hp: 7000, out });
  // 琶音（中、高緊張度才有）
  if (level >= 2) {
    const n = bar.arp[i % 4] + (level === 3 && i >= 8 ? 12 : 0);
    tone(hz(n), t, 0.14, { type: 'sawtooth', vol: level === 3 ? 0.06 : 0.045, cutoff: level === 3 ? 2400 : 1400, out });
  }
  // 最後衝刺：高音持續顫音
  if (level === 3 && i % 2 === 0) tone(hz(bar.arp[3] + 12), t, 0.1, { type: 'triangle', vol: 0.04, out });
}

function scheduler() {
  if (!unlocked() || level === 0) return;
  if (nextAt < ctx.currentTime - 0.1) nextAt = ctx.currentTime + 0.05; // 剛解鎖或分頁在背景時，不要補播一大串
  while (nextAt < ctx.currentTime + 0.12) {
    scheduleStep(nextAt, step++);
    nextAt += 60 / TEMPO[level] / 4;
  }
}

function music(lv) {
  lv = Math.max(0, Math.min(3, lv | 0));
  if (lv === level) return;
  const was = level;
  level = lv;
  if (!ctx) return;
  if (lv === 0) {
    clearInterval(timer); timer = null;
    musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    return;
  }
  if (was === 0) {
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setValueAtTime(0.55, ctx.currentTime);
    step = 0;
    nextAt = ctx.currentTime + 0.05;
    timer = setInterval(scheduler, 25);
  }
}
// 解鎖前就要求播放的話，解鎖後補開
listeners.add(() => { if (unlocked() && level && !timer) { const lv = level; level = 0; music(lv); } });

function setMode(m) {
  mode = m;
  localStorage.setItem('lk_sound', m);
  if (master) master.gain.setTargetAtTime(MODES[m].vol, ctx.currentTime, 0.05);
  notify();
}

export const sound = {
  play,
  music,
  cycle: () => { unlock(); setMode(ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length]); },
  label: () => (unlocked() ? MODES[mode].label : '🔈 Click to enable sound'),
  onChange: (fn) => { listeners.add(fn); fn(); },
};
