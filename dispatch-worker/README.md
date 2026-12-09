# 昕悅 派車 Worker（Lalamove ＋ Uber Direct）v3.1

一支 Cloudflare Worker，負責「幫店家叫外送車」。
前端已經接好：訂單卡片上就有 **🧮 試算運費**、**📣 一鍵派車**、**📍 查詢貨態**。

> v3.1 重點：Uber Direct 改成官方現行的 `/v1/customers/{customer_id}/...` 端點、台幣金額不再硬除以 100、新增 `/webhook/uberdirect` 貨態回寫。

---

## 一、3 分鐘上線（只有登入那步需要你）

在 `dispatch-worker` 資料夾：

- Windows：**雙擊 `一鍵部署派車.bat`**
- 或 PowerShell：`powershell -ExecutionPolicy Bypass -File .\deploy.ps1`

腳本會自動做完這些事：

1. 檢查 Node.js / 安裝 wrangler
2. 開瀏覽器請你登入 Cloudflare（**唯一需要你動手的步驟**）
3. 建立 KV（店家金鑰儲存空間）並自動填進 `wrangler.toml`
4. 逐一詢問金鑰（可以全部按 Enter 跳過，之後再補）
5. `wrangler deploy`
6. 呼叫 `/health` 確認，印出 Worker 網址

拿到網址後貼到：**後台 → 店舖與 API 設定 → 🚚 即時物流派車 → 派車伺服器網址**
（或由 HQ 在「🚚 全域派車」貼一次，所有店家共用）

---

## 二、要貼哪些金鑰

| 名稱 | 必填 | 說明 |
|---|---|---|
| `ADMIN_TOKEN` | ✅ | 自訂長字串，HQ 後台要用同一組 |
| `LALAMOVE_KEY` / `LALAMOVE_SECRET` | 二選一 | Lalamove 開發者後台的 API Key / Secret（台灣機車快遞、免統編可申請）|
| `LALAMOVE_MARKET` | | 台灣填 `TW` |
| `LALAMOVE_WEBHOOK_SECRET` | 選填 | 貨態推播驗簽；設定後推播要帶 `x-signature` 或 `x-webhook-token` |
| `UBER_CUSTOMER_ID` / `UBER_CLIENT_ID` / `UBER_CLIENT_SECRET` | 二選一 | Uber Direct（需統編簽約）；三項都在 [direct.uber.com](https://direct.uber.com) → Developers |
| `UBER_WEBHOOK_SIGNING_KEY` | 選填 | Uber Direct webhook 的 Signing Key（建立 webhook 時顯示）|
| `UBER_CURRENCY_SCALE` | 選填 | `1` 或 `100`；台幣預設 1（詳見第四節）|
| `STORE_PHONE` | 選填 | 店家電話；Uber Direct 派車若沒帶取件電話會用這支 |
| `GOOGLE_MAPS_KEY` | 選填 | 有就用 Google 定位；沒有自動用免費 Nominatim |
| `FIREBASE_API_KEY` | 選填 | 設定後貨態推播會自動回寫訂單狀態 |

Lalamove 與 Uber Direct **至少設一組**，否則派車會回 `NO_KEY`。

---

## 三、端點

| 方法 | 路徑 | 用途 |
|---|---|---|
| GET | `/health` | 回報金鑰狀態（`providers.lalamove` / `providers.uberDirect`）|
| POST | `/quote` | 只詢價，不派車（店家確認運費用）|
| POST | `/dispatch` | 詢價＋派車（`provider: lalamove / uberdirect`）|
| GET | `/track?provider=&ref=` | 查貨態（回傳司機姓名電話、追蹤連結）|
| POST | `/webhook/lalamove` | 貨態推播 → 自動回寫訂單 `courierStatus` |
| POST | `/webhook/uberdirect` | Uber Direct 貨態推播（`x-uber-signature` 驗簽）→ 回寫訂單 |
| POST | `/admin/keys` | 設定某店專屬金鑰（需 `x-admin-token`）|
| GET | `/admin/keys?storeId=` | 查詢某店金鑰（遮罩顯示）|

### 派車範例

```json
POST /dispatch
{
  "storeId": "xinyue-brunch",
  "orderId": "Firestore訂單文件ID",
  "provider": "lalamove",
  "pickup":  { "name": "昕悅早午餐", "phone": "035262699", "address": "新竹市西門街266號" },
  "dropoff": { "name": "陳小姐", "phone": "0912345678", "address": "新竹市北大路168號5樓" },
  "note": "蛋全熟",
  "total": 250
}
```

回應：

```json
{ "ok": true, "provider": "lalamove", "orderRef": "1234567890",
  "price": "85", "currency": "TWD", "geocoder": "nominatim" }
```

### 只詢價

```json
POST /quote   （同上 body，但不會真的叫車）
→ { "ok": true, "action": "quote", "price": "85", "distance": "3.2" }
```

---

## 四、地址定位

1. 有 `GOOGLE_MAPS_KEY` → 用 Google Geocoding（最準）
2. 沒有 → 自動改用 OpenStreetMap Nominatim（免費、免金鑰）

所以**沒有任何地圖金鑰也能用**，只是地址要填完整一點（例如「新竹市北區北大路168號5樓」）。

### Uber Direct 串接重點

| 項目 | 值 |
|---|---|
| 取 token | `POST https://auth.uber.com/oauth/v2/token`，`scope=eats.deliveries`，有效期 **30 天** |
| 報價 | `POST /v1/customers/{customer_id}/delivery_quotes`（報價 **15 分鐘**內要用掉）|
| 派車 | `POST /v1/customers/{customer_id}/deliveries` |
| 查詢 | `GET /v1/customers/{customer_id}/deliveries/{id}` |
| Webhook | `event.delivery_status`（每階段一次）、`event.courier_update`（每 20 秒座標）|

**金額單位**：Uber 回傳的是「最小貨幣單位」整數。台幣沒有小數，理論上 `fee: 75` 就是 NT$75；
若你在 Sandbox 看到 `fee: 7500` 但實際是 NT$75，把 `UBER_CURRENCY_SCALE` 設成 `100` 即可，程式會同時修正 `manifest.total_value`。

**Webhook 設定**（Direct Dashboard → Developer → Webhooks）：

1. 新增端點：`https://你的worker.workers.dev/webhook/uberdirect`
2. 勾選 `event.delivery_status`（可再加 `event.courier_update`）
3. 建立後點 `...` → Edit，複製 **Signing Key**
4. 設成 `UBER_WEBHOOK_SIGNING_KEY`，重新部署

送達後 Worker 會把訂單的 `courierStatus` 改成 `dispatched / in_transit / delivered / cancelled`，
並把司機姓名電話寫進 `courierInfo`。

---

## 五、多店共用

| 情境 | 做法 |
|---|---|
| 一家店自己用 | 直接把金鑰設成 Worker 的環境變數（全域）|
| 多家店、各自金鑰 | 用 `/admin/keys` 寫入 KV；每店用自己的那組，前端只傳 `storeId` |

金鑰存在 KV，**前端與資料庫都拿不到**。

---

## 六、安全設計

- Lalamove 走 HMAC-SHA256 簽章（`hmac key:timestamp:signature`）
- 貨態推播可驗 HMAC 簽章或 token，錯誤一律 401
- `/admin/*` 需 `x-admin-token`
- `/health` 只回報「有／沒有」，不洩漏金鑰內容
- CORS 只允許 `ALLOWED_ORIGIN` 設定的網站

---

## 七、本機測試

```bash
cd dispatch-worker
node test/worker.test.mjs
```

> 部分受限制環境（例如 DSH 沙箱）`node --test` 會因無法 spawn 子行程出現 `EPERM`，直接執行測試檔即可。

測試用假的 `fetch` 攔截所有對外請求，驗證：

| 類別 | 驗證內容 |
|---|---|
| 健康檢查 | v3.1、Uber Direct 金鑰與 webhook 狀態 |
| Uber Direct 派車 | 走 `/v1/customers/{customer_id}/...`、帶經緯度、`manifest.reference` 帶訂單 ID |
| 金額 | 台幣 `fee: 75` → NT$75、`total_value` 250；`UBER_CURRENCY_SCALE=100` 時自動換算 |
| 詢價 | 只回報價、不建單 |
| 貨態 | `GET customers/.../deliveries/{id}`、回傳司機匿名電話與 PIN |
| 推播 | `x-uber-signature` 錯誤 401、正確時回寫 `delivered`、缺 signing key 回 503 |

---

## 八、疑難排解

| 症狀 | 原因與解法 |
|---|---|
| `NO_KEY` | Worker 還沒設金鑰 → 重跑部署腳本，或 `wrangler secret put LALAMOVE_KEY` |
| `地址定位失敗` | 地址太簡略 → 填完整地址，或設 `GOOGLE_MAPS_KEY` |
| `Lalamove 401` | Key/Secret 打錯，或 Market 不是 `TW` |
| `Uber Direct 授權失敗` | Client ID/Secret 錯，或帳號未開通 `eats.deliveries` scope |
| `Uber Direct 404` | `UBER_CUSTOMER_ID` 錯（要填 organization UUID，不是 client id）|
| Uber 報價貴／便宜 100 倍 | 回傳單位是「分」不是「元」→ 設 `UBER_CURRENCY_SCALE=100` |
| 派車回 `delivery location changed` | 報價與派車用了不同地址格式；本 Worker 已固定用同一字串＋同一個經緯度 |
| 派車按鈕沒出現 | 訂單的用餐方式不是「外送」，或已派過車（會改成「查詢貨態」）|
| 健康檢查連不上 | Worker 名稱不同 → 用 `wrangler deployments list` 查實際網址 |
