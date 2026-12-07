# 創峰智慧餐飲系統 — 推廣網站（分頁版）

對外攬客用的行銷網站（黑金風格），與點餐系統本體無關。
**原本一頁式已拆成多個分頁**（8 個主要頁＋條款／隱私 2 頁），架構對齊同業（eat-g）的做法。

## 網址

| 頁面 | 路徑 | 內容 |
|---|---|---|
| 首頁 | `/` | Hero＋精選優勢 6 格＋五步摘要＋方案摘要＋4 題 FAQ＋CTA |
| 功能介紹 | `/features.html` | 9 項功能詳述＋金流物流架構＋第三方串接（外送平台／車隊／金流／發票） |
| 價格 | `/pricing.html` | 兩方案＋4 張加購＋比較表＋代辦價目＋試算器 |
| 政府補助 | `/subsidy.html` | 補助額度、四類補助、申請流程、官方申請入口 |
| 方案比較 | `/compare.html` | 與 7 家同業對照 |
| 怎麼開始 | `/start.html` | 五步流程（6 張實機截圖）＋卡住找誰 |
| 常見問題 | `/faq.html` | 9 題 FAQ |
| 聯絡我們 | `/contact.html` | 表單＋電話／Email＋三步流程 |
| 服務條款 | `/terms.html` | 法律頁 |
| 隱私權政策 | `/privacy.html` | 法律頁 |

官網：`https://chuangfeng.live/`　實機 DEMO：`https://chuangfeng.live/xinyue/`

## 分頁是怎麼產生的

站上只有靜態 HTML，**沒有建置流程**，GitHub Pages 直接服務。
共用的頁首／頁尾／CSS／JS 目前複製在每個檔案裡。

> ⚠️ 改導覽列或頁尾時，**8 個有導覽列的檔案都要改**（index / features / pricing / compare / start / faq / contact / subsidy）。
> terms、privacy 只有簡易頁首，沒有主導覽列。
> 若之後常改，可改成建置腳本產生，但會多一層維運成本。

## 要改價格 / 文案時

| 想改什麼 | 去哪一個檔案找 |
|---|---|
| 方案價格 9,800／15,800 | `pricing.html`（首頁摘要也在 `index.html`）|
| 加購 1,800／3,000／1,500 | `pricing.html` |
| 代辦價目表 | `pricing.html` 的 `id="setup"` |
| 試算器邏輯 | 各頁頁尾的 `function recalcQuote()`（以 `pricing.html` 為準）|
| 五步流程 | `start.html` |
| 功能說明 | `features.html` |
| 第三方串接內容 | `features.html` 的 `id="integrations"`（首頁摘要在 `index.html`）|
| 政府補助內容 | `pricing.html` 的 `id="subsidy"`（首頁摘要在 `index.html`）|
| FAQ | `faq.html`（首頁只有 4 題摘要）|
| 電話／Email | 搜尋 `0909494143`、`service@chuangfeng.live` |
| 導覽列 | 每個檔案的 `<header>`（約在檔案前面）|

## 互動行為

- **方案按鈕**：`selectPlanForInquiry()` 會把方案寫進 `localStorage.cf_plan_note`，再跳到 `contact.html`，表單會自動帶入。
- **試算器**：勾選後即時計算，按「複製此組合並預約」會複製明細、存進 localStorage、跳到聯絡頁。
- **表單送出**：複製明細 + 顯示成功訊息 + 提供「用 Email 寄出」按鈕（`mailto:` 到 service@chuangfeng.live）。
  ※ 目前**沒有後端收單**；要真的收信需接 Formspree／Google Form／自家 API。

## 右側浮動聯絡按鈕（LINE／電話／Email）

- 元件：`assets/contact-dock.js`（自動建立 DOM）＋ `assets/contact-dock.css`；每個 HTML 檔在 `</body>` 前都有兩行 include。
- 行為：桌機**滑到哪一顆按鈕，就只顯示那一顆的卡片**——LINE 顯示 QR Code＋加好友按鈕、電話顯示號碼、Email 顯示信箱；手機點按鈕直接開 LINE／撥號／開信。
- 圖示：LINE 按鈕使用 `assets/line-icon.png`（LINE App 圖示），電話與 Email 用 emoji。
- 要改資料：改 `assets/contact-dock.js` 最上方的 `LINE_URL`（目前 `https://lin.ee/SF8Ovts`）、`PHONE_DISPLAY`／`PHONE_TEL`、`MAIL`。
- 要換 QR Code：直接換掉 `assets/line-qr.png`（正方形、白底，建議 320×320 以上）。
- 預覽單張卡片：任一頁加 `?dock=line`、`?dock=phone` 或 `?dock=mail`。
- 新增頁面時，把下面兩行貼在 `</body>` 前：

```html
<link rel="stylesheet" href="assets/contact-dock.css">
<script src="assets/contact-dock.js" defer></script>
```

## 截圖（`img/`）

`step-menu / step-stock / step-printer / step-qr / step-orders / step-reports`（JPEG，1100px，75–110KB）。
系統介面改版後要重拍，否則客人看到的是舊畫面。

## 待補資料

- 公司統一編號與營業地址
- 正式網域（現在掛在 GitHub Pages 子路徑）
- 後端收單服務（目前表單只複製＋開信件草稿）

## 大字模式（訪客可切換）

- 推廣頁：頁首右側「🔠 大字」按鈕（手機在第二列選單最左邊的「🔠 大字」）。
- 點餐系統：菜單標題列「🔠 大字：關」按鈕。
- 設定存在裝置（`localStorage`）：推廣頁 `cf_text_large`、點餐系統 `xinyue_text_large`。
- 放大倍率約 +13～17%：推廣頁 15→17px、點餐系統 15→17.5px；手機版頁首刻意不放大，避免品牌名稱被截斷。
- 要調整倍率，改各頁 CSS 的 `body.text-large [class*="text-[15px]"]` 規則即可。
## 方案比較頁（compare.html）

- 網址：`/compare.html`，導覽列「方案比較」可進入。
- 表格 7 欄 × 13 列：我們 vs 5 種市場常見做法（連鎖 POS 訂閱制、外送平台後台、抽成型平台、免費 App、客製外包）。
- **具名比較（2026-12-06 更新）**：iCHEF、快一點 QuickClick、微碧 WEIBY、肚肚 dudoo、你訂 Nidin、inline、普市集 Posky，共 8 欄（含我們）× 10 個項目。
- 價格來源：各品牌**官網公開頁面**（iCHEF 定價頁、快一點價格頁、微碧定價頁、肚肚 POS 頁、普市集免費版頁）；官網沒寫的欄位一律寫「官網未標示」，**不補第三方數字**。
- inline 與你訂的數字為公開整理值（官網未直接列價），已在「資料來源」區塊註明以官網與顧問報價為準。
- **不放競業官網連結**（避免幫對方導流）：只保留頁面上的查價日與更正聲明（來信 48 小時內更正）。
- **符號規則**：「-」＝該品牌官網未公開；「X」＝不提供；不寫「無合約」，我們寫「**不綁約**（另簽服務規章）」。
- 另有「一年差多少」試算區與「我們不如人的地方」4 點。

### 具名比較的維護規則（重要）

1. 每次改動價格，同步更新頁面上的「查價日」。
2. 只寫官網寫得到的內容，其餘寫「官網未標示」或「洽詢」。
3. 不寫「爛」「差」這類評價字眼，只陳述事實（月費、抽成、合約）。
4. 收到品牌方更正要求，先下架該欄位資料，再查證後更新。
## 現場營運賣點（v3.9.x 對應）

推廣頁已把點餐系統後台的新功能寫成賣點：

| 系統功能 | 推廣頁位置 |
|---|---|
| 內用桌況看板（空桌／使用中／待結）| `features.html#floor` 第 1 張卡、`index.html` 新區塊 |
| 先吃後結流程（未結帳→已補結帳→已完成）| `features.html#floor` 第 2 張卡、`faq.html` 新增 1 題 |
| 內用／外帶／外送分區設定 | `features.html#floor` 第 3 張卡、`pricing.html` 基礎版清單 |
| 訂單三欄並排 | `features.html#floor` 第 4 張卡 |
| 四層篩選（日期／狀態／類型／桌號）| `features.html#floor` 第 5 張卡 |
| 大字模式＋手機後台 | `features.html#floor` 第 6 張卡 |

之後系統再加功能，同步更新這幾處即可。
## 「勝」印章與各家弱點（compare.html）

- 表格中 5 個項目（計費方式、起跳價、合約、自有官網外送、資料所有權）在我們的格子上有紅色「勝」印章。
- 印章用 CSS `td.win-cell::after` 產生，沒有額外圖片。
- 表格上方有「10 個項目中，我們在 5 項取得優勢」統計列。**判定標準不對外显示**（銷售頁不列會引起質疑的細節），只在內部文件記錄。
- 下方 `#weakness` 區塊：7 家各自的限制（費用結構、綁約、功能範圍），只寫官網查得到的事。
- 抽成同為 0% 的品牌（你訂、inline、普市集）**不標勝**，並在頁面上說明原因。
## 首頁銷售結構（給業務推銷用）

首頁區塊順序刻意這樣排，對應老闆的決策心理：

1. **Hero**：0% 抽成、$9,800、即時同步 → 先給三個數字
2. **THE REAL COST（三筆錢）**：月費 $0／抽成 0%／硬體 $0 → 直接打「訂閱制每年多花 1.5～2.3 萬」
3. **WHY CHUANGFENG（精選優勢 6 格）** → 功能面
4. **FLOOR MANAGEMENT（內用現場 4 格）** → 差異化
5. **YOUR CONCERNS（老闆三個疑慮）**：便宜會不會沒人管、不收月費怎麼活、資料拿得走嗎 → 先處理反對意見
6. **HOW TO START（五步）** → 降低啟動門檻
7. **PRICING / QUICK FAQ / CTA**

推銷時建議順序：先給「三筆錢」那一段，再開實機 DEMO，最後才談方案。
## 網站結構（2026/12 起）

| 位置 | 內容 |
|---|---|
| `chuangfeng.live/` | 官網（本資料夾的推廣頁，GitHub Pages 根目錄） |
| `chuangfeng.live/xinyue/` | 昕悅點餐系統（`xinyue/` 資料夾） |

### 新店家怎麼開

1. 複製 `xinyue/` 成新資料夾（例如 `store-b/`），裡面的 `index.html`、`sw.js`、`manifest.json`、三張 icon 一起帶走。
2. 改 `index.html` 裡的 `STORE_ID`、Firebase 設定與 `ALLOWED_DOMAINS`。
3. 網址就是 `chuangfeng.live/store-b/`。

> 推廣頁根目錄的 DEMO 連結目前指向 `xinyue/`，新店家上線後可以再加一個入口。
