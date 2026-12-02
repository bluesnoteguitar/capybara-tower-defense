# 卡皮巴拉守橘塔防 Capybara Tower Defense

> A portrait-first 3D isometric tower defense in a single HTML file, built procedurally with Three.js and TypeScript with zero external image or audio assets. Defend the orange tree across five biomes against 18 mud-loving capybara variants and five signature bosses using eight upgradable water towers. Waves grow visibly stronger, a mischievous between-wave slot machine lets you gamble gold for upgrades or tougher enemies, and an interactive 3D bestiary tracks every capybara you have scrubbed clean.

用 Three.js 3D 程式產生的手機直式網頁塔防：守住橘子樹，用水系塔把髒兮兮的卡皮巴拉通通洗香香。

**[在瀏覽器裡玩](https://bluesnoteguitar.github.io/capybara-tower-defense/)** · [看 20 秒遊戲畫面](https://bluesnoteguitar.github.io/capybara-tower-defense/media/gameplay-20s.mp4) · [提供意見給作者](https://forms.gle/K4Y7RH1Bmv9ZE2wx9)

![戰鬥畫面](media/screenshot.jpg)

## 遊戲內容

- **8 座水系塔，每座 3 級＋Lv3 雙分支**：水槍塔、水球塔、泡泡塔、勇士澡堂、灑水器、消防栓、水井、三溫暖塔。升到第 3 級可依戰況選擇兩種不同特化路線。
- **18 隻卡皮巴拉怪物（13 種小怪＋5 隻 Boss），6 種體型與各自習性**：四足（`quad`）、雙足站立（`biped`）、跳躍（`hopper`）、飛行（`flyer`）、肚皮滑行（`slider`）與鑽地（`burrower`），包含會越跑越快的暴躁卡皮、自爆濺泥的泥彈卡皮、替同伴加速的啦啦隊卡皮、沒持續洗就會回血的泡湯大卡皮等。
- **5 張地圖與專屬 Boss**：灰燼山道（泥潭巨無霸 歐卡皮卡）、霜落雪原（雪原巨卡皮）、沼澤（卡皮女王）、烈日沙漠（沙丘法老卡皮），最終魔王關是唯一的夜晚地圖熔岩傷痕（熔岩巨像卡皮）。每張地圖 5 波、第 5 波 Boss 登場，皆有 2 秒特寫鏡頭、專屬招牌動作與首次技能演出。每張地圖也有自己的小怪：灰燼山道是乾淨／半髒／全髒卡皮，霜落雪原是小卡皮／滑溜水獺／卡皮媽媽，沼澤是跳跳蛙／泥巴鳥，烈日沙漠是鑽泥卡皮／泥彈卡皮，熔岩傷痕是暴躁卡皮／啦啦隊卡皮／泡湯大卡皮。
- **開局挑 4 座塔＋新塔解鎖＋怪物圖鑑**：每局開局從已解鎖塔種挑出 4 座出戰；達成解鎖條件後獲得新塔；圖鑑收錄 18 隻怪物的即時 3D 旋轉頭像、數值與世界觀介紹。
- **一波比一波強＋動態難度**：怪物血量每波成長 10%、體型也逐波變大；每換一張地圖難度再往上一階（換圖時顯示難度星等，各地圖強度用機器人逐張校正，勝率一張比一張低）；開波時橫幅直接顯示「第 N 波・怪物血量 ×X」。同時依玩家表現動態調整壓力：每波零漏怪就加壓、漏怪太多就放水。
- **瘋狂小丑拉霸**：每波結束跳出一顆程式產生的立體小丑頭，嘴巴就是拉霸機的轉輪窗，會眨眼、亂看，還會講些意味不明的話（「祝你好運」「不壞的選擇」）；每拉一次 10 金幣，三個一樣才中：三座塔＝全部塔攻擊力／射速／射程提升、三個金幣＝每隻怪掉的金幣變多、三個橘子＝補橘子並且之後每波回復；抽到三個髒卡皮則怪物血量／跑速／數量提升。加成一路累積、整輪遊戲有效（換地圖、同圖重來都保留），目前的加成顯示在畫面左上角。按「不玩了」或金幣不足才收起，開著時戰場暫停。
- **通關慶祝與分享**：五張地圖第一次全破時灑彩帶、跳出恭喜畫面與戰績（遊玩時間、洗乾淨數量、重來次數、累計金幣），並自動畫一張跟遊戲同風格的分享卡（1080×1350）；可用手機系統分享（附圖）、LINE、複製連結或存成圖片，之後可繼續挑戰更難的第二輪。
- **戰場舒適設計**：建塔時自動暫停並特寫塔位、雙指縮放可放大到貼近怪物；最終關熔岩傷痕為夜晚地圖，配備火炬照明與怪物輪廓光；開啟網頁先看到遊戲簡介與「提供意見給作者」連結。
- **微縮模型畫面風格，全部程式產生沒有素材檔**：場景以約半解析度繪製，加上有序抖色、移軸景深、暗角與底片顆粒；所有 3D 模型、貼圖、介面圖示與合成音效皆由程式即時產生，最終打包為單一 `dist/index.html`。

![五張地圖](media/biomes.jpg)

![五隻 Boss 出場特寫](media/bosses.jpg)

### 怪物圖鑑、Lv3 雙分支與拉霸機

![怪物圖鑑](media/bestiary.jpg)

<p>
  <img src="media/branches.jpg" alt="Lv3 雙分支升級" width="49%">
  <img src="media/slot.jpg" alt="每波結束的惡搞拉霸機" width="49%">
</p>

## 操作方式

第一次點擊、觸控或按鍵會解鎖瀏覽器音效；切換到背景分頁時會自動靜音並釋放螢幕常亮鎖定。

### 手機／平板觸控

| 操作 | 功能 |
| --- | --- |
| 點擊空塔位 | 開啟建塔選單 |
| 點選建塔選單中的塔 | 預覽射程圈與數值；再點一次建造（勇士澡堂可直接點白色走道大圈建造） |
| 點擊已建好的塔 | 開啟升級／賣出選單（賣出需點兩下確認；勇士澡堂可點「移動集合點」） |
| 點擊「第 N 波」按鈕 | 提早叫出下一波並獲得額外金幣 |
| 波次結束的拉霸機 | 點拉桿或「拉一次」花 10 金幣抽獎；「不玩了」收起並繼續倒數 |
| 橘子被撞光 | 「在這張地圖重來」：同一張地圖從第 1 波重打（塔拆光、金幣與橘子樹重置）；或回到第 1 張地圖重新挑塔 |
| 單指拖曳地面 | 平移鏡頭視角 |
| 雙指開合 | 縮放鏡頭 |
| 快速點兩下地面 | 回到全圖預設視角 |
| 右上方圖示列 | 暫停／繼續、切換速度（1×／2×）、靜音切換、回到全圖 |
| Boss 特寫期間點擊畫面 | 同一局第二次起遇見同一隻 Boss 可跳過特寫 |
| 圖鑑介紹頁左右拖曳頭像 | 自由旋轉 3D 怪物模型 |

### 電腦滑鼠／鍵盤

| 輸入 | 功能 |
| --- | --- |
| 左鍵點擊 | 選取塔位、建塔、升級、賣出與介面操作 |
| 左鍵拖曳地面 | 平移鏡頭視角 |
| 滾輪 | 以游標位置為中心縮放鏡頭 |
| 快速連點兩下地面 | 回到全圖預設視角 |
| `P` 或 `空白鍵` | 暫停／繼續遊戲（暫停時仍可移動視角與建塔） |
| `1` – `4` | 建塔選單開啟時快速選取第 1–4 座塔 |
| `←` / `→` | 在怪物圖鑑介紹頁切換上一隻／下一隻怪物 |

## 執行與打包

```bash
npm i              # 安裝開發與打包相依套件
npm run dev        # 啟動本機 Vite 開發伺服器
npm test           # 執行 Vitest 規則層單元測試
npm run balance:quick  # 快速平衡模擬（60 局，開發期使用）
npm run balance    # 完整平衡模擬（預設 300 局）
npm run build      # 打包成單一檔案 dist/index.html
npm run build:sample   # 打包卡皮樣品展示頁
npm run shot -- "?seed=1&wave=10" out.png --mobile  # 無頭手機直式截圖
```

### URL 除錯旗標

可在網址加上查詢參數進行測試（例如 `dist/index.html?seed=1&wave=10&ff=20&fps=1`）：

| 旗標 | 說明 |
| --- | --- |
| `seed=N` | 固定隨機種子（整數） |
| `wave=N` | 直接從第 N 波開局並補發對應金幣 |
| `ff=S` | 開場快轉 S 秒 |
| `speed=M` | 預設模擬倍率（0.1–32） |
| `manual=1` | 手動模式開關（`1`/`0`） |
| `fps=1` | 於右下角顯示影格時間與 FPS |
| `yaw=D` / `elev=D` | 覆寫攝影機水平角與仰角（度） |
| `post=0` | 關閉後製濾鏡效果 |

## 資料夾結構

| 路徑 | 內容 |
| --- | --- |
| `data/` | 遊戲唯一數值來源（`towers.json`、`enemies.json`、`waves.json`、`levels.json`、`map.json`、`roster.json`、`slots.json` 拉霸機費用與獎項機率） |
| `src/logic/` | 純規則層（固定 1/60s 步進、不依賴 Three.js）：`sim.ts`、`sim-rng.ts`、`layout.ts`、`waves.ts`、`meta.ts`、`commander.ts`、`bot.ts` 與測試 |
| `src/render/00-util.ts` | 數學工具、亂數與 `COL` 色票 |
| `src/render/10-gfx.ts` | 程式紋理、`Soup` 低多邊形幾何建構器 |
| `src/render/20-post.ts` | 離屏渲染與後製管線（抖色、移軸景深、暗角、顆粒） |
| `src/render/30-terrain.ts` | 五張地圖生成、火炬、橘子樹與地塊碎裂／升起轉場 |
| `src/render/40-fx.ts`、`41-weather.ts` | `InstancedMesh` 粒子池與天氣系統（雪、落灰、螢火蟲、沙塵、雨） |
| `src/render/50-rig.ts` | 角色骨架 `Capy` 與 `Scrubber`（6 種體型、動畫與 Boss 特寫動作） |
| `src/render/60-towers.ts`、`61-actors.ts` | 塔模型、敵人／勇士同步、頭上血條與事件特效 |
| `src/render/71-icons.ts`、`72-ui.ts`、`73-loadout.ts`、`74-portrait.ts`、`75-dev.ts` | 向量圖示、戰鬥 HUD、開局挑塔與怪物圖鑑、即時 3D 頭像、製作人面板 |
| `src/render/76-title.ts`、`77-slot.ts` | 進入遊戲畫面（簡介＋意見連結）、每波結束的立體拉霸機 |
| `src/render/90-main.ts` | 主迴圈、攝影機控制、手勢與螢幕常亮管理 |
| `src/audio/80-audio.ts` | Web Audio API 程式合成音效與環境聲景 |
| `tools/` | 平衡模擬（`balance.ts`）、參數掃描（`sweep.ts`）與無頭截圖（`shot.mjs`） |
| `media/` | 宣傳用靜態截圖與 20 秒遊戲實機影片（遊戲程式不讀取） |

## 開發方式

本專案採 AI 協作流程：**製作人 JobSu** 決定方向與審核美術／耐玩度；**PM（Claude）** 負責規格、架構、平衡、PR 審查合併，小型功能也直接實作；**實作（Antigravity）** 依任務卡白名單實作、驗收並提交 PR。每個改動都走分支＋PR，GitHub Actions 跑完測試與打包（綠燈）才合併，合併後自動發布到 GitHub Pages。

```mermaid
flowchart LR
  P["製作人 JobSu (方向與驗收)"] --> PM["PM Claude (規格、任務卡、直接實作)"]
  PM --> AG["實作 Antigravity (開發與自測)"]
  AG --> PR["GitHub PR + Actions CI"]
  PM --> PR
  PR --> PM
  PM --> Main["合併至 main 並自動發布 Pages"]
```

## 意見回饋

玩過覺得太難、太簡單、哪裡不順或想要什麼新功能，歡迎填 **[玩家意見表單](https://forms.gle/K4Y7RH1Bmv9ZE2wx9)**（不用登入）；有 GitHub 帳號也可以直接開 [Issue](https://github.com/bluesnoteguitar/capybara-tower-defense/issues/new?template=feedback.yml)。

## 致謝與授權

- 本專案採 **[MIT License](LICENSE)** 授權（Copyright © 2026 JobSu）。
- 3D 畫面架構、低多邊形幾何建構與後製管線參考並改寫自 **[Cinderwatch](https://github.com/kevintngo/cinderwatch)**（MIT License）。
- 使用 **[three.js](https://threejs.org/)** r170（MIT License）。完整第三方授權全文見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
