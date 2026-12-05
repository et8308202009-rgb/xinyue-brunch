# 創峰智慧餐飲系統 — 推廣網站（分頁版）

對外攬客用的行銷網站（黑金風格），與點餐系統本體無關。
**原本一頁式已拆成 6 個分頁**，架構對齊同業（eat-g）的做法。

## 網址

| 頁面 | 路徑 | 內容 |
|---|---|---|
| 首頁 | `/promo/` | Hero＋精選優勢 6 格＋五步摘要＋方案摘要＋4 題 FAQ＋CTA |
| 功能介紹 | `/promo/features.html` | 9 項功能詳述＋金流物流架構 |
| 價格 | `/promo/pricing.html` | 兩方案＋4 張加購＋比較表＋代辦價目＋試算器 |
| 怎麼開始 | `/promo/start.html` | 五步流程（6 張實機截圖）＋卡住找誰 |
| 常見問題 | `/promo/faq.html` | 8 題 FAQ |
| 聯絡我們 | `/promo/contact.html` | 表單＋電話／Email＋三步流程 |
| 服務條款 | `/promo/terms.html` | 法律頁 |
| 隱私權政策 | `/promo/privacy.html` | 法律頁 |

實機 DEMO：`https://et8308202009-rgb.github.io/xinyue-brunch/`

## 分頁是怎麼產生的

站上只有靜態 HTML，**沒有建置流程**，GitHub Pages 直接服務。
共用的頁首／頁尾／CSS／JS 目前複製在每個檔案裡（6 份）。

> ⚠️ 改導覽列或頁尾時，**6 個檔案都要改**（index / features / pricing / start / faq / contact）。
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
| FAQ | `faq.html`（首頁只有 4 題摘要）|
| 電話／Email | 搜尋 `0909494143`、`service@chuangfeng.live` |
| 導覽列 | 每個檔案的 `<header>`（約在檔案前面）|

## 互動行為

- **方案按鈕**：`selectPlanForInquiry()` 會把方案寫進 `localStorage.cf_plan_note`，再跳到 `contact.html`，表單會自動帶入。
- **試算器**：勾選後即時計算，按「複製此組合並預約」會複製明細、存進 localStorage、跳到聯絡頁。
- **表單送出**：複製明細 + 顯示成功訊息 + 提供「用 Email 寄出」按鈕（`mailto:` 到 service@chuangfeng.live）。
  ※ 目前**沒有後端收單**；要真的收信需接 Formspree／Google Form／自家 API。

## 截圖（`img/`）

`step-menu / step-stock / step-printer / step-qr / step-orders / step-reports`（JPEG，1100px，75–110KB）。
系統介面改版後要重拍，否則客人看到的是舊畫面。

## 待補資料

- 公司統一編號與營業地址
- LINE 官方帳號（可加速轉換）
- 正式網域（現在掛在 GitHub Pages 子路徑）
- 後端收單服務（目前表單只複製＋開信件草稿）

## 大字模式（訪客可切換）

- 推廣頁：頁首右側「🔠 大字」按鈕（手機在第二列選單最左邊的「🔠 大字」）。
- 點餐系統：菜單標題列「🔠 大字：關」按鈕。
- 設定存在裝置（`localStorage`）：推廣頁 `cf_text_large`、點餐系統 `xinyue_text_large`。
- 放大倍率約 +13～17%：推廣頁 15→17px、點餐系統 15→17.5px；手機版頁首刻意不放大，避免品牌名稱被截斷。
- 要調整倍率，改各頁 CSS 的 `body.text-large [class*="text-[15px]"]` 規則即可。
## 方案比較頁（compare.html）

- 網址：`/promo/compare.html`，導覽列「方案比較」可進入。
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