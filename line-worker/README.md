# LINE 取餐通知 Worker

店家後台按「📣 通知取餐」，客人就會在自己店家的 LINE 官方帳號收到取餐通知。
**每間店用自己的官方帳號**（好友、推播費都歸店家），創峰只提供串接與代辦。

## 運作方式

1. 客人在官網下單 → 訂單頁顯示：「加入 LINE 並回傳訂單編號」
2. 客人加店家 LINE、傳送 `123`（只打數字即可，`#123`、`訂單123`、全形數字也接受）
3. Worker 收到 webhook、驗簽、把 `orderNumber → lineUserId` 存進 KV，並回覆「已綁定」
4. 店家在後台按「📣 通知取餐」→ Worker 用店家的 Channel Token 推播訊息

## 部署步驟

```powershell
cd line-worker
npm install -g wrangler        # 或 npx wrangler
wrangler login

# 建立 KV，記下回傳的 id
wrangler kv namespace create LINE_KV

# 把 id 貼進 wrangler.toml 的 [[kv_namespaces]] id

# 設定管理員 token（自己產一組長亂碼）
wrangler secret put ADMIN_TOKEN

wrangler deploy
```

部署後會得到像 `https://line-pickup-notify.xxxx.workers.dev` 的網址。

## 設定一間店

1. 到 LINE Developers → 店家自己的官方帳號（Messaging API Channel）
   - 取得 **Channel access token (long-lived)**
   - 取得 **Channel secret**
2. 呼叫 `/admin/keys` 寫入設定：

```powershell
$body = @{
  storeId       = "xinyue-brunch"
  channelToken  = "店家的長期 token"
  channelSecret = "店家的 channel secret"
  storeKey      = "自己產一組給店家後台用的金鑰"
} | ConvertTo-Json

Invoke-RestMethod -Method Post `
  -Uri "https://line-pickup-notify.xxxx.workers.dev/admin/keys" `
  -Headers @{ "x-admin-token" = "你的 ADMIN_TOKEN" } `
  -ContentType "application/json" -Body $body
```

3. LINE Developers → Messaging API → Webhook URL 設為：

```
https://line-pickup-notify.xxxx.workers.dev/line/webhook?store=xinyue-brunch
```

並開啟 **Use webhook**。

4. 到點餐系統後台 → 店舖與 API 設定 → **📣 LINE 取餐通知**：
   - 勾選啟用
   - 通知伺服器網址：`https://line-pickup-notify.xxxx.workers.dev`
   - 店家通知金鑰：上面設定的 `storeKey`
   - 儲存

## 測試

1. 客人加店家 LINE，傳 `訂單編號`（純數字即可）
2. 應收到「✅ 已綁定訂單 #123」
3. 後台該筆訂單按「📣 通知取餐」→ 客人收到取餐通知
4. 沒綁定就按 → 會提示「客人尚未綁定 LINE」

## 注意

- **如果店家原本的 Webhook 指到其他服務（例如 Make.com）**：一個 Messaging API Channel 同時只能有一個 Webhook，換成這個 Worker 會讓原本的服務收不到。
  解法：部署時設定環境變數 `FORWARD_WEBHOOK_URL` 指向原本的 Webhook（例如 `wrangler secret put FORWARD_WEBHOOK_URL`），Worker 會驗簽後把原始事件轉發過去，新舊並存。
- `storeKey` 目前存在店家設定（Firestore）並同步到前台，**只適合 MVP**；正式對外建議改成只存在 Worker KV、由後台登入後才取得。
- 綁定資料存在 KV，保留 7 天（`expirationTtl`）。
- LINE 免費方案每月約 200 則推播，超過由店家自己的 LINE 方案負擔。
- `ADMIN_TOKEN` 請用 `wrangler secret put`，不要寫進 `wrangler.toml`。
