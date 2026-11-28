# 卡皮巴拉守橘塔防 — UI 設計規範（Apple 風格）

> 所有介面（HUD、建塔選單、開局挑塔、圖鑑、暫停、結束、製作人面板）都照這份做。
> 依據：Apple Human Interface Guidelines 的 **Liquid Glass** 與 **Materials**（2025 年 6 月起的 iOS 26 設計語言）。
> 我們是網頁遊戲，沒有系統元件可用，所以用 CSS 盡量模仿；做不到的地方以「看起來像」為準。

---

## 1. 核心原則（照 Apple 的說法，換成我們的情境）

| # | 原則 | 在我們遊戲裡的意思 |
|---|---|---|
| 1 | **戰場是內容，介面是浮在上面的一層** | 3D 戰場永遠是主角。介面（按鈕、選單、資訊）是一層浮在上面的玻璃，**不遮住戰場就不遮**。 |
| 2 | **玻璃只給「操作與導覽」用** | Liquid Glass 只用在可以點的東西：上方工具列、建塔選單、下方開波按鈕、彈出的選單。純資訊（波數、水滴、橘子）**直接把字放在畫面上，不加底**。 |
| 3 | **不要玻璃疊玻璃** | 玻璃面板裡面的按鈕不再做一層玻璃，改用「填色」（見 §4 Fill）。 |
| 4 | **少用、用在最重要的地方** | 畫面上同時出現的玻璃元件 ≤ 3 組（例如：上方工具列、建塔選單、下方開波按鈕）。 |
| 5 | **沒有框線** | 不畫 border。分隔靠：材質厚薄、填色深淺、間距、陰影。 |
| 6 | **字要讀得清楚** | 玻璃上的字用 §3 的標籤色；戰場上的字加柔和陰影。 |
| 7 | **按下去要有回饋** | 按下時輕微縮小＋從內部變亮（Apple：玻璃「由內而外發光」）。 |

---

## 2. 材質（Materials）

### 2.1 Liquid Glass（操作層）
兩種變體，照 HIG：

| 變體 | 用途 | CSS |
|---|---|---|
| **regular** | 大部分元件；字多的面板（建塔選單、暫停選單、彈窗） | 見下方 `--glass-regular` |
| **clear** | 只放在畫面很豐富的地方，而且字很少（上方工具列的圓形圖示鈕、開波膠囊） | 見下方 `--glass-clear`；下方戰場很亮時（白天地圖）**加 35% 黑色調暗層** |

**玻璃的四層（由下往上）**：
1. 背景模糊＋飽和（`backdrop-filter`）
2. 半透明底色（regular 較深、clear 很淡）
3. **邊緣高光**：上緣一條白色細光、下緣一條暗線（`inset` 陰影），四周一圈非常淡的漸層光（參考製作人給的 iOS 選單截圖右下角那道彩色反光）
4. 外陰影：柔、大、淡

### 2.2 Standard materials（內容層）
全螢幕的畫面（開局挑塔、圖鑑、製作人面板）的**背景**用標準材質，不用 Liquid Glass：

| 名稱 | 透明度感覺 | 用途 |
|---|---|---|
| `ultraThin` | 很透 | 暫停時蓋在戰場上的調暗層 |
| `thin` | 透 | — |
| `regular` | 中等（預設） | 開局挑塔、圖鑑的整頁背景 |
| `thick` | 較不透 | 製作人面板（字最多） |

### 2.3 設計 token（直接複製到 CSS）
```css
:root {
  /* 材質 */
  --glass-regular-bg: rgba(40, 40, 46, .42);
  --glass-clear-bg: rgba(255, 255, 255, .08);
  --glass-blur: blur(22px) saturate(180%);
  --glass-edge: inset 0 1px 0 rgba(255,255,255,.28), inset 0 -1px 0 rgba(0,0,0,.25), inset 0 0 0 .5px rgba(255,255,255,.10);
  --glass-shadow: 0 10px 30px rgba(0,0,0,.28), 0 2px 6px rgba(0,0,0,.18);
  --mat-ultrathin: rgba(20,20,24,.25); --mat-thin: rgba(20,20,24,.45);
  --mat-regular: rgba(20,20,24,.62);   --mat-thick: rgba(16,16,20,.80);
  --mat-blur: blur(28px) saturate(150%);
  --dim-35: rgba(0,0,0,.35);

  /* 填色（玻璃裡面的按鈕、卡片） */
  --fill-1: rgba(120,120,128,.36); --fill-2: rgba(120,120,128,.32);
  --fill-3: rgba(118,118,128,.24); --fill-4: rgba(118,118,128,.18);

  /* 標籤色（深色模式） */
  --label-1: #ffffff; --label-2: rgba(235,235,245,.60);
  --label-3: rgba(235,235,245,.30); --label-4: rgba(235,235,245,.16);

  /* 系統色（深色模式）：重點色只用橘子橘；其他用在狀態 */
  --tint: #ff9f0a;   /* 主要重點色＝橘子 */
  --blue: #0a84ff; --green: #30d158; --red: #ff453a; --yellow: #ffd60a; --pink: #ff375f; --teal: #64d2ff;

  /* 圓角（Apple 連續圓角，CSS 以一般圓角近似） */
  --r-capsule: 999px; --r-xl: 28px; --r-l: 22px; --r-m: 16px; --r-s: 12px;

  /* 間距：4 的倍數 */
  --s1: 4px; --s2: 8px; --s3: 12px; --s4: 16px; --s5: 20px; --s6: 24px;

  /* 動態 */
  --spring: cubic-bezier(.2, .9, .25, 1.15);
  --ease: cubic-bezier(.25, .1, .25, 1);
}
@media (prefers-reduced-transparency: reduce) {
  :root { --glass-regular-bg: rgba(40,40,46,.92); --glass-clear-bg: rgba(40,40,46,.88); --mat-regular: rgba(20,20,24,.95); }
}
```
> `prefers-reduced-transparency` 是 HIG 要求的「降低透明度」輔助設定；瀏覽器支援度不一，有支援就套用。

---

## 3. 文字（Typography）

字型：`-apple-system, "SF Pro Text", "PingFang TC", "Noto Sans TC", sans-serif`（Apple 裝置會用蘋方；其他裝置退回思源黑體）。數字一律 `font-variant-numeric: tabular-nums`。

照 iOS 的文字層級（CSS px＝pt）：

| 層級 | 大小／字重 | 用在 |
|---|---|---|
| Large Title | 34 / 700 | 結束畫面標題 |
| Title 1 | 28 / 700 | 波數、水滴幣 |
| Title 2 | 22 / 700 | 開局挑塔標題、彈窗標題 |
| Headline | 17 / 600 | 按鈕主要文字、塔名 |
| Body | 17 / 400 | 說明文字 |
| Subhead | 15 / 400 | 次要資訊（地圖名、難度） |
| Footnote | 13 / 400 | 數值說明、提示 |
| Caption | 12 / 400 | 圖示下的小字、費用 |

- 標籤色：主要文字 `--label-1`，次要 `--label-2`，停用 `--label-3`。**不要用純灰（例如 #888）**。
- 浮在戰場上（沒有玻璃底）的字：白字＋`text-shadow: 0 1px 2px rgba(0,0,0,.55), 0 0 12px rgba(0,0,0,.35)`，不要用粗描邊。

---

## 4. 元件

### 4.1 按鈕（四種，照 iOS）
| 樣式 | 外觀 | 用在 |
|---|---|---|
| **Filled（實心）** | `--tint` 底、白字、膠囊形 | 每個畫面最主要的一個動作：開波、開戰、確定 |
| **Tinted（淡色）** | 重點色 18% 透明底＋重點色字 | 次要動作：升級、分支選項 |
| **Gray（灰）** | `--fill-2` 底＋白字 | 一般動作：賣塔、收起、取消 |
| **Destructive** | 紅色字（Gray 底）或紅底白字（確認時） | 放棄重來、關閉製作人模式 |

- 尺寸：高度 ≥ 44px（＝邏輯 88px，符合 AGENTS 品質門檻）；膠囊或 `--r-m` 圓角。
- 按下：`transform: scale(.96)`、亮度 +8%，150ms `--spring`；放開回彈。
- 停用：`opacity:.4`，不要灰色字＋灰色底兩層疊。

### 4.2 圖示（Icons）
- **介面圖示一律用線條 SVG**，模仿 SF Symbols：24×24 viewBox、`stroke-width: 2`、圓頭圓角（`stroke-linecap/linejoin: round`）、單色 `currentColor`。
- **介面不用 emoji**（現在的 ⏸ 🔊 ⤢ 💧 🍊 🏳 🛠 都要換成 SVG）。水滴、橘子也畫成簡單的 SVG 圖示（可以有填色）。
- 例外：**塔的像素小圖示**是遊戲內容，保留（照 Apple：內容可以有自己的風格）。
- 圖示集中放在一個檔案（`src/render/71-icons.ts`），用 `icon('pause')` 取用。

### 4.3 上方工具列（HUD）
- 左上：波數（Title 1）＋地圖名與難度（Subhead、`--label-2`），**直接放在戰場上**，不加底。
- 右上：水滴幣（Title 1）＋橘子（Headline），不加底。
- 下面一排圓形圖示鈕（暫停、速度、音效、回到全圖）：**一個 clear 玻璃膠囊裡放 4 個圖示**（像 iOS 的工具列分組），不是 4 個獨立方塊。

### 4.4 建塔／升級選單（Popover）
- regular 玻璃、`--r-xl`，從塔位冒出，出現時 `scale(.92)→1`＋淡入 220ms `--spring`。
- 四個塔選項用 `--fill-3` 圓角方塊（玻璃裡不再疊玻璃）；選中的用 `--tint` 18% 底＋外圈 2px `--tint` **光暈**（box-shadow，不是 border）。
- 分支選擇做成**兩張並排卡片**，各寫名稱、一句說明、費用；下方 Footnote 提醒「選了就不能改」。

### 4.5 下方開波按鈕
- Filled 膠囊（橘色），主文字 Headline、副文字 Caption。
- 波次進行中改成 clear 玻璃膠囊顯示「第 N 波進行中」。

### 4.6 暫停選單（Action Sheet）
- 戰場蓋一層 `ultraThin` 調暗。
- 從底部滑上來的 regular 玻璃面板（`--r-xl`），內有：「繼續」（Filled）、「放棄重來」（Destructive，點了跳出確認對話框，**不要**用「再點一次」）。

### 4.7 確認對話框（Alert）
- 置中、寬 270px、regular 玻璃、`--r-l`；標題 Headline、說明 Footnote；兩顆按鈕左右並排，中間用 0.5px 分隔線（唯一允許的「線」，顏色 `--label-4`）。

### 4.8 開局挑塔、圖鑑（Sheet）
- 從下往上滑出的**全頁 Sheet**：頂端有 36×5 的灰色拖曳把手、標題 Title 2。
- 背景用 `regular` 標準材質（不是 Liquid Glass）。
- 「出戰塔／怪物圖鑑」切換用 **Segmented Control**（一條 `--fill-3` 膠囊，選中的那段是白色 22% 圓角塊、白字）。
- 塔卡片：`--fill-4` 圓角 `--r-l`，選中加 `--tint` 光暈與右上角數字徽章（實心橘圓）。
- 圖鑑用 **inset grouped list** 樣式（iOS 設定頁那種）：一組一個圓角區塊，每列左圖示、中名稱與說明、右數字。

### 4.9 提示（Toast／Banner）
- 頂部置中 clear 玻璃膠囊，像 Dynamic Island 下方的通知：從上滑下＋淡入，2.6 秒後收回。

### 4.10 製作人面板
- 底部 Sheet、`thick` 材質（字最多）。選項用 Segmented Control 與 **Toggle**（iOS 綠色開關），不要用一排排按鈕。

---

## 5. 動態（Motion）
| 動作 | 時間 | 曲線 |
|---|---|---|
| 按鈕按下／放開 | 150ms | `--spring` |
| Popover 出現 | 220ms | `--spring` |
| Sheet 滑上／滑下 | 350ms | `--spring` |
| 淡入淡出 | 200ms | `--ease` |

`prefers-reduced-motion` 時：只留淡入淡出，不縮放、不滑動。

---

## 6. 檢查清單（交 PR 前逐項打勾）
- [ ] 沒有任何 `border`（Alert 的 0.5px 分隔線除外）
- [ ] 介面沒有 emoji（塔的像素圖示除外）
- [ ] 玻璃元件同時 ≤ 3 組；沒有玻璃疊玻璃
- [ ] 純資訊（波數、水滴、橘子）沒有加底
- [ ] 所有可點的東西高度 ≥ 44px
- [ ] 字只用 §3 的層級與標籤色
- [ ] 白天地圖（霜落雪原、沼澤、烈日沙漠）上，clear 玻璃上的字仍讀得清楚
- [ ] `prefers-reduced-motion`、`prefers-reduced-transparency` 有處理
