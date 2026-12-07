// =====================================================================
//  truth.js ── 隱藏真相與主持人小抄（只有 control.html 會讀這個檔案）
// ---------------------------------------------------------------------
//  主畫面和學生手機的程式都不會載入這個檔案。
//  揭曉時，控制頁才會把 HIDDEN_TRUTH 和 TEAM_TRUTH 送上主畫面，
//  所以這兩個是中英對照；其他只給主持人看的部分只有中文。
// =====================================================================

export const HIDDEN_TRUTH = {
  title: { zh: '大自然的答案', en: 'Nature\'s Answer' },
  text: {
    zh: '發光的是很小的細菌（學校顯微鏡看不到）。它們在溫暖的水裡長得好，以溫泉、岩石、泥巴帶來的「鐵」為食物，被攪動時會閃一下光。12 年前上游蓋了水壩，水變冷、溫泉變少，所以湖越來越暗。',
    en: 'The glow comes from tiny bacteria, too small for the school microscope. They thrive in warm water and feed on iron brought in by the hot spring, rocks and mud, and they flash when stirred. Twelve years ago a dam was built upstream: the water got colder and the hot spring weaker, so the lake grew dimmer.',
  },
};

// 每組的硬核和真相的關係（主持人參考，揭曉時也會顯示）
export const TEAM_TRUTH = {
  A: {
    zh: '硬核其實是對的（細菌就是生物）。卡 1「顯微鏡看不到」是打中真綱領的異常：堅持下去是合理的。',
    en: 'The hard core was right: bacteria are living things. “Nothing under the microscope” was an anomaly against a true programme, so persisting was reasonable.',
  },
  B: {
    zh: '部分接近：鐵礦物確實重要，但它是細菌的食物，不是發光來源。跟「礦物」有關的預測可能成立，理由卻是錯的。',
    en: 'Partly close: iron minerals matter, but as food for the bacteria, not as the light source. Mineral-based predictions could succeed for the wrong reason.',
  },
  C: {
    zh: '硬核是錯的。月光和發光無關（烏雲、冰下、煮沸都說明這點）。',
    en: 'The hard core was wrong. Moonlight has nothing to do with the glow (clouds, ice and boiling all show this).',
  },
  D: {
    zh: '部分接近：溫泉確實重要（溫暖、帶來鐵），但不是化學反應。跟「溫泉」有關的預測可能成立，理由卻是錯的。',
    en: 'Partly close: the hot spring matters (warmth and iron), but there is no chemical reaction. Hot-spring predictions could succeed for the wrong reason.',
  },
};

// 每張異常卡背後的真相（實驗判定時參考，只給主持人看）
export const CARD_TRUTH = {
  1: '細菌太小，學校顯微鏡看不到。生物假說仍然可能是對的。',
  2: '煮沸殺死了細菌，所以不再發光。這其實是支持「生物」的證據。',
  3: '水壩讓水變冷、溫泉變少，細菌長不好 → 湖變暗。這就是 Fact 3 的真正原因。',
  4: '細菌被攪動時會閃光。',
  5: '跟月亮無關，所以亮度不變。',
  6: '細菌在冰下仍然活著、仍會發光。',
  7: '密封罐裡的細菌還活著，所以繼續發光。和溫泉混合無關。',
  8: '過濾掉了細菌，再怎麼混合都不會發光。',
};

// 實驗判定按鈕的參考準則（只給主持人看）
export const JUDGING_GUIDE = [
  '符合真相：預測的現象在真相裡真的會發生（就算理由不對也算，例如「靠近溫泉越亮」）。',
  '不符合：在真相裡這個現象不會發生。',
  '無關：真相無法判斷這個預測，或預測和發光原因無關。',
];
