# 昕悅早午餐｜正式站部署說明

這個資料夾是**真的昕悅早午餐**要用的正式站，跟根目錄的 demo 完全分開：

| | demo（根目錄 `xinyue/`）| 正式站（`xinyue-live/`）|
|---|---|---|
| 店名 | 創峰示範店 | 昕悅早午餐 |
| Firebase | 舊專案 `xinyue-brunch` | 新建專案（空的）|
| 設定 | 寫死在 index.html | `config.js` 外部設定 |
| 資料 | 測試資料 | 從零開始 |

---

## 我已經幫你準備好的

- `xinyue-live/`：網站克隆（昕悅品牌、`config.js` 外部設定、service worker 已快取 config）
- `xinyue-live/config.js`：等待填入新專案設定
- `wrangler.live.toml`（兩支 Worker）：正式站專用的 Worker 名稱與變數
- `設定正式站.bat`：建專案、建 Firestore、部署規則、把設定寫進 `config.js`
- `部署Worker.bat`：建 KV、部署兩支正式站 Worker、設定 `FIREBASE_API_KEY`
- `tools/reset_firestore.mjs`：清資料的防呆腳本（備用）

---

## 你要做的只有三件事

### 1. 雙擊 `設定正式站.bat`

它會依序：

1. 檢查 Firebase 登入（過期會開瀏覽器要你登入）
2. 問你專案 ID（例：`xinyue-live-2026`）→ 建立專案
3. 建立 Firestore（asia-east1）
4. 部署 `firestore.rules`
5. **開瀏覽器要你按「啟用匿名登入」**（這步只有你能按）
6. **開瀏覽器要你複製網頁設定** → 你把 `firebaseConfig` 整段複製，按 Enter，腳本自動寫進 `config.js`

> 如果專案 ID 被用過，換一個就好。

### 2. 雙擊 `部署Worker.bat`

1. 開瀏覽器要你登入 Cloudflare
2. 自動建 KV、把 id 寫進 `dispatch-worker/wrangler.live.toml`
3. 部署 `xinyue-live-integration` 與 `xinyue-live-dispatch`
4. 問你 `FIREBASE_API_KEY`（可留空，之後補）

### 3. 把網站放上線

把 `xinyue-live/` 放進你的 GitHub Pages 專案（建議路徑 `/xinyue-live/`），push 後開啟：

```
https://chuangfeng.live/xinyue-live/
```

`index.html` 的網域白名單已含 `chuangfeng.live`；換新網域要記得加。

---

## 最後在後台填兩個網址

後台 → 店舖與 API 設定 → 🚚 即時物流派車：

- 金流／外送整合伺服器網址 → `https://xinyue-live-integration.<你的帳號>.workers.dev`
- 叫司機伺服器網址 → `https://xinyue-live-dispatch.<你的帳號>.workers.dev`

按 🔌 測試，該亮的要亮。

---

## 檢查清單

- [ ] `xinyue-live/config.js` 的 `apiKey` 不是「請貼上」
- [ ] Firebase 專案已啟用匿名登入
- [ ] Firestore 已建立、規則已部署
- [ ] 兩支 Worker 已部署、`PROJECT_ID` 指向新專案
- [ ] 後台兩個 Worker 網址已填、測試通過
- [ ] 網站開啟後沒有「未授權的網域」
- [ ] 後台店名／電話／地址／銀行帳號改成昕悅的
- [ ] 菜單建立完成（正式站從空菜單開始）
- [ ] 跑一筆測試訂單：下單 → 付款 → 出單
- [ ] demo 站的資料沒有被動到

---

## 備用：清資料

新專案本來就是空的。若你堅持沿用舊專案（會連 demo 一起清）：

```bash
node tools/reset_firestore.mjs --config xinyue-live/config.js --all --yes
```

腳本遇到 demo 專案 `xinyue-brunch` 會拒絕執行，除非加 `--force-demo`。
