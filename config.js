// =====================================================================
//  config.js ── 遊戲參數與 Firebase 連線設定
// =====================================================================

// Firebase 連線設定（從 Firebase 主控台 › 專案設定 › 你的應用程式 複製）
// 這些值本來就會出現在網頁裡，不是密碼；真正保護資料的是「安全規則」。
export const FIREBASE_SDK_VERSION = '13.4.0';
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAnfGhGO_FSRtXsDkDsE6gJ5ILhCmMcbFI',
  authDomain: 'lakatos-game.firebaseapp.com',
  databaseURL: 'https://lakatos-game-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'lakatos-game',
  storageBucket: 'lakatos-game.firebasestorage.app',
  messagingSenderId: '483354691644',
  appId: '1:483354691644:web:df09a13c8b21bf734f1b39',
};

export const DEFAULTS = {
  rounds: 2,                 // 回合數（2 或 3）
  startingFunds: 2,          // 開局經費
  anonymousQuestions: true,  // 問題牆是否匿名
  questionsPerRound: 2,      // 每回合主席預設點幾題
  hypothesisMaxChars: 80,    // 輔助假說字數上限
  reasonMaxChars: 20,        // 特設理由字數上限

  // 每個階段的倒數秒數
  timers: {
    lobby: 120,
    anomaly: 30,
    write: 120,
    present: 60,
    qa: 120,
    review: 90,
    lab: 60,
    verdict: 120,
    reveal: 120,
    discuss: 420,
  },

  // 實驗機率（百分比，每一列加起來要是 100）
  labOdds: {
    match:      { success: 75, fail: 10, unsure: 15 }, // 符合真相
    mismatch:   { success: 15, fail: 65, unsure: 20 }, // 不符合
    irrelevant: { success: 40, fail: 30, unsure: 30 }, // 無關
  },
};
