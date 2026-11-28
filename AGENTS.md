# 卡皮巴拉守橘塔防 — AI 協作規則（所有 AI 共用）

> 本檔給所有 AI 編碼工具讀（Antigravity、Claude、其他支援 AGENTS.md 的工具）。
> 角色：**製作人 JobSu** 決定方向與審核美術／耐玩度；**PM（Claude）** 負責規格、架構、整合與合併；**其他 AI（如 Antigravity）** 依 PM 交辦的任務實作。

## 1. 專案是什麼
手機直式網頁塔防（Cinderwatch 結構：一局一張地圖、10 波、第 10 波 Boss，守住後換下一張更難的地圖）：卡皮巴拉沿路衝向橘子樹，玩家蓋水系塔把牠們「洗乾淨」。
技術：**Three.js 0.170（3D、美術全部程式產生）** + TypeScript + Vite，輸出單一 `dist/index.html`。

## 2. 架構（不可違反）
| 路徑 | 規則 |
|---|---|
| `data/*.json` | **唯一數值來源**（塔、敵人、波次、地圖）。加內容＝改資料，不改程式 |
| `src/logic/` | 純規則層，**禁止 import three 或任何畫面程式**。固定 1/60 秒步進、`mulberry32` 固定種子，同種子必定同結果 |
| `src/render/` | Three.js 畫面層（數字前綴＝依賴順序：00-util、10-gfx、20-post、30-terrain、40-fx、41-weather、50-rig、60-towers、61-actors、72-ui、73-loadout（開局挑塔＋圖鑑）、75-dev（製作人模式）、90-main）。只讀 `Sim` 狀態與 `drainEvents()` 事件、呼叫 `build/upgrade(id, 分支)/sell/startWave/callEarly`，不得自行改數值 |
| `src/logic/meta.ts` | 局外成長（純函式）：怪物圖鑑、累計紀錄、新塔解鎖條件（`towers.json` 的 `unlock`）。存檔由畫面層用 localStorage 處理 |
| `src/logic/layout.ts` | 地圖生成：每張地圖用種子隨機產生小路與塔位（`data/levels.json` 控制分界與名稱） |
| `src/sample.ts` | M2a 卡皮樣品頁（`npm run build:sample`） |
| `tools/` | `balance.ts` 無頭平衡模擬 |

## 3. 品質門檻
1. 改 `src/logic/` 必須補或更新 `*.test.ts`，`npm test` 全綠才算完成。
2. 平衡檢查分兩個時期（製作人決定：先做玩法與內容，需要時才調難度）：
   - **內容開發期（現在）**：改到 `data/` 或 `src/logic/` 時只跑 `npm run balance:quick`（60 局、約 40 秒），只要全部 ✅ 就好：新手 35–90%、熟練 ≥ 85%、熟練一局 ≤ 720 秒。**不要為了精準勝率反覆調數值。**
   - **平衡調校期（PM 開「平衡卡」時才做）**：`npm run balance -- 300`，兩段都要 ✅：
     - 固定難度（基礎數值）：新手 50–70%、熟練 ≥ 95%。
     - 動態難度（實際遊玩）：新手 60–75%、熟練 ≥ 90%、熟練一局 ≤ 600 秒。
   - 兩個時期都要：新手死在第 1–2 波合計 ≤ 2%；撞樹傷害維持由弱到強。
3. 手機直式 720×1280 邏輯解析度，觸控區不得小於 88px。
4. 介面文字、註解、commit 訊息一律**繁體中文（台灣用語）**。
5. 不得新增執行期依賴套件（`dependencies`），除非任務明確要求。

## 4. GitHub 協作流程（重要）
**不要直接推送到 `main`。** 每個任務一條分支、一個 PR：

1. 從最新的 `main` 開分支，命名：`antigravity/<任務簡述>`（Claude 用 `claude/<任務簡述>`）。
   例：`antigravity/budget-waves`、`antigravity/fix-card-ui`
2. 只改任務白名單內的檔案。
3. 推送前在本機跑過：`npm test`、`npm run balance:quick`（調校期改跑完整版）、`npm run build`，三個都要成功。
4. 開 PR 到 `main`，PR 說明照 `.github/pull_request_template.md` 填。
5. GitHub Actions（`測試與打包`）必須是綠燈。紅燈就修到綠燈為止，不要開新 PR 繞過。
   - **推送後要在同一輪等到 CI 結束才回報**：執行 `gh pr checks <PR 編號> --watch`（會一直等到跑完，約 1–2 分鐘），再告訴製作人結果是綠燈還是紅燈。不要說「稍後確認」就結束——你沒辦法自己回來檢查。
6. **PR 由 PM（Claude）審查後合併**，你不要自己合併，也不要 force push 到別人的分支。
7. 合併後刪除分支；下一個任務重新從 `main` 開分支。

### 任務從 GitHub Issue 接（A17 起）
- PM 把每張任務卡開成一個 **GitHub Issue**；製作人只會跟你說「做 issue #N」。
- 開工：`gh issue view N` 讀完整內容（含留言裡的補充），照上面的白名單與驗收做。
- 開 PR 時，PR 說明**第一行**寫 `Closes #N`（合併後 Issue 自動關閉、看板自動移到完成）。
- 審查意見會寫在 PR 留言；修完推到同一條分支，不要開新 PR。
- 「給 PM」回報（下方格式）**用 `gh pr comment <PR> --body-file ...` 寫在 PR 留言**，並在對話最後也貼一份，方便製作人轉達。

### 完成時附「給 PM 的回報」
製作人會把你的回報貼給 PM（Claude），所以每次任務做完（或修完審查意見、或卡住需要決定）時，回覆最後**一定要附一段可直接複製的程式碼區塊**，格式如下：

````
```
【給 PM】<卡號> <完成／已修審查意見／卡住>
PR：#<編號>（分支 <分支名>，最新 commit <前 7 碼>）
CI：<綠燈／紅燈>
檢查：npm test <N> 個通過｜balance:quick 新手 <x>%、熟練 <y>%｜build <成功／失敗>
改了：<檔案清單>
重點：<1–3 行說明做了什麼、跟規範或任務卡不同的地方>
截圖：<本機路徑＋一句描述；沒有就寫「無」>
要 PM 決定：<問題；沒有就寫「無」>
```
````
- 一段就好，不要拆成好幾段；不要寫「稍後補上」。
- 數字照實際輸出填，不要估。

### 美術／UI 變更的截圖
`gh` 指令不能上傳圖片，repo 也不能放圖片檔，所以**不用把圖貼進 PR**。請改成：
- 用 Playwright 以 405×760、DPR 2 截圖，存在 repo 外面（例如 `../shots/`）。
- PR 說明的「截圖」段落寫：每張圖的本機路徑，以及**用文字描述看到什麼**（例如「女王背上粉紅披風三片尾巴清楚可見，小卡皮露在上方」）。
- PM 審查時會自己截圖核對。

### Commit 訊息格式
```
<類型>: <一句話說明>

<為什麼改、改了什麼（可省略）>
```
類型：`功能`、`修正`、`美術`、`數值`、`文件`、`重構`、`測試`。例：`功能: 預算制波次生成器`

## 5. 常見任務做法

### 美術（全部程式產生，沒有圖檔）
- 新造型用 `src/render/10-gfx.ts` 的 `Soup`（box／sph／cyl／cone 拼成低多邊形、頂點色）。
- 顏色只用 `src/render/00-util.ts` 的 `COL` 色票；要新顏色先加進色票。
- 角色用零件組合（參考 `50-rig.ts` 的 `Capy`），動畫在 `update(dt)` 裡用數學算，不用動畫檔。
- 改畫面後：`npm run build`，用 Playwright 開 `dist/index.html` 以手機直式（405×760、DPR 2）截圖確認。

### 介面（UI）
- **一律照 `docs/UI-style.md`**（完全去背極簡風格）：沒有框線、介面不用 emoji、不要任何底板／玻璃膠囊／卡片底／按鈕底色，完全去背、靠文字陰影與光暈保證可讀；字用規範裡的層級與標籤色（最小 12px）。
- 顏色、陰影、間距、動態都用 `UI-style.md` §2.2 的 CSS 變數，不要另外寫死數值。

### 調一種塔、一種敵人、一波怪
只改 `data/towers.json`／`data/enemies.json`／`data/waves.json`；若需要新機制才動 `src/logic/sim.ts`，並補測試。

## 6. 指令
| 指令 | 用途 |
|---|---|
| `npm i` | 安裝套件（第一次） |
| `npm run dev` | 本機開發伺服器 |
| `npm test` | 單元測試 |
| `npm run balance:quick` | 平衡快速檢查（內容開發期用，約 40 秒） |
| `npm run balance` | 完整平衡模擬（調校期用：`npm run balance -- 300`） |
| `npm run build` | 打包成 `dist/index.html` |

## 7. M2：導入 Cinderwatch（進行中）
- 計畫與任務卡：**`docs/M2-plan.md`**。PM 交辦任務時會指定卡號（A1、A2…），照卡上的白名單與驗收做。
- 參考原始碼放在 repo **外面**：`git clone https://github.com/kevintngo/cinderwatch ../cinderwatch-ref`，只讀不改、不得放進本 repo。
- 借用或改寫 Cinderwatch 程式碼時，在 `THIRD_PARTY_NOTICES.md` 保留它的 MIT 授權全文（只需加一次）。
- 畫面已改為 Three.js 3D（`src/render/`，PM 負責），音效在 `src/audio/`。這兩個資料夾照 Cinderwatch 用**數字前綴檔名**表示依賴順序（`00-util`、`10-gfx`、`20-post`…`90-main`）。
- Cinderwatch 把規則和畫面混在一起，**我們不照抄這點**：規則一律留在 `src/logic/`，畫面只透過 `sim.drainEvents()` 的事件反應。

## 8. 不要做的事
- 不要加入圖片、模型、音效檔；美術與音效一律程式產生。
- 不要提交 `node_modules/`、`dist/`、任何金鑰或 `.env`。
- 不要改 `.github/workflows/`、本檔（`AGENTS.md`）、`CLAUDE.md`，除非任務明確要求。
- 不要為了讓測試過而刪測試或放寬平衡門檻。
