// =====================================================================
//  content.js ── 遊戲內容檔（你可以自己修改這個檔案）
//  Game content file (safe to edit)
// ---------------------------------------------------------------------
//  修改小提醒：
//  1. 每段文字都是中英對照：{ zh: '中文', en: 'English' }
//     如果某段只想放中文，en 寫空字串 '' 就好。
//  2. 文字要放在 '單引號' 裡面，每一項後面記得加逗號 ,
//  3. 台詞裡的 {大括號} 會自動換成即時資料，例如 {team} 會變成組名。
//     中文和英文兩邊都要寫同樣的 {大括號}。
//  4. 隱藏真相「不在」這個檔案，在 truth.js（只有主持人控制頁會讀）。
// =====================================================================

export const GAME = {
  title: { zh: '光湖之謎', en: 'The Mystery of Glow Lake' },
  conference: { zh: '第一屆光湖學會年會', en: 'the 1st Annual Meeting of the Glow Lake Society' },
  story: {
    zh: '光湖每晚發出藍光，但越來越暗。四間研究室帶著各自的研究綱領來參加年會。',
    en: 'Every night Glow Lake shines blue, but it keeps getting dimmer. Four labs have come to the meeting, each with its own research programme.',
  },
};

// 已知事實 Known facts
export const FACTS = [
  { id: 1, text: { zh: '只有晚上發光，整座湖都亮。', en: 'It glows only at night, across the whole lake.' } },
  { id: 2, text: { zh: '北岸（溫泉流入處）最亮。', en: 'The north shore, where the hot spring flows in, is the brightest.' } },
  { id: 3, text: { zh: '近 10 年亮度只剩一半。', en: 'Over the past 10 years, the brightness has dropped by half.' } },
];

// 四組研究室：硬核（不能修改）、代表色、圖示
export const TEAMS = {
  A: {
    lab: { zh: '生物發光研究室', en: 'Bioluminescence Lab' }, color: '#2f9e5a', icon: '🦠',
    core: { zh: '光是湖裡的生物發出來的。', en: 'The light is produced by living things in the lake.' },
  },
  B: {
    lab: { zh: '礦物發光研究室', en: 'Mineral Glow Lab' }, color: '#e2791b', icon: '💎',
    core: { zh: '光來自溶在水裡的發光礦物 lumenite。', en: 'The light comes from a glowing mineral, lumenite, dissolved in the water.' },
  },
  C: {
    lab: { zh: '月光儲存研究室', en: 'Moonlight Storage Lab' }, color: '#6b55d6', icon: '🌙',
    core: { zh: '湖水吸收月光，晚上再放出來。', en: 'The water absorbs moonlight and releases it at night.' },
  },
  D: {
    lab: { zh: '化學反應研究室', en: 'Chemical Reaction Lab' }, color: '#d43a3a', icon: '⚗️',
    core: { zh: '光是溫泉水和湖水混合時，化學反應產生的。', en: 'The light is made by a chemical reaction when hot-spring water mixes with lake water.' },
  },
};

// 異常卡牌庫。hits = 主要打中哪幾組
export const CARDS = [
  {
    id: 1, hits: ['A'],
    title: { zh: '顯微鏡下空無一物', en: 'Nothing Under the Microscope' },
    text: { zh: '在學校顯微鏡下看不到任何生物。', en: 'No living things can be seen under the school microscope.' },
  },
  {
    id: 2, hits: ['B', 'C'],
    title: { zh: '煮沸的那一罐', en: 'The Boiled Jar' },
    text: { zh: '湖水煮沸再放涼，就再也不發光。', en: 'Once lake water is boiled and cooled, it never glows again.' },
  },
  {
    id: 3, hits: ['A', 'B', 'C', 'D'],
    title: { zh: '水壩與降溫', en: 'The Dam and the Cooling' },
    text: {
      zh: '12 年前上游蓋了水壩，北岸水溫低了 4°C。大家都要解釋 Fact 3。',
      en: 'A dam was built upstream 12 years ago, and the north shore is now 4°C colder. Every lab must explain Fact 3.',
    },
  },
  {
    id: 4, hits: ['B', 'C'],
    title: { zh: '攪動的水', en: 'Stirred Water' },
    text: { zh: '船槳划過的地方，光會突然變亮一下。', en: 'Where an oar stirs the water, the light suddenly flashes brighter.' },
  },
  {
    id: 5, hits: ['C'],
    title: { zh: '烏雲的一個月', en: 'A Month of Clouds' },
    text: { zh: '整整一個月厚雲遮月，光的亮度沒變。', en: 'Thick clouds hid the moon for a whole month, yet the brightness did not change.' },
  },
  {
    id: 6, hits: ['A', 'C'],
    title: { zh: '冰下的紀錄', en: 'Records from Under the Ice' },
    text: { zh: '200 年前的紀錄寫著：冬天結冰時，冰下仍然在發光。', en: 'A record from 200 years ago says the lake still glowed under the ice in winter.' },
  },
  {
    id: 7, hits: ['D'],
    title: { zh: '湖中央的密封罐', en: 'The Sealed Jar from Mid-Lake' },
    text: {
      zh: '從離溫泉很遠的湖中央取水密封，連續幾天都還會發光。',
      en: 'Water sealed in a jar from the middle of the lake, far from the hot spring, keeps glowing for days.',
    },
  },
  {
    id: 8, hits: ['B', 'D'],
    title: { zh: '實驗室混合', en: 'Mixing in the Lab' },
    text: {
      zh: '把過濾乾淨的溫泉水和蒸餾水混合，完全不發光。',
      en: 'Filtered hot-spring water mixed with distilled water does not glow at all.',
    },
  },
];

// 規則小卡（報到時顯示在學生手機上）
export const RULES_CARD = [
  { zh: '🔒 你們的「硬核」不能修改。', en: 'Your hard core cannot be changed.' },
  { zh: '🛡️ 遇到異常時，自己寫一條「輔助假說」保護硬核。', en: 'When an anomaly hits, write your own auxiliary hypothesis to protect the hard core.' },
  { zh: '🔭 好的假說會帶來可以檢驗的「新預測」。', en: 'A good hypothesis brings a new, testable prediction.' },
  { zh: '🩹 只為了圓過去、沒有新預測 → 會被記一個「補丁」。', en: 'A fix with no new prediction (ad hoc) earns a patch.' },
  { zh: '⭐ 實驗成立得星星；星星比補丁多，就是進步的綱領。', en: 'Confirmed experiments earn stars. More stars than patches = a progressive programme.' },
];

// 論壇問答的快捷質詢按鈕
export const QUICK_QUESTIONS = [
  { zh: '這個預測要怎麼檢驗？', en: 'How would you test this prediction?' },
  { zh: '這是不是只為了圓過去？', en: 'Is this just an ad hoc fix?' },
  { zh: '這有沒有偷偷改到你們的硬核？', en: 'Does this secretly change your hard core?' },
];

// 同儕審查的三個檢核問題
export const REVIEW_QUESTIONS = [
  {
    key: 'core', adHocAnswer: 'yes',
    text: { zh: '有沒有改動硬核？', en: 'Does it change the hard core?' },
    yes: { zh: '有', en: 'Yes' }, no: { zh: '沒有', en: 'No' },
  },
  {
    key: 'prediction', adHocAnswer: 'no',
    text: { zh: '有沒有提出新預測？', en: 'Does it make a new prediction?' },
    yes: { zh: '有', en: 'Yes' }, no: { zh: '沒有', en: 'No' },
  },
  {
    key: 'testable', adHocAnswer: 'no',
    text: { zh: '這個預測能不能實際檢驗？', en: 'Can the prediction actually be tested?' },
    yes: { zh: '能', en: 'Yes' }, no: { zh: '不能', en: 'No' },
  },
];

// 大會主席台詞。每個階段 1~2 句。
// 可用的代號：{round} 第幾回合、{total} 總回合數、{card} 異常卡名稱、
// {hit} 被打中的組、{team} 組名、{n} 數量
export const CHAIR_LINES = {
  lobby: [
    { zh: '歡迎各位來到{conference}！請各研究室掃描自己的 QR Code 報到。', en: 'Welcome to {conference}! Each lab, please scan your QR code to check in.' },
  ],
  lobby_all: [
    { zh: '四間研究室都到齊了！年會即將開始。', en: 'All four labs are here! The meeting is about to begin.' },
  ],
  anomaly: [
    { zh: '第 {round} 場議程開始。我們收到一項新發現：「{card}」。', en: 'Session {round} begins. We have a new finding: "{card}".' },
    { zh: '這項發現主要打中了：{hit}。請各研究室準備回應。', en: 'This finding mainly challenges: {hit}. Labs, prepare your responses.' },
  ],
  write: [
    { zh: '請被打中的研究室撰寫保護帶：在不動硬核的前提下，解釋這項發現。', en: 'Challenged labs: write your protective belt. Explain the finding without touching your hard core.' },
    { zh: '沒被打中的研究室，可以提出延伸預測，或選擇跳過。', en: 'Other labs may offer an extended prediction, or skip.' },
  ],
  present: [
    { zh: '論文發表時間。讓我們依序看看各研究室的回應。', en: 'Paper session. Let us hear each lab\'s response in turn.' },
  ],
  present_item: [
    { zh: '接下來是{team}的發表。', en: 'Next: the paper from {team}.' },
  ],
  present_done: [
    { zh: '本場論文全部發表完畢，等一下進入論壇問答。', en: 'All papers have been presented. Q&A is next.' },
  ],
  present_empty: [
    { zh: '本場沒有研究室投稿。', en: 'No lab submitted a paper this session.' },
  ],
  qa: [
    { zh: '進入論壇問答。各位可以對任何一篇提問，也可以替好問題按讚。', en: 'Open Q&A. Ask any lab a question, and upvote the good ones.' },
  ],
  qa_pick: [
    { zh: '主席點了一個問題給{team}。', en: 'The chair puts a question to {team}.' },
    { zh: '請用手機回覆，或口頭回答 30 秒。', en: 'Reply on your phone, or answer out loud in 30 seconds.' },
  ],
  qa_answered: [
    { zh: '謝謝{team}的回答。還有其他問題嗎？', en: 'Thank you, {team}. Any other questions?' },
  ],
  review: [
    { zh: '同儕審查開始。請替其他研究室的假說勾選三個檢核問題。投票匿名。', en: 'Peer review begins. Answer three check questions for each other lab\'s hypothesis. Voting is anonymous.' },
  ],
  review_tie: [
    { zh: '{team}的審查投票平手，請主席裁決。', en: 'The review of {team} is tied. The chair will decide.' },
  ],
  review_core: [
    { zh: '多數審查人認為{team}改動了硬核。請在 1 分鐘內修改，或宣布放棄綱領。', en: 'Most reviewers think {team} changed its hard core. Revise within 1 minute, or abandon the programme.' },
  ],
  lab: [
    { zh: '實驗室開放。通過審查的研究室，可以花 1 枚研究經費送驗。', en: 'The lab is open. Labs that passed review may spend 1 grant to run a test.' },
  ],
  lab_success: [{ zh: '實驗結果出爐：{team}的預測成立！', en: 'Result: the prediction from {team} is confirmed!' }],
  lab_fail: [{ zh: '實驗結果出爐：{team}的預測被否證了。', en: 'Result: the prediction from {team} is refuted.' }],
  lab_unsure: [{ zh: '實驗結果不確定。{team}取回 1 枚經費。', en: 'The result is inconclusive. {team} gets 1 grant back.' }],
  verdict: [
    { zh: '所有議程結束。讓我們看看各研究室的成績。', en: 'All sessions are over. Let us look at each lab\'s record.' },
    { zh: '接下來是年會表決：哪些綱領值得保留？你們自己要堅守，還是轉投他組？', en: 'Now the general vote: which programmes deserve to survive? Will you keep yours, or switch?' },
  ],
  mismatch: [
    { zh: '請注意：表決結果和計分結果不一致。這正是我們要討論的地方。', en: 'Note: the vote does not match the scores. This is exactly what we need to discuss.' },
  ],
  reveal: [
    { zh: '現在，大自然要揭曉祂的答案了。', en: 'Now Nature reveals her answer.' },
  ],
  discuss: [
    { zh: '最後，讓我們一起想一想這些問題。', en: 'Finally, let us think about these questions together.' },
  ],
  end: [
    { zh: '感謝各位參與{conference}！我們明年見。', en: 'Thank you for joining {conference}! See you next year.' },
  ],
};

// 學生手機上「現在該做的事」的說明（每個階段一句）
export const TEAM_HINTS = {
  intro: { zh: '請看大螢幕：先快速看規則，再進入光湖的故事。', en: 'Watch the big screen: a quick look at the rules, then the story of Glow Lake.' },
  lobby: { zh: '等其他研究室報到。四組都到齊後，大螢幕就會自動開始。', en: 'Wait for the other labs. When all four have checked in, the big screen will start.' },
  anomaly: { zh: '新發現公布！看看你們有沒有被打中。', en: 'A new finding! Check whether it challenges your lab.' },
  write: { zh: '撰寫保護帶：在不動硬核的前提下，解釋這項新發現。', en: 'Write your protective belt: explain the finding without changing your hard core.' },
  present: { zh: '論文發表中，請看大螢幕。', en: 'Papers are being presented. Watch the big screen.' },
  qa: { zh: '論壇問答：對其他組發問、替好問題按讚。', en: 'Q&A: ask other labs questions and upvote good ones.' },
  review: { zh: '同儕審查：替其他三組的假說勾選檢核問題。', en: 'Peer review: answer the check questions for the other labs.' },
  lab: { zh: '實驗室：通過審查的假說可以花 1 枚經費送驗。', en: 'Lab: a hypothesis that passed review can be tested for 1 grant.' },
  verdict: { zh: '年會表決：哪些綱領值得保留？', en: 'General vote: which programmes deserve to survive?' },
  reveal: { zh: '大自然揭曉答案，請看大螢幕。', en: 'Nature reveals the answer. Watch the big screen.' },
  discuss: { zh: '討論時間，請看大螢幕上的問題。', en: 'Discussion time. See the questions on the big screen.' },
  end: { zh: '年會閉幕，謝謝參與！', en: 'The meeting is closed. Thank you!' },
};

// 討論問題（前 3 題預設顯示，其餘放在「更多」）
export const DISCUSSION = [
  { zh: '哪一組的修改，從哪一刻開始不再告訴我們新東西？', en: 'For which lab, and from what moment, did its revisions stop telling us anything new?' },
  { zh: '有的組預測成立了，核心卻是錯的。它堅持下去不理性嗎？', en: 'Some labs had confirmed predictions but a wrong hard core. Was it irrational for them to persist?' },
  { zh: '表決結果和計分結果不一樣時，誰說了算？投票時你有沒有受到「想贏」或人情的影響？這跟真實科學社群像嗎？', en: 'When the vote and the scores disagree, who decides? Did wanting to win, or friendship, affect your vote? Is that like a real scientific community?' },
  { zh: '第一次遇到異常時沒有一組放棄。Popper 會同意嗎？Lakatos 為什麼會同意？', en: 'No lab gave up at the first anomaly. Would Popper agree? Why would Lakatos?' },
  { zh: '什麼時候放棄一個綱領才合理？', en: 'When is it rational to abandon a research programme?' },
];

// 年會表決的選項文字
export const ASSEMBLY = {
  keep: { zh: '值得保留（進步中）', en: 'Keep (progressive)' },
  drop: { zh: '應該淘汰（退化中）', en: 'Drop (degenerating)' },
  stay: { zh: '保留我們的綱領', en: 'Keep our programme' },
  switchTo: { zh: '轉投', en: 'Switch to' },
};
// =====================================================================
//  遊戲說明（四組都報到之後，大螢幕自動播放）
//  part: rules 基本規則預覽／story 情境帶入
//  sec：這張播幾秒後自動換下一張（最後一張不自動，等主持人開始第 1 回合）
//  chair：這張投影片時主席對話框說的話
//  kind 決定版面與動畫：programme 硬核與保護帶／round 一回合的流程／
//  scoring 計分／story 光湖故事／facts 已知事實／labs 四組的起始立場
// =====================================================================
export const HOW_TO_PLAY = [
  {
    part: 'rules', kind: 'programme', icon: '🔒', sec: 14,
    title: { zh: '規則 1：硬核與保護帶', en: 'Rule 1: Hard core and protective belt' },
    chair: { zh: '在年會開始之前，先快速看一下規則。', en: 'Before the meeting starts, a quick look at the rules.' },
    core: { zh: '硬核：你們最核心的主張。整場遊戲都不能修改。', en: 'Hard core: your central claim. You can never change it.' },
    belt: { zh: '保護帶：遇到不利的新發現時，你們寫「輔助假說」來保護硬核。', en: 'Protective belt: when a new finding goes against you, write an auxiliary hypothesis to protect the hard core.' },
    hit: { zh: '新發現打在保護帶上，不能打到硬核。', en: 'New findings hit the belt, never the core.' },
  },
  {
    part: 'rules', kind: 'round', icon: '🔁', sec: 16,
    title: { zh: '規則 2：每一回合的六個階段', en: 'Rule 2: Six steps in every round' },
    chair: { zh: '每一回合都照這六個階段進行。', en: 'Every round follows these six steps.' },
    steps: [
      { phase: 'anomaly', text: { zh: '主席公布一項新發現，標出它打中了哪幾組。', en: 'The Chair announces a new finding and shows which labs it challenges.' } },
      { phase: 'write', text: { zh: '被打中的組寫輔助假說（可附新預測）；其他組可寫延伸預測或跳過。', en: 'Challenged labs write an auxiliary hypothesis (and may add a new prediction). Other labs may write an extended prediction, or skip.' } },
      { phase: 'present', text: { zh: '大螢幕依序翻開每一篇論文。', en: 'The big screen reveals each paper in turn.' } },
      { phase: 'qa', text: { zh: '用手機對別組發問、按讚；主席點題，被問的組回答。', en: 'Ask other labs questions and upvote on your phone. The Chair picks questions for labs to answer.' } },
      { phase: 'review', text: { zh: '匿名替其他組的假說回答三個檢核問題。', en: 'Anonymously answer three check questions about each other lab\'s hypothesis.' } },
      { phase: 'lab', text: { zh: '通過審查的假說可以花經費送去實驗室驗證。', en: 'Hypotheses that pass review can be sent to the lab for testing.' } },
    ],
  },
  {
    part: 'rules', kind: 'scoring', icon: '⭐', sec: 18,
    title: { zh: '規則 3：星星與補丁', en: 'Rule 3: Stars and patches' },
    chair: { zh: '最後，看看怎麼得分。', en: 'Finally, here is how you score.' },
    checks: { zh: '同儕審查的三個問題', en: 'The three review questions' },
    outcomes: [
      { icon: '🩹', text: { zh: '沒有新預測，或預測無法檢驗 → 特設，記 1 個補丁。', en: 'No new prediction, or it can\'t be tested → ad hoc: 1 patch.' } },
      { icon: '🔥', text: { zh: '多數人認為改動了硬核 → 1 分鐘內修改，或放棄綱領。', en: 'Most reviewers say you changed your hard core → revise in 1 minute, or abandon your programme.' } },
      { icon: '🌱', text: { zh: '其他情況 → 進步的修改，可以送實驗室。', en: 'Otherwise → a progressive revision: you may send it to the lab.' } },
    ],
    lab: { zh: '每組開局有 2 枚研究經費 💰。送驗花 1 枚：', en: 'Each lab starts with 2 grants 💰. A test costs 1 grant:' },
    labOutcomes: [
      { icon: '⭐', text: { zh: '成立：得 1 顆星', en: 'Confirmed: +1 star' } },
      { icon: '💥', text: { zh: '被否證：經費沒了', en: 'Refuted: the grant is lost' } },
      { icon: '🌫️', text: { zh: '不確定：退回經費', en: 'Inconclusive: grant returned' } },
    ],
    rule: { zh: '星星比補丁多 → 進步的綱領；比補丁少 → 退化的綱領。', en: 'More stars than patches → a progressive programme. Fewer → a degenerating one.' },
  },
  {
    part: 'story', kind: 'story', icon: '🌊', sec: 16,
    title: { zh: '光湖之謎', en: 'The Mystery of Glow Lake' },
    chair: { zh: '規則就是這樣。現在，讓我們來到光湖。', en: 'Those are the rules. Now, let us go to Glow Lake.' },
    points: [
      { zh: '光湖每晚發出藍光，但越來越暗。', en: 'Every night, Glow Lake shines blue. But it keeps getting dimmer.' },
      { zh: '為什麼會發光？為什麼變暗？', en: 'Why does it glow? Why is it fading?' },
      { zh: '四間研究室各自帶著一套研究綱領，來參加光湖學會第一屆年會。', en: 'Four labs, each with its own research programme, have come to the 1st Annual Meeting of the Glow Lake Society.' },
      { zh: '主持人是大會主席，也是「大自然」：只有大自然知道真正的答案。', en: 'Your host is the Chair, and also Nature. Only Nature knows the real answer.' },
    ],
  },
  {
    part: 'story', kind: 'facts', icon: '📌', sec: 13,
    title: { zh: '大家都同意的三個事實', en: 'Three facts everyone agrees on' },
    chair: { zh: '這三件事，所有研究室都同意。', en: 'Every lab agrees on these three facts.' },
    lead: { zh: '每一間研究室的理論，都必須能解釋它們。', en: 'Every lab\'s theory has to explain them.' },
    icons: ['🌙', '♨️', '📉'],
  },
  {
    part: 'story', kind: 'labs', icon: '🏛️',
    title: { zh: '四間研究室，四個起始立場', en: 'Four labs, four starting positions' },
    chair: { zh: '四間研究室已經就位。請看手機：那是你們的硬核。', en: 'The four labs are in place. Check your phone: that is your hard core.' },
    phone: { zh: '📱 請看手機：你們的硬核已經鎖定，整場都不能改。', en: '📱 Check your phone: your hard core is now locked for the whole game.' },
    ready: { zh: '準備好了，主席就會宣布第 1 回合開始。', en: 'When everyone is ready, the Chair will open Round 1.' },
  },
];
