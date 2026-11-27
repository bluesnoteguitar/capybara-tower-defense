# 卡皮巴拉守橘塔防 — AI 協作規則

## 架構
- `data/*.json`：唯一數值來源（塔、敵人、波次、卡牌、地圖）。加內容＝改資料，不改程式。
- `src/logic/`：純規則層，**禁止 import Phaser**。固定 1/60 秒步進、`mulberry32` 固定種子，同種子必定同結果。
- `src/scenes/`：Phaser 畫面層，只讀 `Sim` 狀態、呼叫 `build/upgrade/sell/startWave/pickCard/reroll`，不得自行改數值。
- `tools/balance.ts`：無頭平衡模擬（`npm run balance`）。

## 工作規則
1. 每次任務只改白名單內的檔案。
2. 改 `src/logic/` 必須補或更新 `*.test.ts`，`npm test` 全綠才算完成。
3. 改數值後跑 `npm run balance`，新手機器人勝率要維持在 50–70%、熟練機器人 ≥ 95%。
4. 手機直式 720×1280 邏輯解析度，觸控區不得小於 88px。
5. 文字一律繁體中文（台灣用語）。

## 指令
`npm test`｜`npm run balance`｜`npm run build`（輸出單檔 `dist/index.html`）
