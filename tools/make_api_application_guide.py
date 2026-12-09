# -*- coding: utf-8 -*-
"""產生「三方 API 申請總覽（詳細版）」文件。"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from docx import Document

from make_platform_docs import (  # noqa: E402  共用版型
    page_setup, cover, h1, h2, body, bullet, note_box, make_table,
)


def provider(doc, no, title, purpose, qualify, steps, creds, cost, pitfalls):
    h1(doc, f"{no}　{title}")
    body(doc, purpose)

    h2(doc, "資格與要準備的東西")
    make_table(doc, ["項目", "說明"], qualify, [5.4, 11.2], font_size=9)

    h2(doc, "申請步驟")
    for i, s in enumerate(steps, start=1):
        bullet(doc, s, f"{i}. ")

    h2(doc, "你會拿到的憑證")
    make_table(doc, ["憑證", "長相", "用途"], creds, [4.6, 7.0, 5.0], font_size=9)

    body(doc, cost, bold_prefix="費用與時間：")
    if pitfalls:
        h2(doc, "常見卡點")
        for p in pitfalls:
            bullet(doc, p)


def build(path):
    doc = Document()
    page_setup(doc)
    cover(
        doc,
        "三方 API 申請總覽",
        "第三方 API 申請總覽",
        "流程、資格、憑證與卡點 ・ 版本 1.0 ・ 2026-12-09 ・ 涵蓋 13 項服務",
    )

    note_box(doc, [
        "這份文件把系統會用到的第三方 API 一次列完，每一項都寫「誰能申請、要準備什麼、步驟、會拿到什麼、卡在哪」。",
        "你可以只看第 1 節的總表判斷要先做哪個，再翻到對應章節照做。",
    ])

    h1(doc, "1. 總表：13 項 API 一眼看完")
    make_table(
        doc,
        ["#", "服務", "用途", "資格", "時間", "難度"],
        [
            ["1", "綠界 ECPay", "信用卡／ATM／超商收款", "台灣公司、統編", "3–10 工作天", "中"],
            ["2", "藍新 NewebPay", "信用卡／ATM／超商收款", "台灣公司、統編", "3–10 工作天", "中"],
            ["3", "LINE Pay", "LINE Pay 線上付款", "公司、官網、隱私政策", "2–4 週", "中高"],
            ["4", "Uber Eats API", "平台訂單自動進系統", "店家是 Eats 商家＋夥伴審核", "4–8 週", "高"],
            ["5", "foodpanda API", "平台訂單自動進系統", "Partner Portal＋Plugin", "1–3 週", "中"],
            ["6", "Lalamove", "機車快遞派車", "商業帳號", "1–3 天", "低"],
            ["7", "Uber Direct", "叫 Uber 司機送自己的單", "公司、信用卡", "1–3 天", "低中"],
            ["8", "pandago", "foodpanda 即時物流", "企業＋業務窗口", "2–4 週", "高"],
            ["9", "電子發票", "開立電子發票", "統編＋國稅局字軌", "2–4 週", "中高"],
            ["10", "Firebase", "資料庫／登入", "Google 帳號", "5 分鐘", "低"],
            ["11", "Google Maps", "地址定位", "Google 帳號＋信用卡", "10 分鐘", "低"],
            ["12", "Cloudflare", "Worker／Secrets", "Email", "10 分鐘", "低"],
            ["13", "LINE Messaging", "LINE 通知（選配）", "LINE 官方帳號", "1–2 天", "低"],
        ],
        [1.0, 4.0, 5.2, 4.2, 2.6, 1.6],
        font_size=8.5,
    )
    body(doc, "難度是「文件準備＋審核變數」的綜合判斷，不是技術難度。技術串接我們都已寫好。")

    h1(doc, "2. 申請前一次準備好（省你三趟來回）")
    make_table(
        doc,
        ["類別", "要準備的東西", "用在哪"],
        [
            ["公司基本", "名稱、統一編號、登記地址、負責人姓名", "全部"],
            ["負責人", "身分證正反面影本／照片", "金流、發票"],
            ["銀行", "公司名下台幣帳戶存摺封面", "金流撥款"],
            ["登記", "公司設立登記表或商業登記證明", "金流、發票"],
            ["門市", "門市地址、電話、營業時間、環境照片 4 張", "金流、外送平台"],
            ["網站", "官網或商店頁、隱私政策、退款政策、聯絡方式", "LINE Pay、金流"],
            ["技術", "可收信 Email、網域、GitHub（選配）", "全部"],
        ],
        [3.2, 8.4, 5.0],
        font_size=9,
    )
    note_box(doc, [
        "照片要求：門市外觀、招牌、內部、櫃檯各一張，要清楚可辨識；不能用網路圖。",
        "隱私政策與退款政策不用長，但一定要有頁面，LINE Pay 與金流審核都會看。",
    ])

    h1(doc, "3. 建議申請順序（三階段）")
    make_table(
        doc,
        ["階段", "先做這些", "為什麼"],
        [
            ["階段 1（今天）", "Firebase、Cloudflare、Google Maps", "自助開通，10 分鐘內完成，先把系統跑起來"],
            ["階段 2（1–3 週）", "Lalamove、Uber Direct、ECPay 或 NewebPay、foodpanda", "有金流與派車就能營運；foodpanda 看業務願不願意開"],
            ["階段 3（1–2 個月）", "LINE Pay、Uber Eats、pandago、電子發票", "審核久、文件多，先送件再回來做別的"],
        ],
        [4.2, 7.0, 5.4],
        font_size=9,
    )
    body(doc, "原則：**能自助的先做、審核久的先送件**。不要等全部到齊才開始，會多等一個月。")

    # ---------------------------------------------------------------- 金流
    h1(doc, "4. 金流")

    provider(
        doc, "4.1", "綠界 ECPay",
        "用途：信用卡、ATM 虛擬帳號、超商代碼／條碼收款，小吃店最常用。",
        [
            ["身分", "商務會員只接受台灣註冊的公司行號、財社團法人（統編驗證）"],
            ["負責人證件", "身分證正反面"],
            ["銀行", "公司名下台幣帳戶存摺封面"],
            ["登記證明", "公司設立登記表或商業登記證明"],
            ["門市照片", "環境照片 4 張（外觀、招牌、內部、櫃檯）"],
            ["網站", "商品或服務頁、聯絡資訊（沒有官網可用菜單頁）"],
        ],
        [
            "到 ecpay.com.tw 註冊會員，選「商務會員」。",
            "填公司資料與統一編號。",
            "上傳負責人證件、存摺封面、登記證明、環境照片。",
            "送出審核；文件驗證約 2–5 工作天，總流程約 3–10 工作天。",
            "通過後登入「廠商管理後台」。",
            "系統開發管理 → 介接資訊，複製商店代號、HashKey、HashIV。",
            "測試階段把 `ECPAY_ENV=stage`，用測試商店代號 `2000132` 與官方測試金鑰。",
        ],
        [
            ["MerchantID", "8 碼數字", "商店代號"],
            ["HashKey", "16 碼英數", "簽章用"],
            ["HashIV", "16 碼英數", "簽章用"],
        ],
        "依合約費率（信用卡約 2.x%，ATM／超商多為固定費），通常無月費；撥款週期依合約。",
        [
            "照片模糊或抓網路圖 → 退件重送。",
            "公司名稱與統編不符 → 以登記資料為準。",
            "銀行帳戶不是公司戶 → 無法撥款。",
            "網站沒有商品頁／聯絡方式 → 審核會要求補。",
        ],
    )

    provider(
        doc, "4.2", "藍新 NewebPay",
        "用途：信用卡、ATM、超商、Apple Pay／Google Pay（依合約開通）。",
        [
            ["身分", "公司或行號，需統編"],
            ["文件", "負責人證件、公司存摺封面、設立登記"],
            ["網站", "商店頁或官網（審核會看）"],
        ],
        [
            "到 newebpay.com 註冊會員。",
            "申請建立商店，填公司與商店資料。",
            "上傳審核文件，送出。",
            "審核通過後登入「商店後台」。",
            "商店資料設定 → 啟用要用的金流功能。",
            "取得商店代號、HashKey（32 碼）、HashIV（16 碼）。",
            "測試與正式是兩組金鑰，不要混用。",
        ],
        [
            ["MerchantID", "15 碼左右", "商店代號"],
            ["HashKey", "32 碼", "AES 加密與 TradeSha"],
            ["HashIV", "16 碼", "AES 加密"],
        ],
        "依合約費率；無月費。",
        [
            "HashKey 長度貼錯（32 碼）→ 加密失敗。",
            "測試金鑰用在正式環境 → 驗簽錯誤。",
            "回拋網域沒填 → 付款完成但訂單沒更新。",
        ],
    )

    provider(
        doc, "4.3", "LINE Pay",
        "用途：消費者在 LINE 裡直接付款，轉換率高，但審核最看網站完整度。",
        [
            ["身分", "公司或商業登記"],
            ["網站", "官網或 App，要有商品／服務頁、隱私政策、退款政策"],
            ["聯絡", "客服 Email、電話"],
        ],
        [
            "到 LINE Pay Merchant Center（pay.line.me）申請商家。",
            "填公司資料、商店資訊、網站網址。",
            "送出審核，約 2–4 週（POS 掃碼另計 3–4 週）。",
            "補件（常見：隱私政策、退款說明、商品頁）。",
            "通過後取得 Channel ID 與 Channel Secret。",
            "先用 sandbox 測試 Request／Confirm，再切正式。",
        ],
        [
            ["Channel ID", "數字", "付款請求"],
            ["Channel Secret", "英數字", "簽章與 Confirm"],
        ],
        "手續費依合約（約 2.x%）；無月費。",
        [
            "網站只有一頁、沒有隱私政策 → 直接退件。",
            "商品說明不清楚、沒有價格 → 補件。",
            "公司資料與網站登記不符 → 補件。",
        ],
    )

    # ---------------------------------------------------------------- 外送平台
    doc.add_page_break()
    h1(doc, "5. 外送平台（接單）")

    provider(
        doc, "5.1", "Uber Eats Marketplace API",
        "用途：Uber Eats 的訂單自動進到你的系統（不用手抄）。",
        [
            ["店家", "已經是 Uber Eats 商家（有商家帳號與門市）"],
            ["整合商", "需簽 NDA／API 合約、通過夥伴審核"],
            ["技術", "HTTPS webhook、可驗簽"],
        ],
        [
            "由店家或整合商找 Uber Eats 商家業務，提出「POS／系統整合」需求。",
            "簽 NDA 與 API 授權合約（主體要有統編）。",
            "到 developer.uber.com 建立 App（先 Sandbox）。",
            "取得 Client ID／Client Secret。",
            "由 Uber 開通門市並提供 store_id；店家在後台授權你的 App（store provisioning）。",
            "設定 webhook（orders.notification），用 Client Secret 驗 `X-Uber-Signature`。",
            "Sandbox 測試 → 上線 QA（訂單注入成功率 99%）。",
        ],
        [
            ["Store ID", "UUID", "門市代號"],
            ["Client ID", "英數", "OAuth 登入"],
            ["Client Secret", "英數", "OAuth＋webhook 驗簽"],
        ],
        "無 API 使用費；平台仍抽成。審核 4–8 週。",
        [
            "以為有商家帳號就有 API → 其實是另一個夥伴計畫。",
            "把 store_id 當 client id 貼 → 404。",
            "webhook 驗簽用錯金鑰（要用 client secret，不是自訂 token）。",
            "單店常被引導找已認證 POS 廠商。",
        ],
    )

    provider(
        doc, "5.2", "foodpanda Partner API",
        "用途：foodpanda 訂單自動進系統，同時回報出餐狀態。",
        [
            ["店家", "有 Partner Portal 帳號"],
            ["權限", "Account Manager 開通 Shops Integrations Plugin"],
            ["技術", "HTTPS webhook，支援 HMAC 驗簽"],
        ],
        [
            "找 foodpanda Account Manager，說要開通 Integrations Plugin。",
            "Partner Portal → Secret Management 產生 client_id／client_secret。",
            "Webhook Settings 填你的網址，Authentication 選 HMAC，產生簽章密鑰（只顯示一次）。",
            "取得 vendor id 與 chain id（Portal 網址上的 UUID）。",
            "用 `/v2/oauth/token` 換 token（2 小時），呼叫 Partner API。",
            "對方推播 RECEIVED 訂單到你的 webhook，驗 `X-DH-Signature`。",
        ],
        [
            ["client_id", "英數", "換 token"],
            ["client_secret", "英數", "換 token"],
            ["vendor id", "UUID", "門市"],
            ["chain id", "UUID", "取單／更新"],
            ["webhook secret", "64 碼 hex", "驗簽"],
        ],
        "無 API 使用費；審核 1–3 週（看業務）。",
        [
            "Plugin 沒開 → 後台看不到 Secret Management。",
            "Webhook 一定要設 secret，否則不能存。",
            "token 只有 2 小時，要自動更新。",
        ],
    )

    # ---------------------------------------------------------------- 派車
    h1(doc, "6. 派車（外送物流）")

    provider(
        doc, "6.1", "Lalamove",
        "用途：機車快遞，台灣可申請、免統編也能開始。",
        [
            ["帳號", "Lalamove 商業帳號（台灣）"],
            ["開發者", "developers.lalamove.com 註冊"],
            ["付款", "儲值或綁定付款方式"],
        ],
        [
            "到 developers.lalamove.com 註冊開發者帳號。",
            "建立 App，取得 API Key 與 Secret。",
            "Market 設 `TW`。",
            "在 Lalamove 帳號內完成付款設定（儲值或信用卡）。",
            "用 Sandbox／正式環境打 `/v3/quotations` 測報價。",
            "確認無誤後串 `/v3/orders` 派車與 webhook 貨態。",
        ],
        [
            ["API Key", "英數", "簽章"],
            ["API Secret", "英數", "HMAC 簽章"],
            ["Market", "TW", "指定台灣"],
        ],
        "按趟計價；無申請費。開通約 1–3 天。",
        [
            "簽章格式錯（timestamp\\r\\nmethod\\r\\npath\\r\\n\\r\\nbody）。",
            "Market 沒填 TW → 404。",
            "地址太簡略 → 定位失敗，要填完整地址。",
        ],
    )

    provider(
        doc, "6.2", "Uber Direct",
        "用途：叫 Uber 司機送「你自己的單」（官網／電話訂單），與 Uber Eats 平台單不同。",
        [
            ["身分", "公司或行號（統編）"],
            ["付款", "信用卡（沒綁不能拿正式憑證）"],
            ["地区", "台灣部分地區可自助，其餘走業務開通"],
        ],
        [
            "到 direct.uber.com 用 Uber 帳號登入（managed 帳號先找業務）。",
            "建立組織資料（公司名稱、統編、地址）。",
            "新增門市 Store，填地址、電話、external_store_id。",
            "Billing 綁信用卡。",
            "Developer 分頁取得 Customer ID、Client ID、Client Secret。",
            "建 Webhook（event.delivery_status），複製 Signing Key。",
            "Sandbox 測試 → Pilot 實店 → 切 Production。",
        ],
        [
            ["Customer ID", "UUID", "API 路徑"],
            ["Client ID", "英數", "OAuth"],
            ["Client Secret", "英數", "OAuth"],
            ["Signing Key", "whsec_…", "webhook 驗簽"],
        ],
        "按趟計價；申請免費。開通 1–3 天（審核另計）。",
        [
            "沒綁卡就切不到 production。",
            "Customer ID 貼成 Client ID → 404。",
            "台幣金額單位（元或分）要先在 Sandbox 確認。",
        ],
    )

    provider(
        doc, "6.3", "pandago（foodpanda 物流）",
        "用途：foodpanda 的即時物流 API，適合小件、標準箱體配送。",
        [
            ["身分", "企業，需洽 account manager"],
            ["技術", "自建 RSA 金鑰對，會簽 JWT"],
        ],
        [
            "聯繫 pandago account manager，說明需求與區域。",
            "取得 Client ID、Key ID、Scope。",
            "自行產生 RSA 金鑰對，用私鑰簽 JWT assertion。",
            "打 `/oauth2/token` 換 access token。",
            "用 `/orders/fee`、`/orders/time` 估價與時間。",
            "`/orders` 建單、`/orders/{id}/coordinates` 追蹤。",
        ],
        [
            ["Client ID", "英數", "JWT 主體"],
            ["Key ID", "英數", "JWT header"],
            ["Scope", "字串", "權限"],
            ["RSA 私鑰", "PEM", "簽 JWT（自己保管）"],
        ],
        "按趟計價；開通約 2–4 週。",
        [
            "Sandbox 只有新加坡（sg），不能用來驗台灣範圍。",
            "JWT assertion 簽錯 → 401。",
            "包裹超過 34×34×36 cm 或 20 kg 不能送。",
        ],
    )

    # ---------------------------------------------------------------- 發票
    doc.add_page_break()
    h1(doc, "7. 電子發票（綠界／藍新加值中心）")
    body(doc, "用途：真的開立電子發票給客人（不是只記錄載具）。")
    h2(doc, "資格與要準備的東西")
    make_table(
        doc,
        ["項目", "說明"],
        [
            ["統編", "公司或行號"],
            ["字軌", "先向國稅局申請電子發票字軌號碼（線上申請、核准配號）"],
            ["加值中心", "與綠界或藍新簽約，取得 API 憑證"],
            ["店號", "多門市要分別設定"],
        ],
        [4.6, 12.0],
        font_size=9,
    )
    h2(doc, "申請步驟")
    for i, s in enumerate([
        "到財政部電子發票整合服務平台申請字軌（營業人自行取號）。",
        "等國稅局核准配號（會給字軌與起始號）。",
        "與加值中心（綠界／藍新）簽約，開通發票服務。",
        "取得加值中心的商店代號、HashKey、HashIV。",
        "在系統設定字軌前綴、店號、稅率。",
        "先用測試環境開一張，確認大平台可查到。",
    ], start=1):
        bullet(doc, s, f"{i}. ")
    h2(doc, "你會拿到的憑證")
    make_table(
        doc,
        ["憑證", "用途"],
        [
            ["加值中心商店代號", "開立發票"],
            ["HashKey／HashIV", "簽章與加密"],
            ["字軌與起始號", "發票號碼"],
        ],
        [6.4, 10.2],
        font_size=9,
    )
    body(doc, "費用依張數計；時程約 2–4 週（字軌核准＋簽約）。", bold_prefix="費用與時間：")
    h2(doc, "常見卡點")
    for p in [
        "沒有字軌就直接串 → 開不出發票。",
        "測試與正式字軌不同，別混用。",
        "統編／載具欄位沒帶 → 客人無法對獎。",
    ]:
        bullet(doc, p)

    # ---------------------------------------------------------------- 自助
    doc.add_page_break()
    h1(doc, "8. 自助開通（不用審核，但要自己申請）")

    h2(doc, "8.1 Firebase（資料庫／登入）")
    for i, s in enumerate([
        "到 console.firebase.google.com 建立專案。",
        "啟用 Firestore（正式模式）。",
        "新增網頁應用，取得 apiKey 等設定。",
        "把 apiKey 填進系統設定（可公開，但建議限制網域）。",
        "設定 Firestore 安全規則（本專案已附）。",
    ], start=1):
        bullet(doc, s, f"{i}. ")
    body(doc, "免費額度足够小店使用；超過按用量計價。", bold_prefix="費用：")

    h2(doc, "8.2 Google Maps（地址定位）")
    for i, s in enumerate([
        "到 console.cloud.google.com 建立專案。",
        "啟用 Geocoding API 與 Maps JavaScript API。",
        "綁定信用卡（有免費額度）。",
        "建立 API Key，限制只能用你的網域與 IP。",
        "填進 `GOOGLE_MAPS_KEY`。",
    ], start=1):
        bullet(doc, s, f"{i}. ")
    body(doc, "每月有免費額度，超過按次計價；沒填也能用免費 Nominatim 備援。", bold_prefix="費用：")

    h2(doc, "8.3 Cloudflare（Worker／Secrets）")
    for i, s in enumerate([
        "註冊 Cloudflare 帳號。",
        "安裝 wrangler 並 `wrangler login`。",
        "部署 integration-worker 與 dispatch-worker。",
        "用 `wrangler secret put` 設定金鑰（不要寫進程式）。",
    ], start=1):
        bullet(doc, s, f"{i}. ")
    body(doc, "Workers 免費額度：每日 10 萬次請求，小店足夠。", bold_prefix="費用：")

    h2(doc, "8.4 LINE Messaging API（選配）")
    for i, s in enumerate([
        "到 developers.line.biz 建立 Provider 與 Messaging API Channel。",
        "綁定 LINE 官方帳號。",
        "取得 Channel Access Token。",
        "設定 webhook 網址（若要做雙向）。",
    ], start=1):
        bullet(doc, s, f"{i}. ")
    body(doc, "免費訊息有上限，大量通知需付費。", bold_prefix="費用：")

    # ---------------------------------------------------------------- 卡點
    doc.add_page_break()
    h1(doc, "9. 常見退件原因（Top 10）")
    make_table(
        doc,
        ["#", "原因", "怎麼避免"],
        [
            ["1", "照片模糊、抓網路圖", "現場拍，四張不同角度"],
            ["2", "公司名稱與統編不符", "照登記表一字不差"],
            ["3", "銀行帳戶不是公司戶", "先開公司戶再送件"],
            ["4", "網站只有一頁、沒有隱私政策", "補隱私政策與退款頁"],
            ["5", "沒有商品／服務頁", "放菜單與價格"],
            ["6", "負責人證件過期或反光", "重拍清楚"],
            ["7", "Email 收不到驗證信", "用公司網域信箱"],
            ["8", "同一 Email 重複註冊", "先查是否已有組織"],
            ["9", "地址與服務範圍不符", "先確認外送平台涵蓋區域"],
            ["10", "文件缺件", "照檢核表逐項打勾"],
        ],
        [1.0, 8.2, 7.4],
        font_size=9,
    )

    h1(doc, "10. 憑證對照表：每個金鑰填到系統哪裡")
    make_table(
        doc,
        ["系統欄位", "來源", "備註"],
        [
            ["ECPAY_MERCHANT_ID／HASH_KEY／HASH_IV", "綠界廠商後台", "測試填 stage"],
            ["NEWEBPAY_MERCHANT_ID／HASH_KEY／HASH_IV", "藍新商店後台", "HashKey 32 碼"],
            ["LINEPAY_CHANNEL_ID／SECRET", "LINE Pay Merchant Center", "sandbox 先測"],
            ["UBEREATS_STORE_ID／CLIENT_ID／SECRET", "Uber 夥伴窗口＋Developer", "驗簽用 secret"],
            ["FOODPANDA_VENDOR_ID／CHAIN_ID／CLIENT_ID／SECRET", "Partner Portal", "token 2 小時"],
            ["LALAMOVE_KEY／SECRET", "Lalamove 開發者後台", "Market=TW"],
            ["UBER_CUSTOMER_ID／CLIENT_ID／SECRET／SIGNING_KEY", "direct.uber.com", "按趟扣卡"],
            ["ECPAY 發票／NEWEBPAY 發票", "加值中心", "需字軌"],
        ],
        [7.4, 5.4, 3.8],
        font_size=8.5,
    )

    h1(doc, "11. 名詞小抄")
    make_table(
        doc,
        ["名詞", "意思"],
        [
            ["統編", "統一編號，公司或行號的身分證"],
            ["特約商店", "跟金流公司簽約、可以收款的店家"],
            ["MerchantID", "商店代號（各家名稱不同）"],
            ["HashKey／HashIV", "簽章與加密用的金鑰"],
            ["Channel", "LINE Pay 的商店通道"],
            ["Client ID／Secret", "OAuth 的帳號與密碼"],
            ["webhook", "對方主動通知你的網址"],
            ["字軌", "電子發票的號碼區間"],
        ],
        [4.4, 12.2],
        font_size=9,
    )

    # ---------------------------------------------------------------- 追蹤表
    h1(doc, "12. 申請進度追蹤表")
    body(doc, "印出來貼在牆上，送出一項就打勾；填完拍照回傳，我們幫你確認缺件。")
    make_table(
        doc,
        ["服務", "送出日", "核准日", "憑證已填", "備註"],
        [
            ["Firebase", "", "", "☐", ""],
            ["Cloudflare", "", "", "☐", ""],
            ["Google Maps", "", "", "☐", ""],
            ["Lalamove", "", "", "☐", ""],
            ["Uber Direct", "", "", "☐", ""],
            ["綠界 ECPay", "", "", "☐", ""],
            ["藍新 NewebPay", "", "", "☐", ""],
            ["foodpanda API", "", "", "☐", ""],
            ["LINE Pay", "", "", "☐", ""],
            ["Uber Eats API", "", "", "☐", ""],
            ["pandago", "", "", "☐", ""],
            ["電子發票字軌", "", "", "☐", ""],
            ["LINE Messaging", "", "", "☐", ""],
        ],
        [5.0, 3.0, 3.0, 2.6, 3.0],
        font_size=8.5,
    )

    doc.save(path)
    return path


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    build(os.path.join(out, "三方API申請流程_詳細版.docx"))
    print("done")
