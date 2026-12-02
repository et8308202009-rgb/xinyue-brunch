# 昕悅 整合 Worker（金流＋外送平台）

這一支 Worker 讓「金流」和「外送平台」接上去就能用。前端已經全部寫好，**沒有接也不會壞**：
沒接時訂單照常成立，只是標記「待確認入帳」，由店家自行核對。

---

## 一、5 分鐘上線

```bash
npm i -g wrangler
wrangler login
cd integration-worker
wrangler deploy
```

部署完會得到一個網址，例如：

```
https://xinyue-integration.你的帳號.workers.dev
```

**貼到後台**：店舖與 API 設定 → 🚚 即時物流派車 → 「金流／外送整合伺服器網址」→ 按 **🔌 測試**。
看到各項打勾就代表接通了。

---

## 二、要貼哪些金鑰（只貼你有的）

到 Cloudflare → Workers → `xinyue-integration` → **Settings → Variables and Secrets**，
每一項都選 **Secret**，貼上值後按 **Deploy**。

### 共用（強烈建議先設）

| 名稱 | 說明 |
|---|---|
| `FIREBASE_API_KEY` | Firebase 專案設定裡的「網頁 API Key」。**沒有這個，付款完成無法自動改訂單狀態** |

### 綠界 ECPay（小吃店首選：信用卡、ATM、超商代碼）

| 名稱 | 去哪拿 |
|---|---|
| `ECPAY_MERCHANT_ID` | 綠界廠商後台 → 系統開發管理 → 商店代號 |
| `ECPAY_HASH_KEY` | 同上 → 介接資訊 |
| `ECPAY_HASH_IV` | 同上 |

> 測試階段把 `ECPAY_ENV` 設成 `stage`，會走綠界測試環境（商店代號 `2000132`）。

### 藍新 NewebPay

| 名稱 | 說明 |
|---|---|
| `NEWEBPAY_MERCHANT_ID` / `NEWEBPAY_HASH_KEY` / `NEWEBPAY_HASH_IV` | 藍新商店後台取得（HashKey 32 碼、HashIV 16 碼）|

### LINE Pay

| 名稱 | 說明 |
|---|---|
| `LINEPAY_CHANNEL_ID` / `LINEPAY_CHANNEL_SECRET` | LINE Pay Merchant Center → Channel |
| `LINEPAY_ENV` | 測試填 `sandbox`，正式填 `production` |

### UberEats / foodpanda

| 名稱 | 說明 |
|---|---|
| `UBEREATS_STORE_ID` / `UBEREATS_ACCESS_TOKEN` | 平台審核通過後由平台提供 |
| `UBEREATS_WEBHOOK_SECRET` | **自己發明一組密碼**，然後在 UberEats 後台把 webhook 指到：`https://你的worker網址/webhook/ubereats`，並在 header 帶 `x-webhook-token: 同一組密碼` |
| `FOODPANDA_VENDOR_ID` / `FOODPANDA_ACCESS_TOKEN` / `FOODPANDA_WEBHOOK_SECRET` | 同上，webhook 指到 `/webhook/foodpanda` |

---

## 三、端點一覽

| 方法 | 路徑 | 用途 |
|---|---|---|
| GET | `/health` | 回報哪些金鑰已設定（不會回傳金鑰內容）|
| POST | `/payment/create` | 建立付款，回傳導轉網址或表單欄位 |
| POST | `/payment/callback/ecpay` | 綠界付款完成回拋（ReturnURL）|
| POST | `/payment/callback/newebpay` | 藍新付款完成回拋（NotifyURL）|
| GET | `/payment/linepay/confirm` | LINE Pay 付款完成導回（confirmUrl）|
| POST | `/webhook/ubereats` | UberEats 訂單推播 |
| POST | `/webhook/foodpanda` | foodpanda 訂單推播 |
| POST | `/store/status` | 暫停／恢復平台接單 |
| GET | `/payment/result` | 付款結果頁 |

### `/payment/create` 範例

```json
POST /payment/create
{ "storeId": "xinyue-brunch", "orderId": "Firestore文件ID", "gateway": "ecpay",
  "amount": 250, "items": [{"name":"豬肉堡+蛋","qty":2,"price":50}] }
```

回應 `{ "ok": true, "mode": "form", "action": "https://payment.ecpay.com.tw/...", "fields": {...} }`
前端會自動把 `fields` 組成表單送出，客人就進到綠界付款頁。

### `/store/status` 範例

```bash
curl -X POST https://你的worker網址/store/status \
  -H "Content-Type: application/json" \
  -H "x-admin-token: 你的ADMIN_TOKEN" \
  -d '{"open": false}'
```

回應會逐平台回報結果；金鑰沒設的平台會老實回 `*_NOT_CONFIGURED`，不會假裝成功。

---

## 四、付款流程（接好之後）

```
客人選 LINE Pay / 綠界
      ↓
前端建立訂單（付款狀態：未付款）
      ↓
呼叫 /payment/create → 開啟付款頁
      ↓
客人在金流頁完成付款
      ↓
金流回拋 → Worker 驗簽 → 寫回 Firestore
      ↓
客人與店家的畫面「即時」變成 💰 已付款（onSnapshot 自動更新）
```

沒接 Worker 時，同一段流程會停在第二步的下一步：訂單成立、標記「待確認入帳」，店家自己按「✓ 確認收款」。

---

## 五、安全設計

- **所有金鑰只存在 Cloudflare Secrets**，前端與資料庫都拿不到
- 綠界用 `CheckMacValue`（SHA-256）、藍新用 `TradeSha` 驗簽，**簽章錯誤一律拒絕**
- LINE Pay 在伺服器端才呼叫 Confirm API，金額以資料庫訂單為準
- 外送推播需帶 `x-webhook-token` 或 HMAC 簽章，否則 401
- `/store/status` 需要 `x-admin-token` 或店家 `STORE_KEY`，否則 401
- `/health` 只回報「有／沒有」，不回傳任何金鑰內容

---

## 六、目前支援範圍

| 項目 | 狀態 |
|---|---|
| 綠界 ECPay（信用卡／ATM／超商）| ✅ 完整（建單＋驗簽＋自動改狀態）|
| 藍新 NewebPay | ✅ 完整（AES 加解密＋TradeSha＋自動改狀態）|
| LINE Pay | ✅ 完整（Request＋Confirm＋自動改狀態）|
| 街口／全支付／iPASS／台灣 Pay／悠遊付／歐付寶 | ⚪ 尚未實作（各家簽約規格不同，需另外報價開發）|
| UberEats／foodpanda 收單 | ✅ 骨架完成（需平台審核通過的權限後填金鑰）|
| 一鍵暫停／恢復平台接單 | ✅ 已實作（平台 API 權限到位即可用）|

---

## 七、本機測試

```bash
node --test   # 或直接跑專案內的 worker 測試腳本
```

測試會用假的 fetch 攔截對外請求，驗證：
ECPay 簽章、藍新加解密、LINE Pay 建單、webhook 驗證、平台開關、未設定時是否誠實回報。
