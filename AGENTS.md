# 卡皮巴拉守橘塔防 — AI 協作規則（所有 AI 共用）

> 本檔給所有 AI 編碼工具讀（Antigravity、Claude、其他支援 AGENTS.md 的工具）。
> 角色：**製作人 JobSu** 決定方向與審核美術／耐玩度；**PM（Claude）** 負責規格、架構、整合與合併；**其他 AI（如 Antigravity）** 依 PM 交辦的任務實作。

## 1. 專案是什麼
手機直式網頁塔防＋卡牌 Roguelike：卡皮巴拉沿路衝向橘子樹，玩家蓋水系塔把牠們「洗乾淨」。
技術：Phaser 4 + TypeScript + Vite，輸出單一 `dist/index.html`。

## 2. 架構（不可違反）
| 路徑 | 規則 |
|---|---|
| `data/*.json` | **唯一數值來源**（塔、敵人、波次、卡牌、地圖）。加內容＝改資料，不改程式 |
| `src/logic/` | 純規則層，**禁止 import Phaser**。固定 1/60 秒步進、`mulberry32` 固定種子，同種子必定同結果 |
| `src/scenes/` | Phaser 畫面層，只讀 `Sim` 狀態、呼叫 `build/upgrade/sell/startWave/pickCard/reroll`，不得自行改數值 |
| `src/assets/` | 去背切格後的 sprite sheet ＋ `sprites.json`（方向、格數、錨點、縮放） |
| `tools/` | `balance.ts` 無頭平衡模擬；`process_sheet.py` 切圖腳本 |

## 3. 品質門檻
1. 改 `src/logic/` 必須補或更新 `*.test.ts`，`npm test` 全綠才算完成。
2. 改數值後跑 `npm run balance`：新手機器人勝率 **50–70%**、熟練機器人 **≥ 95%**。
3. 手機直式 720×1280 邏輯解析度，觸控區不得小於 88px。
4. 介面文字、註解、commit 訊息一律**繁體中文（台灣用語）**。
5. 不得新增執行期依賴套件（`dependencies`），除非任務明確要求。

## 4. GitHub 協作流程（重要）
**不要直接推送到 `main`。** 每個任務一條分支、一個 PR：

1. 從最新的 `main` 開分支，命名：`antigravity/<任務簡述>`（Claude 用 `claude/<任務簡述>`）。
   例：`antigravity/cannon-sprites`、`antigravity/fix-card-ui`
2. 只改任務白名單內的檔案。
3. 推送前在本機跑過：`npm test`、`npm run balance`、`npm run build`，三個都要成功。
4. 開 PR 到 `main`，PR 說明照 `.github/pull_request_template.md` 填。
5. GitHub Actions（`測試與打包`）必須是綠燈。紅燈就修到綠燈為止，不要開新 PR 繞過。
6. **PR 由 PM（Claude）審查後合併**，你不要自己合併，也不要 force push 到別人的分支。
7. 合併後刪除分支；下一個任務重新從 `main` 開分支。

### Commit 訊息格式
```
<類型>: <一句話說明>

<為什麼改、改了什麼（可省略）>
```
類型：`功能`、`修正`、`美術`、`數值`、`文件`、`重構`、`測試`。例：`美術: 接入高壓水砲五方向 sprite`

## 5. 常見任務做法

### 接入新 sprite（例：高壓水砲）
1. 原圖由製作人放在本機 `Downloads\TD carpy\01_原圖_待處理\`，檔名 `tower_<塔名>_<欄>x<列>_<方向>.jpg`。
2. 切圖：`python tools/process_sheet.py <原圖> <欄> <列> src/assets/<塔名>_<方向>.png 0.6`
   （需要 Python 3 + `pillow numpy scipy`）
3. 在 `src/assets/sprites.json` 新增一筆，欄位照現有的 `watergun_*`：`tower`、`dir`（s/se/e/ne/n/sw/w/nw）、`file`、`frameWidth`、`frameHeight`、`cols`、`rows`、`originX`、`originY`、`scale`。
4. 有方向的塔：每列 1–3 格待機、其餘為射擊；列＝Lv1、Lv2、Lv3 分支 A、Lv3 分支 B。缺的西側方向由程式鏡像東側，**不用**自己做鏡像圖。
5. 打包後實際開 `dist/index.html` 蓋塔測試，確認方向、大小、底座位置正確。

### 加一張卡、一種敵人、一波怪
只改 `data/cards.json`／`data/enemies.json`／`data/waves.json`；若需要新機制才動 `src/logic/sim.ts`，並補測試。

## 6. 指令
| 指令 | 用途 |
|---|---|
| `npm i` | 安裝套件（第一次） |
| `npm run dev` | 本機開發伺服器 |
| `npm test` | 單元測試 |
| `npm run balance` | 平衡模擬（可加局數：`npm run balance -- 300`） |
| `npm run build` | 打包成 `dist/index.html` |

## 7. M2：導入 Cinderwatch（進行中）
- 計畫與任務卡：**`docs/M2-plan.md`**。PM 交辦任務時會指定卡號（A1、A2…），照卡上的白名單與驗收做。
- 參考原始碼放在 repo **外面**：`git clone https://github.com/kevintngo/cinderwatch ../cinderwatch-ref`，只讀不改、不得放進本 repo。
- 借用或改寫 Cinderwatch 程式碼時，在 `THIRD_PARTY_NOTICES.md` 保留它的 MIT 授權全文（只需加一次）。
- 畫面改為 Three.js 3D（`src/render/`，PM 負責），音效在 `src/audio/`。這兩個資料夾照 Cinderwatch 用**數字前綴檔名**表示依賴順序（`00-util`、`10-gfx`、`20-post`…`90-main`）。
- Cinderwatch 把規則和畫面混在一起，**我們不照抄這點**：規則一律留在 `src/logic/`，畫面只透過 `sim.drainEvents()` 的事件反應。

## 8. 不要做的事
- 不要把 Gemini 原圖（`01_原圖_待處理` 的 jpg）放進 repo，只放切好的 `src/assets/*.png`。
- 不要提交 `node_modules/`、`dist/`、任何金鑰或 `.env`。
- 不要改 `.github/workflows/`、本檔（`AGENTS.md`）、`CLAUDE.md`，除非任務明確要求。
- 不要為了讓測試過而刪測試或放寬平衡門檻。
