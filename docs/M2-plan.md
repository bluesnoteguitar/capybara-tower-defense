# M2：全面導入 Cinderwatch 做法 — 計畫與任務卡（v1，2026-11-27）

> 製作人決定：**盡可能導入 Cinderwatch 的所有做法**，PM（Claude）指揮 Antigravity 分工。
> 參考原始碼：github.com/kevintngo/cinderwatch（MIT，17 檔 5,572 行）。借用程式碼時必須在 `THIRD_PARTY_NOTICES.md` 保留其 MIT 授權聲明。

## 1. 導入對照

| # | Cinderwatch 做法 | 我們的導入方式 | 負責 |
|---|---|---|---|
| 1 | Three.js 3D 等角視角 | 取代 Phaser，`src/render/` | PM |
| 2 | 美術全程序生成（零美術檔） | 零件拼卡皮、塔、地形、草木 | PM |
| 3 | 零件角色 rig（50-rig） | `src/render/50-rig.ts` 卡皮巴拉 | PM |
| 4 | 後製：半解析度＋抖色＋移軸模糊（20-post） | `src/render/20-post.ts`，色調改明亮白天 | PM |
| 5 | 粒子、光源、天氣（40/41） | ✅ 水柱水花泥點；`41-weather` GPU 天氣（晴天花粉、毛毛雨、大雨、暴風雨、起風），每區輪替 | PM |
| 6 | WebAudio 合成音效＋音樂（80-audio） | `src/audio/80-audio.ts`，水聲版 | Antigravity A3 |
| 7 | 預算制波次（ROSTER） | `src/logic/waves.ts` | Antigravity A1 |
| 8 | AI 指揮官（效用評分） | `src/logic/commander.ts`：平衡機器人＋開場自動試玩 | Antigravity A2 |
| 9 | 動態難度 press | 實作但**預設關閉** | Antigravity A1 |
| 10 | 細流怪（trickle） | 實作，預設關閉 | 待排 |
| 11 | 數字前綴檔名＝依賴順序 | `src/render/`、`src/audio/` 照用（00/10/20/…/90） | 全員 |
| 12 | 單一 HTML 輸出 | 已有（Vite singlefile） | — |
| 13 | URL 除錯旗標 | `src/debug/flags.ts` | Antigravity A4 |
| 14 | cdp 無頭截圖（手機 DPR=3） | `tools/shot.mjs`（Playwright） | Antigravity A4 |
| 15 | 自動降解析度 | `src/render/90-main.ts` | PM |
| 16 | 階段狀態機 play→clear→crumble→rise | ✅ 每張地圖打完碎裂、新地圖升起（`src/logic/layout.ts`、`30-terrain.ts`） | PM |
| 17 | 地區參數 biome | ✅ 寧靜草地／泥濘荒野／泥潭狂歡（`BIOMES`） | PM |
| 18 | 連續波次＋提早叫波給金幣 | ✅ 自動倒數開波（`waves.json` 的 `auto`）、剩餘秒數 × 3、暫停、1/2/3 倍速 | PM |
| 19 | 一局一圖、10 波、Boss 收尾；換圖金幣重置、越後面越難 | ✅ `levels.json` 的 `hpPerLevel`／`budgetPerLevel`／`coinsPerLevel`；拿掉卡牌系統 | PM |
| 20 | 四種塔各三級（弓箭／臼砲／風暴尖塔／守衛哨） | ✅ 水槍塔（多射手）／水球砲（拋射範圍）／泡泡塔（連鎖減速）／勇士澡堂（派搓澡勇士擋路互毆） | PM |

### 刻意不照抄
| Cinderwatch | 我們 | 理由 |
|---|---|---|
| 規則與畫面混在一起 | **維持 `src/logic/` 純規則層**，用事件通知畫面 | 無頭測試、平衡模擬、同種子重播 |
| 純 JS＋build.py 串接 | **維持 TS＋Vite** | 型別減少 AI 改錯；Vite 已輸出單一 HTML |

## 2. 階段

| 階段 | 內容 | 驗收 |
|---|---|---|
| M2a 卡皮樣品頁 | 3D 卡皮三種髒度、走路、被噴壓扁、洗乾淨跳走 | 製作人：可不可愛 |
| M2b 3D 戰場 | 地形、路、橘子樹、3 種塔，接上 Sim | 製作人：手機上好不好玩 |
| M2c 系統導入 | A1–A4 合併、音效、開場 AI 自動試玩 | CI 綠燈＋平衡門檻 |
| M3 內容量產 | 9 關、3 區、Boss、轉場 | 難度曲線、耐玩度 |

## 3. Antigravity 任務卡

> 依序做：A1 → A2 → A4 → A3。前一張合併後再開下一張。
> 開工前把參考專案 clone 到 repo **外面**（只讀，不要放進我們的 repo）：
> `git clone https://github.com/kevintngo/cinderwatch ../cinderwatch-ref`

### A1 預算制波次生成器　分支 `antigravity/budget-waves`
**白名單：** `data/roster.json`（新）、`data/waves.json`、`src/logic/waves.ts`（新）、`src/logic/waves.test.ts`（新）、`src/logic/sim.ts`、`src/logic/sim.test.ts`、`src/logic/bot.ts`（只在測試需要時）、`THIRD_PARTY_NOTICES.md`（新）

**參考：** `../cinderwatch-ref/src/62-game.js` 的 `ROSTER`、`waveMenu`、波次生成與 `press`。

**規格：**
1. `data/roster.json`：每種敵人 `[成本, 最少隻數, 最多隻數, 間隔秒, 解鎖波, 權重]`。初始值 `clean [3,4,8,0.9,1,5]`、`half [6,3,6,0.9,2,3]`、`full [12,1,4,1.6,4,2]`。Boss `okapika` 不進抽籤，只在 Boss 波固定出場。
2. `data/waves.json` 改成參數：`totalWaves:10`、`bossWaves:[10]`、`budgetBase`、`budgetPerWave`、`hpPerWave`、`newUnlockWeightMul:2.2`、`heavyCost:12`、`heavyCapPerWave`、`bossBudgetMul:0.7`、`press:{enabled:false,min:0.6,max:2.2}`。保留 `startCoins`、`waveBonus`、`cardAfterWaves`、`healAfterCard`。
3. `src/logic/waves.ts`：純函式 `generateWave(k, params, roster, rng, press) → Spawn[]`，`Spawn = {at, type, hpMul}`。依權重抽、扣預算到用完；新解鎖當波權重 ×2.2；重型怪上限；HP 倍率 `1 + hpPerWave × (k−1)`。
4. `sim.ts`：`startWave` 改用生成器；生成敵人時套 `hpMul`；`press.enabled` 為真時依本波漏怪數調整（0 漏 ×1.17、3–5 ×0.9、≥6 ×0.8，夾在 min–max）。
5. 一律用 `sim.rng`，**同種子必定同波次**。

**測試（至少）：** 同種子同結果；未解鎖的怪不出現；每波總成本 ≤ 預算＋最貴怪成本；Boss 波含 okapika；hpMul 有套用；press 關閉時不變、開啟時依漏怪數變化。

**驗收：** 調 `budgetBase`／`budgetPerWave`／`hpPerWave`，直到 `npm run balance -- 300`：新手 50–70%、熟練 ≥ 95%。PR 附三個係數最終值與勝率。

### A2 AI 指揮官　分支 `antigravity/ai-commander`
**白名單：** `src/logic/commander.ts`（新）、`src/logic/commander.test.ts`（新）、`src/logic/bot.ts`、`tools/balance.ts`、`THIRD_PARTY_NOTICES.md`

**參考：** `../cinderwatch-ref/src/62-game.js` 第 100–145 行 `AI`。

**規格：**
1. `commanderAct(sim, state)`：每 0.5 秒（模擬時間）評估所有「蓋塔」與「升級」選項並打分。
2. 理想配比：水槍 45%、灑水器 30%、水砲 25%，缺額加分。塔位分數＝需求 ×（0.55＋路徑覆蓋率 × 0.5）；路徑覆蓋率＝射程內路徑長度 ÷ 總路徑長。
3. 升級分數看該塔近 10 秒洗淨量。若需要改 `sim.ts` 來累計，先在 PR 說明理由，PM 同意才合併。
4. 買不起最高分選項就等；等超過 9 秒，改選分數 ≥ 最高分 45% 的可負擔選項。
5. 抽卡：依目前塔配置選最有利的卡（傷害、射速優先）。
6. `bot.ts` 的 `expertAct` 改呼叫 `commanderAct`；`noviceAct` 不動。

**驗收：** 熟練（指揮官）≥ 95%；新手 50–70% 不變；同種子同結果；PR 附 300 局勝率與平均剩餘 HP。

### A4 URL 除錯旗標＋無頭截圖　分支 `antigravity/debug-flags`
**白名單：** `src/debug/flags.ts`（新）、`src/debug/flags.test.ts`（新）、`src/main.ts`、`tools/shot.mjs`（新）、`package.json`（只加 `shot` script 與 devDependencies）、`README.md`

**參考：** `../cinderwatch-ref/tools/cdp.js`、`../cinderwatch-ref/src/90-main.js` 的 URL 參數。

**規格：**
1. `flags.ts`：解析 `?seed=&wave=&ff=&speed=&manual=&fps=`，回傳型別化物件；非法值忽略。
2. `main.ts`：把 flags 交給遊戲（`wave` 跳到第 N 波開局並給對應金幣；`ff` 開場快轉 N 秒；`fps=1` 顯示影格時間）。
3. `tools/shot.mjs`：`node tools/shot.mjs "<query>" out.png [--mobile]`，Playwright 開 `dist/index.html?<query>`、等待、截圖；`--mobile` 為 405×720、DPR 3。
4. README 補用法。

**驗收：** `npm run build && node tools/shot.mjs "wave=10&ff=20" boss.png --mobile` 產生 Boss 波截圖並附在 PR。

### A3 程序合成音效　分支 `antigravity/procedural-audio`（等 PM 通知再做）
**白名單：** `src/audio/80-audio.ts`（新）、`src/audio/README.md`（新）、`THIRD_PARTY_NOTICES.md`，以及 PM 屆時指定的一個畫面層檔案（只加呼叫）

**參考：** `../cinderwatch-ref/src/80-audio.js`。

**規格：** 移植成 TS，匯出 `unlock()`、`play(name, pan?, gain?)`、`setMuted()`、`update(dt)`。音色：`spray`、`sprinkle`、`blast`、`splash`、`clean`（可愛上揚）、`coin`、`hurt`、`warn`、`card`、`wave`（輕快口哨）。背景音樂明亮輕快。第一次觸控才 `unlock()`。

**驗收：** 每個音都能播、不爆音；附每個音的設計說明。

### A5 四塔與勇士美術細修＋音效　分支 `antigravity/four-towers-art`
**白名單：** `src/render/60-towers.ts`、`src/render/50-rig.ts`（只改 `Scrubber`）、`src/render/61-actors.ts`、`src/audio/80-audio.ts`、`src/render/00-util.ts`（只加色票）。
- 水球砲：砲管改成真正朝目標仰角、發射時後座；水球落地加一圈水漬貼地（淡出）。
- 泡泡塔：連鎖改成一條會閃的泡泡光帶（短暫的 Line 或拉長的粒子），被打中的卡皮身上冒泡泡。
- 勇士：揮刷動畫更明顯、被打時後退一步；戰死時毛巾飛起。
- 澡堂：升級時蒸氣變多；出兵時門簾掀一下。
- 音效：`lob`（咻）、`splash`（啪）、`chain`（泡泡啵啵連響）、`strike`（刷刷）、`soldierDie`（嗚）。
**驗收：** `npm test`／`npm run balance`／`npm run build` 都過；附 405×760 DPR2 截圖 3 張（四塔全景、勇士互毆特寫、泡泡連鎖）。不得改 `src/logic/`。

### A6 新怪物造型與特效　分支 `antigravity/bestiary-art`
**白名單：** `src/render/50-rig.ts`、`src/render/61-actors.ts`、`src/render/00-util.ts`（只加色票）、`src/audio/80-audio.ts`。開 PR 前先 rebase 到最新 main。
- 外型（目前暫用不同大小的卡皮）：小卡皮、泥巴鳥（拍翅膀飛）、滑溜水獺（細長深色有尾巴）、跳跳蛙（綠色）、暴躁卡皮（偏紅、頭冒蒸氣）、泥彈卡皮（背泥漿桶）、鑽泥卡皮（護目鏡；鑽泥時已會沉入地面）、卡皮媽媽（背上有小卡皮）、啦啦隊卡皮（揹鼓、附近出現音符）、泡湯大卡皮（頭頂木桶、回血冒熱氣）
- 事件特效：`explode`、`split`（已有基本版，可加強）；`newFoe` 由 PM 處理
**驗收：** 附 405×760 DPR2 截圖 3 張（第 3、6、8 波）；不得改 `src/logic/`。

### A7 怪物平衡微調　分支 `antigravity/bestiary-balance`
**白名單：** `data/enemies.json`、`data/roster.json`、`data/waves.json`、`data/map.json`
- 目標：新手 55–65%、熟練 ≥ 96%（`npm run balance -- 300`）。目前新手 65.3%、熟練 95.3%。
- PR 說明貼平衡輸出全文、改了哪些數字與理由。

### A8 動態難度數值微調　分支 `antigravity/press-tuning`　⏸ 暫停（製作人決定先做內容，等開平衡卡再做）
**白名單：** `data/waves.json`（`press` 區塊與預算）、`data/enemies.json`、`data/roster.json`、`data/map.json`
- 規則層已完成 Cinderwatch 完整版動態難度：零漏怪加壓、漏 3／6 隻放水、橘子剩 30% 再放水、壓力同時影響數量（`budgetExp`）與血量（`hpWeight`）、Boss 血量（`bossExp`）、換地圖拉回（`levelPull`）、輸了降壓（`lossMul`／`lossMin`）。
- 目前：固定難度 新手 65.0%／熟練 96.0%；動態難度 新手 64.7%／熟練 91.0%、熟練一局 547 秒。
- 目標：兩段都 ✅（見 AGENTS.md 品質門檻 2），並讓**動態難度的熟練一局落在 420–540 秒**、熟練死亡集中在第 5 波以後。
- PR 說明貼 `npm run balance -- 300` 全文、改了哪些數字與理由。

### A9 五張戰場的招牌場景物件　分支 `antigravity/biome-props`
**白名單：** `src/render/30-terrain.ts`（只動「裝飾」段落、`BIOMES` 的顏色數值）、`src/render/00-util.ts`（只加色票）、`src/render/41-weather.ts`（只調 `WEATHERS` 參數）。開 PR 前先 rebase 到最新 main。
- PM 已完成：五張戰場的色調、月光／環境光、火盆＋燈籠火光、天氣、後製（低解析度、抖色、景深、暗角、顆粒、冷暖分離色調）。現在每張圖的差別主要靠顏色，請加上**一眼認得出的物件**：
  - 灰燼山道（`ash`）：焦黑枯樹、蓋著灰的大石、倒塌石牆殘骸
  - 霜落雪原（`frost`）：積雪松樹、冰晶、結冰水窪的白霜邊
  - 沼澤（`fen`）：垂柳、蘆葦叢、浮萍、會發光的小蘑菇（用 `glows` 自發光）
  - 熔岩傷痕（`lava`）：黑曜石尖刺、地面發光裂縫（`glows`）、冒煙的噴氣孔（煙用 `Fx`）
  - 黃昏沙漠（`dusk`）：仙人掌、砂岩拱門／方山、沙丘紋路
- 物件一律用 `put(x, z)` 放進所在地塊（`q.S` 一般、`q.G` 自發光），碎裂時才會跟著掉落；用 `free()` 避開小路與塔位。
**驗收：** `npm test`、`npm run balance:quick`、`npm run build` 都過；附 405×760 DPR2 截圖 5 張（每張戰場一張）；不得改 `src/logic/`。

### A10 五隻 Boss 的造型與技能特效　分支 `antigravity/boss-art`
**白名單：** `src/render/50-rig.ts`（`setVariant` 加 Boss 造型）、`src/render/61-actors.ts`（只改 `stomp`／`summon` 特效與 Boss 外觀細節）、`src/render/00-util.ts`（只加色票）、`src/audio/80-audio.ts`。開 PR 前先 rebase 到最新 main。
- PM 已完成：五隻 Boss 的規則與技能、依地區出場、王冠顏色區分（暫時）。目前縮小看都像大隻棕色卡皮，請讓牠們**遠遠一眼認得出**：
  - `okapika` 泥潭巨無霸（灰燼山道）：維持現狀，可加泥漿滴落
  - `frostking` 雪原巨卡皮：冰藍毛色、背上積雪、冰柱王冠；跺地時地面冰裂紋擴散
  - `queen` 卡皮女王：粉紅披肩、背上一窩小卡皮；召喚時小卡皮從背上跳下
  - `magma` 熔岩巨像卡皮：深色岩石外殼＋發光裂縫，血越少裂縫越亮、冒火星
  - `pharaoh` 沙丘法老卡皮：金藍條紋頭巾、權杖；召喚時地面沙漩
- Boss 音效：跺地（重低音）、召喚（號角）、狂奔（低吼）。
**驗收：** `npm test`、`npm run balance:quick`、`npm run build` 都過；附五隻 Boss 各一張 405×760 DPR2 截圖；不得改 `src/logic/`、`data/`。

### A11 五張戰場環境音＋音效開關　分支 `antigravity/biome-ambience`
**白名單：** `src/audio/80-audio.ts`、`src/render/90-main.ts`（只在 `applyBiome()` 加一行呼叫音效）、`src/render/72-ui.ts`（只加右上角音效開關按鈕）。開 PR 前先 rebase 到最新 main。
- **Bug**：`setWeather()` 只認得舊的 5 種天氣，新的 10 種（落灰、餘燼、降雪、暴風雪、濃霧、螢火、火星四濺、灰雨、浮塵、沙暴）全部落到「晴天」，熔岩夜戰也有鳥叫。請每一種都對應合適的聲音。
- **地區底噪**：新增 `setBiome(key)`（`ash`／`frost`／`fen`／`lava`／`dusk`），由 `applyBiome()` 呼叫：
  - 灰燼山道：低沉風聲＋柴火劈啪；夜晚沒有鳥
  - 霜落雪原：早晨，冷風＋偶爾的冰裂聲，少量鳥叫
  - 沼澤：晨霧，蛙鳴＋蟲鳴＋水滴
  - 熔岩傷痕：低頻隆隆聲＋岩漿冒泡
  - 黃昏沙漠：正午，乾熱風沙＋蟬鳴
- **音效開關**：右上角圖示列加一顆 🔊／🔇（觸控區 ≥ 88 邏輯像素，跟暫停鈕同大小），設定存在 `localStorage`（用 try/catch，存不了就算了）；暫停時照舊靜音。
- 全部程序合成，不加音效檔。
**驗收：** `npm test`、`npm run balance:quick`、`npm run build` 都過；PR 說明寫五張戰場各聽到什麼（文字描述），與開關按鈕截圖的本機路徑＋描述；推送後 `gh pr checks --watch` 等到綠燈再回報。不得改 `src/logic/`、`data/`。

### A12 四座新塔造型＋Lv3 分支外觀　分支 `antigravity/new-towers-art`
**白名單：** `src/render/60-towers.ts`、`src/render/61-actors.ts`（只改 `LOOKALIKE` 對照與 `pulse`／`beam`／`income` 特效）、`src/render/00-util.ts`（只加色票）、`src/audio/80-audio.ts`。開 PR 前先 rebase 到最新 main。
- PM 已完成：塔 Lv3 二選一分支（`towers.json` 的 `branches`，`Tower.branch` 為 0／1）、四座新塔的規則、開局挑四塔、怪物圖鑑、解鎖。新塔目前借用舊塔外型，請做正式造型（每座 3 級，Lv3 依 `branch` 外觀不同）：
  - `sprinkler` 灑水器：草地上的旋轉灑水頭、水管；灑水時頭部旋轉。分支：旋轉灑水（多支噴頭）／冰水灑水（藍白、結霜）
  - `hose` 高壓水柱：消防栓＋長水管槍口，會轉向。分支：穿甲水刀（細長槍管、紅色警示條）／散射水柱（三孔噴嘴）
  - `well` 水井：石砌井、木頂、吊桶；每波結束吊桶升起。分支：深井（更深更大）／湧泉（井口冒水、旁邊長小花）
  - `sauna` 蒸氣房：小木屋＋大煙囪一直冒蒸氣，範圍內的塔頭上偶爾冒小蒸氣。分支：大蒸氣房（兩根煙囪）／熱蒸氣（紅色暖光、地面熱氣）
  - 四座原本的塔 Lv3 也依分支加一點外觀差異（例如狙擊水柱槍管變長、搓澡大師勇士變大隻）
- 做好後把 `LOOKALIKE` 裡對應的那一項刪掉。
**驗收：** `npm test`、`npm run balance:quick`、`npm run build` 都過；PR 說明寫每座塔 Lv1／Lv3 兩種分支各看到什麼（文字描述＋本機截圖路徑）；推送後 `gh pr checks --watch` 等到綠燈再回報。不得改 `src/logic/`、`data/`。

### A13 依 Apple 風格重新設計全部 UI（分兩個 PR）
**規範：`docs/UI-style.md`（必讀，照它做）。** 開 PR 前先 rebase 到最新 main；兩個 PR 依序做，A13a 合併後再開 A13b。
**共同白名單：** `index.html`（樣式與結構）、`src/render/71-icons.ts`（新檔：SF Symbols 風格線條 SVG 圖示）、`src/render/72-ui.ts`、`src/render/73-loadout.ts`、`src/render/75-dev.ts`（只改外觀與結構）、`src/render/90-main.ts`（只在需要接新元件時加呼叫）。
**不能改：** `src/logic/`、`data/`、遊戲行為（每顆按鈕的 `data-a` 動作照舊）、`window.__game` 除錯介面。

**A13a　分支 `antigravity/ui-apple-a`（✅ 已合併）**
- 把 §2.3 的設計 token 放進 `index.html`，舊的 `--plate` 等變數全部換掉
- 新增 `71-icons.ts`，介面上的 emoji 全部換成線條 SVG（暫停／播放、速度、音效開／關、回到全圖、水滴、橘子、王冠、鎖、齒輪、旗子）
- 上方工具列（§4.3）：資訊不加底；四顆圖示鈕放進同一個 clear 玻璃膠囊
- 建塔／升級選單（§4.4）：regular 玻璃 popover、填色選項、光暈選取、分支兩張卡片
- 下方開波按鈕（§4.5）、提示（§4.9）

**A13b　分支 `antigravity/ui-nobg`（✅ 已合併）**
- 先更新 `docs/UI-style.md`（§1／§2／§4／§6 改完全去背）、`AGENTS.md` §5、`docs/M2-plan.md`
- 戰場 HUD、建塔／升級選單、開波按鈕與提示：拿掉所有玻璃膠囊、卡片底、Popover 底、按鈕底，文字與線條 SVG 直接浮在戰場上靠陰影／光暈可讀
- 暫停改為畫面下方直排文字選項（繼續／放棄重來）；按「放棄重來」後畫面中央出壓暗確認遮罩＋取消／確定放棄（保留 `data-a` 動作）
- 開局挑塔與圖鑑（`73-loadout.ts`）、製作人面板（`75-dev.ts`）、結束畫面（34pt 大字）：整頁只留模糊壓暗戰場遮罩、無卡片底、emoji 全換成 `71-icons.ts` SVG；`.stat` 維持 ≥ 12px

### A14 本波剩餘怪物數＋建塔自動暫停與鏡頭特寫　分支 `antigravity/hud-remaining-autopause`
**白名單：** `src/logic/sim.ts`、`src/logic/sim.test.ts`、`src/render/72-ui.ts`、`src/render/90-main.ts`、`index.html`、`docs/M2-plan.md`
- `sim.ts` 新增唯讀 getter `remaining`（`spawnQueue.length + enemies.filter(e => e.alive).length`），含分裂怪與召喚怪；補測試。
- HUD：只在 `phase === 'wave'` 時，在波數下方顯示「剩 N 隻」（Subhead、去背）。
- 建塔／升級選單開啟時：`wave` 階段自動暫停（可於暫停選單「建塔時自動暫停：開／關」切換，預設開，存 `localStorage` `capy-autopause`）；鏡頭以約 300ms 平滑拉近對準該塔位，關閉選單後回到原本位置並恢復（手動暫停則維持暫停）。`build` 階段不暫停但照樣特寫。

### A15 八座塔 32 種外觀全面區分　分支 `antigravity/tower-tiers`
**白名單：** `src/render/60-towers.ts`、`src/render/00-util.ts`（只能新增 `COL` 色票）、`docs/M2-plan.md`
- 8 座塔 × 4 種外觀（Lv1、Lv2、Lv3 分支 A、Lv3 分支 B）＝ 32 種，Lv2 長大加零件、Lv3 兩分支輪廓與主色明顯不同。
- 只用 `Soup` 低多邊形＋`COL` 色票，每座 Lv3 面數不超過 Lv1 的 3 倍；附 32 種排在同張地圖的夜／日截圖與逐座文字說明。

### A16 勇士澡堂集合點調整　分支 `antigravity/rally-point`（✅ 已合併，含 A16b–A16e）
**白名單：** `src/logic/sim.ts`、`src/logic/sim.test.ts`、`src/render/72-ui.ts`、`src/render/61-actors.ts`、`src/render/90-main.ts`、`index.html`、`docs/M2-plan.md`
- `sim.ts` 新增 `rallyOptionsAt(x, y, type)`、`rallyOptions(towerId)` 與 `setRally(towerId, dist)`；建塔前選單與移動集合點皆以螢幕方向顯示文字選項，點擊白色走道大圈即可切換走道或確認建塔／改點。

### A17 怪物圖鑑：每隻怪物的介紹、樣貌與數值　分支 `antigravity/bestiary-detail`（✅ 已合併）
**白名單：** `data/enemies.json`（只加 `lore`）、`src/render/73-loadout.ts`、`src/render/74-portrait.ts`（新）、`src/render/75-dev.ts`、`src/render/90-main.ts`（只呼叫）、`index.html`、`docs/M2-plan.md`
- `data/enemies.json`：18 隻怪物（13 小怪＋5 Boss）補齊繁體中文 `lore`（60–100 字，Boss 含地圖名稱）。
- `74-portrait.ts`：離屏 `WebGLRenderer` 拍 `50-rig.ts` 3/4 側面頭像（列表 96px、介紹頁 240px 8 角度輪播、未遇到為純黑剪影），快取並立即 `dispose`。
- `73-loadout.ts`：圖鑑 3 欄格子＋Boss 分區；點入顯示去背介紹頁（返回按鈕、動態讀 data 數值與特殊能力、出現地點）；製作人面板新增「圖鑑全開」開關（不寫進存檔）。

### A17b 圖鑑大頭像改為即時 3D 絲滑旋轉　分支 `antigravity/bestiary-smooth-turn`（✅ 已合併）
**白名單：** `src/render/74-portrait.ts`、`src/render/73-loadout.ts`、`index.html`、`docs/M2-plan.md`
- 介紹頁 240×240 頭像改為 `<canvas>`＋常駐 `WebGLRenderer`（`dpr ≤ 2`），`rAF` 以 `0.6 rad/s` 絲滑旋轉與極輕微浮動，支援左右拖曳慣性與放開 1.5 秒後平滑回自動旋轉。
- 離開介紹頁／分頁／關卡開戰時停 `rAF` 並釋放變種幾何與材質；支援 `document.hidden` 與 `prefers-reduced-motion`；移除 `getTurntable` 與 `turnTimer`。

### A17c 圖鑑取景修正與上一隻／下一隻切換　分支 `antigravity/bestiary-frame-nav`（✅ 已合併）
**白名單：** `src/render/74-portrait.ts`、`src/render/73-loadout.ts`、`src/render/71-icons.ts`、`index.html`、`docs/M2-plan.md`
- `74-portrait.ts`：介紹頁 `<canvas>` 寬撐滿內容區（`≤ 400px`）× 高 `240px`；改以模型中心為旋轉軸心並依外接球半徑與透視視角自動算鏡頭距離，保證 360° 四周留 ≥ 8% 邊距不裁切（含 96px 列表頭像）。
- `73-loadout.ts`、`71-icons.ts`：介紹頁加左右 chevron 切換鍵（含鍵盤 `←`／`→`）與 `N / 18` 頁碼；切換時重用同一個 renderer 並釋放舊模型。

### A18a 怪物體型與習性差異化（13 隻小怪）　分支 `antigravity/mob-bodyplans`（✅ 已合併）
**白名單：** `src/render/50-rig.ts`、`src/render/61-actors.ts`、`src/render/00-util.ts`、`src/render/74-portrait.ts`、`docs/M2-plan.md`
- `50-rig.ts`：新增 6 種骨架 `bodyPlan`（`quad`、`biped`、`hopper`、`flyer`、`slider`、`burrower`），13 隻小怪各有輪廓零件與步態動畫（雙足站立、滑行蛇行、跳躍蓄力、鑽地藏腿、背 3 隻探頭小卡皮等）。
- `61-actors.ts`：同步 `engaged`、`hopPhase`、`burrowed`、`frenzy`、飛行地面影與泡泡／蒸氣／打鼓節奏粒子；`74-portrait.ts` 隱藏地面影以確保取景準確。

### A18b 5 隻 Boss 體型習性＋A18a 審查修正　分支 `antigravity/boss-bodyplans`（✅ 已合併）
**白名單：** `src/render/50-rig.ts`、`src/render/61-actors.ts`、`src/render/00-util.ts`、`src/render/74-portrait.ts`、`docs/M2-plan.md`
- 5 隻 Boss：`okapika`（`quad` 背上石刺、衝刺蓄力刨地）、`frostking`（`biped` 雪毛冰冠、跺地前高舉雙手）、`queen`（`biped` 披風＋權杖、召喚舉杖）、`magma`（`quad` 岩殼發光裂縫隨血量變亮變急）、`pharaoh`（`biped` 頭巾＋法杖召喚發光與沙圈）。
- 修正 A18a 審查：拉開 5 隻四足剪影、強化泥巴鳥翅膀。

### A18c 剪影比例與 96px 圖鑑佔比精修　分支 `antigravity/silhouette-polish`（✅ 已合併）
**白名單：** `src/render/50-rig.ts`、`src/render/74-portrait.ts`、`src/render/73-loadout.ts`、`docs/M2-plan.md`
- `74-portrait.ts`：`frameBoxTight` 改為投影實際可見頂點並對齊 2D 外接框中心，使 96px 列表頭像最長邊佔滿 80%（±5%）。
- `50-rig.ts`：依數字拉開四足 5 隻比例（`clean` 1.0／腿 1.4×、`pup` 0.55／頭 45%、`half` 0.9／頭毛 ≥ 40%、`full` 1.0／高 −20%、`mother` 1.2×1.4、`onsen` 1.35／毛巾 ≥ 60%），`bird` 翼展 ≥ 2.2 倍身長＋加厚深色雙翅。

### A19 陰暗地圖怪物照明＋剩餘怪物數置中＋Boss 出場特寫　分支 `antigravity/night-light-boss-intro`　✅ 已合併（PR #63）
**白名單：** `src/logic/sim.ts`、`src/logic/sim.test.ts`、`data/levels.json`、`src/render/50-rig.ts`、`src/render/61-actors.ts`、`src/render/72-ui.ts`、`src/render/90-main.ts`、`index.html`、`docs/M2-plan.md`
- 陰暗地圖（`ash`、`lava`）：怪物暖色輪廓光、`InstancedMesh` 腳底光暈、發光零件與 Boss 專屬 `PointLight`。
- 剩餘怪物數移至正中上方（22px、去背、與 toast 不重疊）。
- `bossFirstCast: 0.4`、`bossIntro`／`bossRoar` 事件與 2 秒特寫鏡頭（第 2 次起可點畫面跳過），特寫完立即施放第一次特技。

### A19b Boss 出場特寫招牌動作　分支 `antigravity/boss-intro-pose`　✅ 已合併（PR #65）
**白名單：** `src/render/50-rig.ts`、`src/render/61-actors.ts`、`src/render/90-main.ts`、`src/render/72-ui.ts`、`index.html`、`docs/M2-plan.md`
- `Capy` 新增 `playIntro(type)` 與 `introT`，在 `update(dt)` 用 ease 計算 5 隻 Boss 招牌動作（0–0.5s 轉向鏡頭、0.5–1.8s 預備→重點震動＋名稱彈跳＋回彈、1.8–2.0s 回備戰姿勢），跳過時立即中止。
- 5 隻 Boss 專屬特效：歐卡皮卡泥霧鼻息、雪原巨卡皮冰冠閃光＋飄雪白霧、卡皮女王轉圈披風＋粉紅星光、熔岩巨像裂縫火星＋`uExpo` 暖閃、沙丘法老頓杖沙圈＋金色光柱。

### A20 暗地圖火炬增設＋雙足怪腿部比例修正＋Boss 特寫細節　分支 `antigravity/night-torches-biped-fix`　✅ 已合併（PR #68）
**白名單：** `src/render/30-terrain.ts`、`src/render/90-main.ts`、`src/render/50-rig.ts`、`src/render/61-actors.ts`、`src/render/72-ui.ts`、`index.html`、`docs/M2-plan.md`
- 暗地圖（`ash`、`lava`）火炬增至 10–11 支（沿小路兩側與塔位附近均勻分布，位置由地圖種子決定），維持 6 盞 `PointLight` 每 0.5 秒平滑指派給最近 6 支火炬（0.3s 漸變），其餘火炬繪製火焰 glow 與共用 `InstancedMesh` 地上暖色光圈。
- 修正 6 隻 `biped` 雙足怪（暴躁、泥彈、啦啦隊、雪原巨卡皮、女王、法老）髖關節與軀幹接合（露出腿長佔身高 25–30%、上端嵌入軀幹約 19%、腳掌貼地、重心置中、髖關節擺動步幅）。
- Boss 特寫期間隱藏 Boss 血條並排隊 toast；左上地圖標籤改為單行不換行。

### A21 公開發布準備　分支 `antigravity/public-release`　✅ 已合併（PR #70）
**白名單：** `README.md`、`LICENSE`、`THIRD_PARTY_NOTICES.md`、`media/`、`index.html`（只改 `<head>`）、`src/render/90-main.ts`（只加螢幕常亮）、`package.json`、`docs/M2-plan.md`
- 新增 MIT `LICENSE`、補齊 `THIRD_PARTY_NOTICES.md`（Cinderwatch + three.js）、更新 `package.json` 與 `index.html` `<head>`（viewport-fit、SVG favicon、OG/Twitter 預覽）、`90-main.ts` 加入 `navigator.wakeLock`。
- 產生 `media/` 宣傳圖（`screenshot.jpg`、`biomes.jpg`、`bosses.jpg`、`bestiary.jpg`、`branches.jpg`，各 ≤ 400 KB）與 `gameplay-20s.mp4`（≤ 6 MB），並重寫完整 `README.md`。

### A22 邊緣山巒＋流出水道＋水滴飛行＋圖鑑更新提示　分支 `antigravity/edge-scenery-coinfly-dexnotice`　✅ 已合併（PR #71）
**白名單：** `src/render/30-terrain.ts`、`src/render/40-fx.ts`、`src/render/41-weather.ts`、`src/render/00-util.ts`、`src/render/61-actors.ts`、`src/render/72-ui.ts`、`src/render/73-loadout.ts`、`src/render/74-portrait.ts`、`src/render/90-main.ts`、`index.html`、`docs/M2-plan.md`
- 5 張地圖外圍低多邊形山巒／峭壁（依地圖種子、不遮塔位與小路）與流出邊界的水道／岩漿瀑布（UV 捲動＋下落粒子，隨碎裂／重組一起動作）。
- `clean`／`callEarly`／`waveEnd`／`income` 水滴飛到右上角水滴數（上限 40 顆、暫停同停、`prefers-reduced-motion` 直加、到達放大 1.15 倍回彈）。
- 首次洗淨怪物跳出附 `74-portrait` 小頭像的「圖鑑更新」toast（Boss 特寫期間排隊），並以 `localStorage` `capy-dex-new` 顯示圖鑑分頁橘色小點與卡片 `NEW` 標記。

### A22b 五圖源頭（小火山口）＋橫越河道橋樑　分支 `antigravity/crater-bridge`　✅ 已合併（PR #72）
**白名單：** `src/render/30-terrain.ts`、`src/render/40-fx.ts`、`src/render/61-actors.ts`、`src/render/00-util.ts`、`docs/M2-plan.md`
- 5 張地圖專屬源頭取代起點池：熔岩傷痕小火山口（發光冒泡＋煙霧火星＋缺口流下）、灰燼山道冒煙裂口、霜落雪原冰洞融雪泉、沼澤苔蘚泉眼、烈日沙漠綠洲泉池＋棕櫚樹。
- 河道橫越小路一次並於交會處建專屬橋樑（玄武岩／焦黑木／結霜木／藤蔓木板／土磚拱橋），`bridgeHeightAt` 讓怪物與勇士貼齊橋面行走，並隨地形一起碎裂與重組。

### A22c 河道往螢幕下方流出＋長瀑布＋熔岩河面質感　分支 `antigravity/river-flow-front`
**白名單：** `src/render/30-terrain.ts`、`src/render/40-fx.ts`、`src/render/00-util.ts`、`docs/M2-plan.md`
- 河道依預設鏡頭 `yaw` 計算：源頭置於遠離鏡頭半邊，蜿蜒 1–2 彎斜穿地圖並從靠鏡頭兩側邊緣之一流出；找不到跨路走法時退回不跨路走法，保證所有種子皆成功。
- 瀑布向下延伸超過板塊厚度 3 倍（`y = -3.85`）並以 RGBA 頂點透明漸層淡出，頂端／底部加粒子，熔岩瀑布以 additive 光暈照亮板塊側面。
- 熔岩／灰燼河面改用程式產生的硬殼塊＋焦黑岸邊＋發光邊緣紋理，轉彎處略減慢流速。

**驗收：** 各張卡須通過 `npm test`、`npm run balance:quick`、`npm run build`、照 `UI-style.md` §6 自我檢查並附夜晚／白天截圖，待 `gh pr checks --watch` 綠燈後附「給 PM」回報。

## 4. PM 自己做的
| # | 任務 |
|---|---|
| C1 | M2a 卡皮樣品頁（Three.js 骨架、rig、後製、水柱粒子） |
| C2 | M2b `src/render/` 全套，接上 Sim，取代 Phaser |
| C3 | 審查合併 A1–A4，維護 AGENTS.md |

## 5. 停用
- Gemini sprite 流程：暫停。已畫的水槍塔、灑水器當 3D 造型參考。
- `src/scenes/`（Phaser）：已於 M2b 移除。

## 6. 進度
- M2a 卡皮樣品頁：✅ 製作人通過
- M2b 3D 戰場：✅ 完成，待製作人試玩審核
- 地圖碎裂重組：✅ 一局一張地圖，第 10 波 Boss 守住後碎裂換圖；塔拆除、金幣重置（Cinderwatch 做法）
- 卡牌系統：已移除（製作人決定）
- 塔分支／新塔／圖鑑：✅ Lv3 二選一、四座新塔（灑水器、高壓水柱、水井、蒸氣房）與解鎖條件、開局挑四塔、怪物圖鑑；造型交 A12
- 地區專屬 Boss：✅ 五隻（衝刺、跺地凍塔、召喚小卡皮、越殘越快、召喚鑽泥卡皮）；造型交 A10
- 視覺與地圖：✅ 五張戰場（灰燼山道、霜落雪原、沼澤、熔岩傷痕、黃昏沙漠）、火光、後製；招牌物件交 A9
- 動態難度：✅ Cinderwatch 完整版（HUD 顯示「難度 1.10× ▲」）；數值微調交 A8
- 怪物圖鑑：✅ 新增 10 種（飛行、成群、分裂、溜過勇士、跳躍、越打越快、自爆、鑽泥、加速光環、回血）；造型交 A6、微調交 A7
- 四種塔＋搓澡勇士：✅ 規則與基本造型完成；美術細修交 A5
- A22c/A23 河道與地圖生成：✅ 直接移植 Cinderwatch `30-layout.js` 至 `src/logic/layout.ts`（含小路、單次跨路河流與橋、塔位挑選、鏡像翻轉與長瀑布貼齊邊緣）
- A24 史詩比例、邊界橘子樹與沿路裝飾：✅ 橘子樹移至上方邊界並加半圓守護石牆／木柵欄；怪物／Boss／勇士縮至 0.7、塔縮至 0.85、鏡頭拉遠 15%、Boss 特寫與點擊範圍調校；沿路引導石／矮叢／路燈與空地樹石（併入地塊 Soup）
- A25 大 U 路形與分散塔位：✅ `layout.ts` 改回 Cinderwatch 原版大 U 參數（L 58–92、nMid 4–7、最深點 >= 70% 板塊深度）、大 U 評分常數，塔位間距加大至 5.0 格（8–10 個，U 字內外側皆有）
