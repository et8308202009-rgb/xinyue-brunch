# 昕悅早午餐 × 創峰智慧餐飲 — 交接文件（含兩台電腦同步 SOP）

> 最後同步：2026-12-09　repo HEAD：`e7fb110`　點餐系統版本標記：`v3.10.0`
> **這台電腦已同步到 GitHub 最新版。工作前請先「一鍵同步」，工作後請「提交並推送」。**

---

## 0. 兩台電腦同步 SOP（最重要，先看這段）

### 為什麼需要
你有兩台電腦在做同一套系統。GitHub 是**唯一真相**，本機只是工作副本。
不同步就會出現「A 電腦改的、B 電腦不知道」→ 覆蓋掉別人的成果。

### 開工前（每次）
```
雙擊：C:\Users\User\Desktop\昕悅\工具\一鍵同步GitHub.bat
```
腳本會做：
1. 檢查有沒有未提交的修改（有就停下來警告，不會蓋掉）
2. 備份 `xinyue\index.html`、`index.html`、`pricing.html`… 到 `桌面\昕悅_backup_時間\`
3. `git fetch` + 拉取到最新（本機有未推送 commit 時用 rebase）
4. 顯示版本與最新 3 個 commit

### 收工前（每次）
```
雙擊：C:\Users\User\Desktop\昕悅\一鍵部署.bat
```
或在 PowerShell：
```powershell
cd C:\Users\User\Desktop\昕悅
git add -A
git commit -m "說明你改了什麼"
git push
```
> 沒推送 = 另一台電腦看不到 = 等於沒做。

### 衝突時
- 「有未提交的修改」→ 先 `git add -A; git commit -m "..."` 再同步（或 `git stash`）
- 兩邊改同一行 → rebase 會停下來，看 `git status` 修的檔案，改完 `git add` + `git rebase --continue`
- 真的亂了 → `git reset --hard origin/main`（會覆蓋本機，但備份資料夾還在桌面）

---

## 1. 專案結構（2026-12 已改版）

| 內容 | 位置 | 線上網址 |
|---|---|---|
| **推廣網站**（賣系統用） | 專案根目錄 `index.html`、`features.html`… | https://chuangfeng.live/ |
| **點餐系統**（店家後台＋前台） | `xinyue\index.html` ★主檔 688KB | https://chuangfeng.live/xinyue/ |
| LINE Pay 頁 | `linepay.html` | https://chuangfeng.live/linepay.html |
| 自訂網域 | `CNAME` → `chuangfeng.live` | — |
| GitHub Pages 備援 | 同內容 | https://et8308202009-rgb.github.io/xinyue-brunch/ |

```
C:\Users\User\Desktop\昕悅\
├─ xinyue\index.html          ← 點餐系統（9,771 行，前台＋後台全部在同一檔）★
├─ index.html                 ← 推廣網站首頁
├─ features / pricing / compare / start / faq / contact / terms / privacy / linepay .html
├─ img\  assets\              ← 截圖、LINE 圖示、Uber Direct 圖解
├─ android-app\               ← 藍牙出單中繼 App（Kotlin，產出 cf-print-relay.apk）
├─ integration-worker\        ← Cloudflare Worker：金流（綠界／藍新／LINE Pay）+ 外送平台 webhook
├─ dispatch-worker\           ← Cloudflare Worker：叫司機（Lalamove／Uber Direct）
├─ line-worker\               ← LINE 相關 Worker
├─ tools\                     ← 產生 PDF/DOCX 的 Python 腳本
├─ 工具\                      ← 同步／匯出工具（本機用，已進 repo）
├─ 交接_HANDOFF.md            ← 本文件
├─ 上線接通清單.md / 正式版複製清單.md
└─ 給我填_API金鑰與設定.txt     ← 金鑰表（gitignore，不進 repo）
```

---

## 2. 帳號與密碼（全在前端，看原始碼就找得到）

| 用途 | 值 |
|---|---|
| 店家後台登入 | `5262699` |
| 超級管理員救援碼 | `cf889977` |
| 總部 HQ 帳號 | `yueric377@gmail.com` / `XinyueHQ#2026` |
| HQ Firestore UID | `PaQjiVn6dZdxe43kOJL2NuTyHKM2` |
| 管理員授權碼（關鍵設定第二道鎖） | 由店家自行設定；未設定時不上鎖 |

---

## 3. 目前功能盤點（repo HEAD e7fb110）

### 店家點餐系統 `xinyue/index.html`
- **前台**：掃碼自動帶桌號、內用/外帶/外送、桌號內用必填、餐具/載具/統編、限量庫存、售完隱藏、我的訂單、Google 好評、大字模式、**會員登入/點數/儲值/優惠券**、**離線暫存自動補送**
- **後台（左側分類、右側內容）**：
  - 即時接單：三欄（內用／外帶／外送平台）、日期／狀態／類型／桌號四層篩選、桌況看板（1–60 桌）、先吃後結流程、**暫停接單**、**出單分台**
  - 菜單與售完
  - **會員行銷**：會員、點數、等級、生日券、優惠券
  - **庫存成本**：食材、配方、進貨盤點、用盡自動售完
  - **人事薪資**：員工、時薪、排班、請假、打卡、工時、薪資試算匯出
  - **電子發票**：開立／作廢／匯出
  - 財務報表：商品、時段、交易明細、庫存、交易匯總、統一發票、**打卡記錄**
  - **LOG 紀錄**：操作者、動作、時間、搜尋、CSV；上下班打卡
  - 設定：營運模式（內用／外帶／外送）、店舖基本、金流、叫司機、外送平台、**管理員授權碼**
- **多店資料隔離**：訂單帶 `storeId`，POS 只看本店
- **離線**：Firestore 離線持久化 + Service Worker 快取

### 推廣網站（根目錄）
首頁 Hero → 三筆錢 → 優勢 → 內用現場 → 疑慮 → 五步 → 方案 → FAQ → CTA；
比較頁 8 品牌 × 10 項目（「勝」印章 5 格 + 7 家限制）；價格頁加值模組（代辦費已統一 NT$3,600）。

---

## 4. 業務規則（別改壞）

1. DEMO 資料不可改名：`早午餐DEMO`、`Brunch  DEMO`（兩個空格）、`049876543`、`新竹市西門街`、`822 中國信託 000-1234567890`
2. 不主動開線上付款（等簽約由 HQ 開通）
3. 對外一律說「**叫司機**」，不要說「派車」
4. 桌號只屬於內用；外帶／外送不寫桌號
5. 比較頁只寫官網查得到的事實：`-`＝未公開、`X`＝不提供

---

## 5. 技術備忘（踩過的坑）

| 症狀 | 解法 |
|---|---|
| sticky 側欄不黏 | `overflow-x: clip`，不要 `hidden` |
| 日期「今日」變前一天 | 用 `localDateStr()`，別用 `toISOString()` |
| 售完全部變售完 | `(v !== '' && Number(v) === 0)` |
| 桌號篩選抓到外帶單 | 送單只寫內用桌號；篩選限 `diningType === '內用'` |
| 桌數設 0 變 12 | 用 `Number.isFinite()` |
| 寫中文 HTML | `[IO.File]::WriteAllText($p,$s,[Text.UTF8Encoding]::new($false))` |
| `.ps1` 含中文 | 存成 **UTF-8 with BOM** |
| 讀檔 | `[IO.File]::ReadAllText($p,[Text.Encoding]::UTF8)` |
| 本機 vs GitHub 大小不同 | `core.autocrlf=true` 造成 CRLF，內容其實相同 |

### 驗證配方
```powershell
# JS 語法
$raw=[IO.File]::ReadAllText('C:\Users\User\Desktop\昕悅\xinyue\index.html',[Text.Encoding]::UTF8)
$rx=[regex]'(?s)<script(?<a>[^>]*)>(?<c>.*?)</script>'; $i=0
foreach($m in $rx.Matches($raw)){ $i++; if($m.Groups['a'].Value -match 'src='){continue}
  $p="$env:TEMP\j$i.js"; [IO.File]::WriteAllText($p,$m.Groups['c'].Value,[Text.UTF8Encoding]::new($false))
  & node --check $p 2>&1|Out-Null; "block$i=$(if($LASTEXITCODE -eq 0){'OK'}else{'FAIL'})" }
# 標籤配對
"div=$(([regex]::Matches($raw,'<div\b')).Count)/$(([regex]::Matches($raw,'</div>')).Count)"
```
部署後**等 90–95 秒**再用 `?cb=<guid>` 驗證線上版本。

---

## 6. 給下一個 AI 的開場指令

```
繼續維護「昕悅早午餐／創峰智慧餐飲」專案，工作目錄 C:\Users\User\Desktop\昕悅。
請先讀 交接_HANDOFF.md、上線接通清單.md。

規則：
1. 點餐系統主檔是 xinyue\index.html（單檔 HTML+CSS+JS）；
   推廣網站在根目錄 index.html / features.html / pricing.html / compare.html …
2. 改動一律用錨點字串替換，替換前確認該字串只出現 1 次，失敗就整批中止。
3. 改完必跑 node --check（每段 script）、div 開合數相等、headless 截圖驗證。
4. 不要改 DEMO 假資料；不要主動開線上付款；對外說「叫司機」不說「派車」。
5. 這是兩台電腦共用的 repo：動手前先 git pull，完成後 git add -A && git commit && git push。
6. 部署後等 90~95 秒再驗證。
```

---

## 7. 待辦

| 項目 | 狀態 |
|---|---|
| Cloudflare Worker 部署（金流／叫司機／LINE） | ⏳ 等 Cloudflare 帳號 |
| LOG／打卡跨裝置同步 | ⚠️ 目前存在瀏覽器 localStorage |
| 推廣頁截圖更新 | ⏳ UI 改版後需重截 |
| 一頁式報價單（可傳 LINE） | 💡 待做 |
| 帳密移到後端驗證 | 💡 正式上線前建議 |
