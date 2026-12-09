# -*- coding: utf-8 -*-
"""產生「Uber Direct 申請流程＋申請信」文件（中英）。"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from docx import Document
from make_platform_docs import (  # noqa: E402  共用版型
    page_setup, cover, h1, h2, body, bullet, check_item,
    make_table, note_box, signature_block,
)


def build(path):
    doc = Document()
    page_setup(doc)
    cover(
        doc,
        "Uber Direct 申請",
        "Uber Direct API：申請流程、資料準備與申請信",
        "版本 1.0 ・ 2026-12-09 ・ 對象：Uber Direct 業務窗口 ・ 含中英申請信",
    )

    note_box(doc, [
        "Uber Direct 是「叫 Uber 司機送你自己的單」，與 Uber Eats 平台單不同——平台單的司機由 Uber 自己派，店家無法指定。",
        "你要拿的四樣：Customer ID、Client ID、Client Secret（＋ Webhook Signing Key）。",
    ])

    h1(doc, "0. 30 秒總覽")
    make_table(
        doc,
        ["階段", "要做的事", "大約時間"],
        [
            ["① 資格確認", "公司統編、營業登記、取送區域、月單量、付款方式", "1 天"],
            ["② 開帳號", "direct.uber.com（台灣多為 managed account，先找業務）", "1–3 天"],
            ["③ 綁付款", "Billing 綁信用卡；沒綁不能拿正式憑證", "10 分鐘"],
            ["④ 拿憑證", "Developers 分頁：Customer ID / Client ID / Client Secret", "5 分鐘"],
            ["⑤ 設 Webhook", "指定 HTTPS 端點、勾 delivery_status、複製 Signing Key", "10 分鐘"],
            ["⑥ Sandbox 測試", "Robocourier 模擬司機，跑完報價→派車→貨態", "1–3 天"],
            ["⑦ Pilot 上線", "切 production、實店試跑、全面啟用", "1–2 週"],
        ],
        [3.0, 10.2, 3.4],
    )

    h1(doc, "1. 申請流程（逐步）")

    h2(doc, "步驟 1：先確認你符不符合資格")
    body(doc, "Uber Direct 是企業服務，不是個人帳號。先備妥：")
    bullet(doc, "公司名稱、統一編號、營業登記地址")
    bullet(doc, "取件門市地址（之後會設成 Store，建議給固定的 external_store_id）")
    bullet(doc, "預計月單量、尖峰時段、外送區域（哪些行政區／郵遞區號）")
    bullet(doc, "付款方式：信用卡（自助）或月結（企業合約）")

    h2(doc, "步驟 2：建立帳號（或由業務開通）")
    body(doc, "官方自助註冊在 https://direct.uber.com，但文件明確註明：**自助註冊只在部分地區開放**；若你是 managed account，**不要自己建帳號**，否則會與既有組織衝突（畫面會顯示 unable to set up your account）。")
    body(doc, "台灣實務：先寄申請信給 Uber Direct 業務（本文件第 3 節），由對方判斷要走自助或 managed 開通。")

    h2(doc, "步驟 3：綁定付款方式")
    body(doc, "Direct Dashboard → Billing → 新增信用卡。官方規定：**沒有付款資訊就不能取得 production 憑證**。Sandbox 不需要真的扣款。")

    h2(doc, "步驟 4：取得 API 憑證")
    body(doc, "Direct Dashboard → 左側 Developer 分頁。畫面上方會有一條藍色橫幅代表你在 **Test mode**，這裡的三個值就是 Sandbox 用的：")
    make_table(
        doc,
        ["名稱", "用途", "備註"],
        [
            ["Customer ID", "組織 UUID，放在網址 /v1/customers/{customer_id}/...", "不是 Client ID，最常填錯的就是這個"],
            ["Client ID", "OAuth client_credentials 的帳號", "所有組織共用"],
            ["Client Secret", "OAuth 密碼", "外洩等於整組 API 被盜用"],
        ],
        [4.2, 8.0, 4.4],
    )
    body(doc, "切換 production 後，同一頁會給你正式環境的憑證；Test 與 Production 是兩套，不要混用。")

    h2(doc, "步驟 5：設定 Webhook")
    body(doc, "Developer → Webhooks → Create Webhook：")
    bullet(doc, "URL 填 `https://你的worker網址/webhook/uberdirect`（必須 HTTPS）")
    bullet(doc, "勾選 `event.delivery_status`；要即時座標可再加 `event.courier_update`（每 20 秒）")
    bullet(doc, "建立後點 `...` → Edit，複製 **Signing Key**（只顯示一次）")
    bullet(doc, "Signing Key 設成 Worker 的 `UBER_WEBHOOK_SIGNING_KEY`")
    note_box(doc, [
        "Uber 用 `x-uber-signature` 傳簽章：Signing Key 對原始 body 做 HMAC-SHA256、輸出小寫 hex。",
        "驗簽失敗一律回 401；成功請回 200。Uber 只重試 3 次（10 秒、30 秒、60 秒），所以驗簽一定要正確。",
    ])

    h2(doc, "步驟 6：Sandbox 測試")
    body(doc, "Sandbox 只做功能驗證，不能拿來做壓力測試。官方提供 Robocourier（自動司機）幫你跑完整流程：報價 → 派車 → 司機接單 → 取餐 → 送達。")
    body(doc, "測試時務必確認三件事：")
    bullet(doc, "報價 `fee` 的單位（台幣是元還是分）——這決定你要不要設 `UBER_CURRENCY_SCALE`")
    bullet(doc, "`manifest.total_value` 送出去後，後台顯示的金額是否正確")
    bullet(doc, "webhook 是否收到 `event.delivery_status`，且簽章驗得過")

    h2(doc, "步驟 7：切 Production 與 Pilot")
    body(doc, "綁卡＋審核通過後，Dashboard 可切換 production 憑證。上線前要找 1–2 間實店試跑（pilot），確認司機真的到店、貨態回寫正確，再全面啟用。")

    h1(doc, "2. 申請前要問清楚的 6 件事")
    make_table(
        doc,
        ["問題", "為什麼要問"],
        [
            ["服務範圍：哪些行政區／郵遞區號？", "避免客人地址在範圍外，報價直接失敗"],
            ["計價：起跳價、里程、尖峰、雨天、等待費？", "才能決定官網要向客人收多少運費"],
            ["取消政策：司機接單前／後取消各收多少？", "餐點做錯或客人改單時會用到"],
            ["付款：信用卡即時扣款，還是月結？", "影響現金流與對帳方式"],
            ["供應：尖峰時段叫得到車嗎？沒車怎麼辦？", "決定要不要保留 Lalamove 當備援"],
            ["限制：幾袋？最大尺寸／重量？", "早餐店多袋訂單很常見，要先知道上限"],
        ],
        [8.4, 8.2],
    )

    h1(doc, "3. 申請信（中文，直接寄給 Uber Direct 業務）")
    body(doc, "主旨：申請 Uber Direct 企業帳號與 API 權限（台灣，餐飲外送）")
    body(doc, "您好：")
    body(doc, "我們是「＿＿＿＿＿＿」（統一編號：＿＿＿＿＿＿），經營＿＿＿＿＿＿（門市名稱／類型），目前透過自建點餐系統處理官網與電話訂單，需要即時外送服務把餐點送到客人手上。")
    body(doc, "希望申請 Uber Direct 的企業帳號與 API 權限，內容如下：")
    bullet(doc, "取件地點：＿＿＿＿＿＿（門市地址），固定 external_store_id：＿＿＿＿＿＿")
    bullet(doc, "外送區域：＿＿＿＿＿＿（行政區／郵遞區號）")
    bullet(doc, "預估月單量：＿＿＿＿ 單；尖峰時段：＿＿＿＿")
    bullet(doc, "付款方式：信用卡／月結（請提供可選方案）")
    body(doc, "技術面我們已完成串接準備：Cloudflare Workers（HTTPS）、OAuth 2.0 client_credentials、`delivery_quotes` → `deliveries`、`x-uber-signature` 驗簽與貨態回寫資料庫。只要取得 Customer ID / Client ID / Client Secret 與 Sandbox 開通，即可在一週內完成測試。")
    body(doc, "想請您協助：")
    bullet(doc, "確認台灣是否可走自助註冊，或需由業務開通 managed account")
    bullet(doc, "提供 Customer ID、Sandbox 憑證與 Webhook 設定方式")
    bullet(doc, "提供費率、服務範圍、取消政策與合約文件")
    bullet(doc, "安排 pilot 實店試跑與 production 切換")
    body(doc, "隨信附上公司登記資料與門市資訊，方便您建檔。感謝協助，期待回覆。")
    signature_block(doc, [
        ("申請人", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("職稱／公司", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("電話／Email", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("日期", "＿＿＿＿年＿＿月＿＿日"),
    ])

    h1(doc, "4. Application Letter (English)")
    body(doc, "Subject: Request for Uber Direct business account and API access (Taiwan, food delivery)")
    body(doc, "Dear Uber Direct Team,")
    body(doc, "We are [Company] (Tax ID: [____]), operating [Store name/type] at [Address]. We run our own ordering system for website and phone orders and would like to use Uber Direct for on-demand delivery.")
    body(doc, "Requested setup:", bold_prefix="")
    bullet(doc, "Pickup location: [address], with a fixed external_store_id: [____]")
    bullet(doc, "Delivery area: [districts / postal codes]")
    bullet(doc, "Estimated volume: [____] orders per month; peak hours: [____]")
    bullet(doc, "Billing: credit card or monthly invoicing (please advise options)")
    body(doc, "Our integration is ready: Cloudflare Workers (HTTPS), OAuth 2.0 client credentials, quote → delivery flow, and webhook signature verification with database write-back. We can complete sandbox validation within one week once we receive the Customer ID, Client ID and Client Secret.")
    body(doc, "We would appreciate your help with:")
    bullet(doc, "Whether self-serve signup is available in Taiwan, or a managed account is required")
    bullet(doc, "Customer ID, sandbox credentials and webhook configuration")
    bullet(doc, "Pricing, service coverage, cancellation policy and the agreement")
    bullet(doc, "Pilot store trial and production go-live")
    body(doc, "Company registration and store details are attached. Thank you for your time.")

    h1(doc, "5. 技術附錄（給工程師）")
    make_table(
        doc,
        ["項目", "值"],
        [
            ["Token", "POST https://auth.uber.com/oauth/v2/token・grant_type=client_credentials・scope=eats.deliveries・30 天"],
            ["報價", "POST https://api.uber.com/v1/customers/{customer_id}/delivery_quotes（15 分鐘內有效）"],
            ["派車", "POST https://api.uber.com/v1/customers/{customer_id}/deliveries"],
            ["查詢／取消", "GET｜POST /v1/customers/{customer_id}/deliveries/{delivery_id}"],
            ["Webhook", "event.delivery_status（每階段）、event.courier_update（每 20 秒）"],
            ["驗簽", "x-uber-signature：Signing Key 對 raw body 做 HMAC-SHA256（小寫 hex）"],
            ["限流", "換 token 每小時 100 次；Sandbox 200 requests / 10 分鐘"],
            ["司機聯絡", "courier.public_phone_info.phone_number ＋ pin_code（撥打後輸入 PIN 轉接）"],
        ],
        [3.4, 13.2],
    )
    body(doc, "地址格式：Uber 同時接受結構化與非結構化地址，但**報價與派車必須用同一種格式**，否則會回 `delivery location changed`。建議兩支 API 都帶同一組經緯度。")

    doc.add_page_break()
    h1(doc, "6. 送出前檢核")
    make_table(
        doc,
        ["☐ 確認", "☐ 確認"],
        [
            ["統編、營業登記、門市地址已備妥", "外送區域與月單量已估"],
            ["付款方式已決定（信用卡／月結）", "自助或 managed 開通已確認"],
            ["申請信已填公司與門市資料", "工程端 HTTPS webhook 與驗簽已就緒"],
            ["Sandbox 測試案例已想好（含金額單位）", ""],
        ],
        [8.4, 8.2],
    )

    h1(doc, "7. 下一步")
    bullet(doc, "把第 3 節的中文信填好，寄給 Uber Direct 業務（或 Uber for Business 窗口）。")
    bullet(doc, "拿到 Customer ID / Client ID / Client Secret 後，先設在 Cloudflare Secrets，再跑一次 `node test/worker.test.mjs`。")
    bullet(doc, "Sandbox 第一筆報價先看金額：NT$75 顯示 75 就對了；顯示 7500 就把 `UBER_CURRENCY_SCALE` 設成 100。")
    note_box(doc, [
        "窗口：＿＿＿＿＿＿　電話：＿＿＿＿＿＿　Email：＿＿＿＿＿＿",
        "卡在任何一步，把 Uber 的回信直接轉給我們，不需要自己判斷。",
    ])

    doc.save(path)
    return path


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    build(os.path.join(out, "Uber_Direct_申請流程與申請信.docx"))
    print("done")
