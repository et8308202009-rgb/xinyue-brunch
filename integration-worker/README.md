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

### UberEats / foodpanda（需平台審核通過）

> 兩家都不開放店家自助申請 API。憑證要由平台的合作夥伴窗口發給你，見下方〈平台金鑰去哪拿〉。

| 名稱 | 說明 |
|---|---|
| `UBEREATS_STORE_ID` | 門市 UUID，由 Uber Eats 夥伴經理開通後提供 |
| `UBEREATS_CLIENT_ID` / `UBEREATS_CLIENT_SECRET` | developer.uber.com → 你的 App → Credentials |
| `UBEREATS_SCOPES` | 選填，預設 `eats.store eats.order eats.menu` |
| `UBEREATS_WEBHOOK_SECRET` | 選填，只給測試用的靜態 token；正式驗簽用 `X-Uber-Signature`（以 client secret 計算） |
| `UBEREATS_AUTO_ACCEPT` | 選填，預設 `true`；Uber 要求 11.5 分鐘內接單，否則自動取消 |
| `FOODPANDA_VENDOR_ID` | 門市代號（Partner Portal → Shop Integrations → Vendor Identifier）|
| `FOODPANDA_CLIENT_ID` / `FOODPANDA_CLIENT_SECRET` | Partner Portal → Secret Management（或跟 Account Manager 拿）|
| `FOODPANDA_CHAIN_ID` | 取單明細用，Partner Portal 網址裡的那串 UUID |
| `FOODPANDA_WEBHOOK_SECRET` | Partner Portal → Webhook Settings 產生的 HMAC 簽章密鑰（只顯示一次）|

**運作流程**

```
UberEats  下單 → webhook(orders.notification，只帶 order id)
              → Worker 驗 X-Uber-Signature
              → GET /v2/eats/order/{id} 取明細
              → 寫入 Firestore（文件 ID = ue_<order_id>，重複推播自動去重）
              → POST /accept_pos_order（11.5 分鐘內，否則客單被取消）

foodpanda 下單 → webhook(RECEIVED，帶完整訂單)
              → Worker 驗 X-DH-Signature
              → 寫入 Firestore（文件 ID = fp_<order_id>）
              → 出餐後可用 Partner API PUT /v2/chains/{chain}/orders/{id} 回報 READY_FOR_PICKUP
```

Uber 的 access token 由 client_id / client_secret 自動換發（30 天），foodpanda 是 2 小時，
兩者都會快取；若綁了 KV（`INTEGRATION_KV`）會跨 isolate 共用，沒綁則用單一 isolate 記憶體快取。

#### 平台金鑰去哪拿

| 平台 | 申請窗口 | 會拿到 |
|---|---|---|
| UberEats | 你的 Uber Eats 商家業務 → 轉 Integration Team（或 [技術支援表單](http://t.uber.com/integration-support)）| NDA／API 合約 → App 的 client_id / client_secret → 門市 store_id → webhook 開通 |
| foodpanda | 你的 foodpanda Account Manager（或 keyaccountsQC@deliveryhero.com）| Partner Portal 權限 → Secret Management 的 client_id / client_secret → 門市 vendor id／chain id → Webhook Settings 的簽章密鑰 |

商家後台（merchants.ubereats.com、partner.foodpanda.com）**不會**出現 API 金鑰，這是正常的。
單店若只是不想手抄訂單，走「平台平板」或「已認證的 POS 廠商」會比自建 API 快得多。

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

- **所有金鑰只存在 Cloudflare Secrets**，前端與資料庫都拿不到（後台那兩個 Client Secret 欄位已停用、也不再寫入 Firestore）
- 綠界用 `CheckMacValue`（SHA-256）、藍新用 `TradeSha` 驗簽，**簽章錯誤一律拒絕**
- LINE Pay 在伺服器端才呼叫 Confirm API，金額以資料庫訂單為準
- 外送推播驗簽：Uber 用 `X-Uber-Signature`（client secret 做 HMAC-SHA256）、foodpanda 用 `X-DH-Signature`（64 碼小寫 hex），錯誤一律 401
- 平台訂單用「平台單號」當 Firestore 文件 ID，重複推播不會重複建單
- `/store/status` 需要 `x-admin-token` 或店家 `STORE_KEY`，否則 401
- `/health` 只回報「有／沒有」與認證方式，不回傳任何金鑰內容

---

## 六、目前支援範圍

| 項目 | 狀態 |
|---|---|
| 綠界 ECPay（信用卡／ATM／超商）| ✅ 完整（建單＋驗簽＋自動改狀態）|
| 藍新 NewebPay | ✅ 完整（AES 加解密＋TradeSha＋自動改狀態）|
| LINE Pay | ✅ 完整（Request＋Confirm＋自動改狀態）|
| 街口／全支付／iPASS／台灣 Pay／悠遊付／歐付寶 | ⚪ 尚未實作（各家簽約規格不同，需另外報價開發）|
| UberEats 收單 | ✅ 完整（驗簽＋取單明細＋自動接單＋token 自動更新＋平台取消回寫）|
| foodpanda 收單 | ✅ 完整（驗簽＋RECEIVED 建單＋取消回寫；出餐回報 READY_FOR_PICKUP 尚未接）|
| 一鍵暫停／恢復平台接單 | 🟡 Uber 已實作；foodpanda 請用 Partner Portal（訂單 API 無開關店端點）|

---

## 七、本機測試

```bash
cd integration-worker
node test/worker.test.mjs
```

> 在部分受限制的環境（例如 DSH 沙箱）`node --test` 會因為無法 spawn 子行程而出現 `EPERM`，
> 直接執行測試檔即可，效果相同。

測試會用假的 fetch 攔截所有對外請求，驗證：
Uber 驗簽／取單／自動接單／重複推播去重、foodpanda 官方 HMAC 測試向量、
金額與品項映射、簽章錯誤時是否拒絕、以及未設定時是否誠實回報。
