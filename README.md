# 卡皮巴拉守橘塔防

髒兮兮的卡皮巴拉沿著小路衝向橘子樹，用水系塔把牠們洗香香。手機直式網頁塔防：一局一張地圖、10 波、第 10 波 Boss，四種塔（水槍、水球、泡泡、勇士澡堂）。

- 技術：Three.js 3D（美術全部程式產生）+ TypeScript + Vite（輸出單一 HTML）
- 架構與 AI 協作規則：見 [AGENTS.md](AGENTS.md)（所有 AI 共用）

## 指令

| 指令 | 用途 |
|---|---|
| `npm i` | 安裝套件 |
| `npm run dev` | 本機開發伺服器 |
| `npm test` | 規則層單元測試 |
| `npm run balance` | 無頭平衡模擬（新手／熟練機器人勝率） |
| `npm run build` | 打包成 `dist/index.html` |
| `npm run shot -- "<query>" out.png [--mobile]` | 無頭截圖（`--mobile` 為 405×760、DPR 2） |

### URL 除錯旗標

可在網址加上查詢參數進行除錯（例如 `dist/index.html?seed=1&wave=10&ff=20&fps=1`）：
- `seed`：固定隨機種子（整數）
- `wave`：直接從第 N 波開局並補發對應金幣
- `ff`：開場快轉 N 秒
- `speed`：模擬倍率
- `manual`：`1`/`0`
- `fps`：`1` 時於右下角顯示影格時間
- `yaw` / `elev`：攝影機角度（度）
- `post`：`0` 關閉後製效果

推送到 `main` 會自動跑測試、平衡模擬並打包；打包好的 `index.html` 可在 Actions 頁面下載。

## 資料夾

| 路徑 | 內容 |
|---|---|
| `data/` | 塔、敵人、波次、地圖數值（唯一數值來源） |
| `src/logic/` | 純規則層，不依賴畫面程式 |
| `src/render/` | Three.js 畫面層（數字前綴＝依賴順序） |
| `src/sample.ts` | 卡皮樣品頁（`npm run build:sample`） |
| `tools/` | 平衡模擬 |
