# -*- coding: utf-8 -*-
"""產生兩份店家文件：Uber Direct 自助申請步驟、系統對接服務說明＋報價單。"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from docx import Document
from make_platform_docs import (  # noqa: E402  共用版型
    page_setup, cover, h1, h2, body, bullet,
    make_table, note_box, signature_block,
)


# ---------------------------------------------------------------- 文件一：店家申請

def build_store_guide(path):
    doc = Document()
    page_setup(doc)
    cover(
        doc,
        "Uber Direct 店家申請",
        "店家自助申請 Uber Direct：一步一步照做",
        "版本 1.0 ・ 2026-12-09 ・ 對象：門市負責人／店長 ・ 全程約 20 分鐘",
    )

    note_box(doc, [
        "這份文件是給「運費由店家自己付」的門市。你只需要：一個 Uber 帳號、一張公司卡、20 分鐘。",
        "我們不會碰你的卡，也不會代收運費；客人付的運費進你的帳戶，Uber 的運費從你的卡扣。",
    ])

    h1(doc, "一、先搞懂三件事")
    make_table(
        doc,
        ["問題", "答案"],
        [
            ["這是什麼", "Uber 的「幫你送自己的單」服務：司機到店裡取餐，送到客人手上"],
            ["誰付運費", "你的卡。每趟完成後 Uber 直接向你請款"],
            ["客人付的運費", "進你的收款帳戶（不是給 Uber，也不是給我們）"],
        ],
        [4.0, 12.6],
    )
    body(doc, "所以：客人付 90 元、Uber 扣 75 元，**差額 15 元是你的**；我們只收系統服務費（見報價單）。")

    h1(doc, "二、申請前準備")
    make_table(
        doc,
        ["要準備的資料", "去哪找／注意"],
        [
            ["公司名稱、統一編號", "營業登記文件"],
            ["門市地址、電話", "取件地址要精確到門牌；電話是司機找不到人時打的"],
            ["公司 Email", "之後收 Uber 通知與帳單用"],
            ["一張信用卡（公司卡佳）", "專門付外送運費，額度建議拉高"],
            ["預估月單量、外送區域", "Uber 業務會問，填個大概即可"],
        ],
        [6.2, 10.4],
    )

    h1(doc, "三、開始申請（7 個步驟）")

    h2(doc, "步驟 1：開帳號")
    body(doc, "打開 https://direct.uber.com → 用你的 Uber 帳號登入（沒有就用手機或 Email 註冊）→ 同意條款。")
    note_box(doc, [
        "如果出現「We're unable to set up your account.」，代表這個 Email 已經有 Uber Direct 組織，或台灣要走業務開通。",
        "直接把畫面截圖給我們，不要重複註冊，會跟既有組織衝突。",
    ])

    h2(doc, "步驟 2：建立組織與門市")
    body(doc, "先填公司資料（名稱、統編、地址、聯絡人），再到 Stores 新增門市：")
    bullet(doc, "名稱：昕悅早午餐（照實際招牌填）")
    bullet(doc, "地址：門市取件地址，精確到門牌")
    bullet(doc, "電話：店內電話")
    bullet(doc, "`external_store_id`：填 `xinyue-brunch`（**請照填**，系統靠這組對應門市）")

    h2(doc, "步驟 3：綁定信用卡")
    body(doc, "左側 Billing → 新增信用卡。這張卡專門付每趟運費。")
    note_box(doc, [
        "官方規定：沒有付款資訊就「不能」取得正式環境憑證，這步不能跳。",
        "Sandbox 測試階段不會真的扣款，可以放心測。",
    ])

    h2(doc, "步驟 4：取得三組號碼")
    body(doc, "左側 Developer 分頁。畫面上方有一條**藍色橫幅**，代表你現在在 Test mode：")
    make_table(
        doc,
        ["名稱", "長相", "用途"],
        [
            ["Customer ID", "UUID（或 cus_ 開頭）", "放在 API 網址裡，**不是 Client ID**"],
            ["Client ID", "英數字", "程式登入用"],
            ["Client Secret", "長英數字", "程式密碼，**不能外流**"],
        ],
        [4.2, 5.2, 7.2],
    )
    body(doc, "這三個是「測試版」。正式上線前要再切到 Production，拿另一組給我們替換。")

    h2(doc, "步驟 5：建立 Webhook")
    body(doc, "Developer → Webhooks → Create Webhook：")
    bullet(doc, "URL 填：`https://你的worker網址/webhook/uberdirect`")
    bullet(doc, "勾選 `event.delivery_status`（要即時座標可再加 `event.courier_update`）")
    bullet(doc, "建立後點 `...` → Edit，複製 **Signing Key**（只顯示一次，關掉就看不到了）")

    h2(doc, "步驟 6：把 6 個值交給我們")
    make_table(
        doc,
        ["#", "要交的值", "去哪裡找"],
        [
            ["1", "Customer ID", "Developer 分頁"],
            ["2", "Client ID", "Developer 分頁"],
            ["3", "Client Secret", "Developer 分頁"],
            ["4", "Webhook Signing Key", "Webhooks → ... → Edit"],
            ["5", "external_store_id", "你剛剛填的 xinyue-brunch"],
            ["6", "門市地址、電話", "你自己知道"],
        ],
        [1.0, 6.4, 9.2],
    )
    note_box(doc, [
        "交付方式：直接貼進系統後台的金鑰欄位，或當面輸入。",
        "**不要**貼在 LINE 群組、Email 本文或雲端硬碟；截圖時把 Secret 遮掉。",
        "我們收到後只存在 Cloudflare Secrets（加密），不會寫進資料庫、不會出現在網頁。",
    ])

    h2(doc, "步驟 7：等正式環境開通")
    body(doc, "綁卡＋資料審核通過後，Dashboard 會出現切換 production 的按鈕。切過去後，**再拿一次三組號碼**（正式版）給我們替換。")
    body(doc, "接著我們會安排一次實店試跑：叫一台車、確認司機到店、客人收到、貨態回到系統，才算完成。")

    h1(doc, "四、錢怎麼走")
    make_table(
        doc,
        ["項目", "誰收／誰付", "說明"],
        [
            ["客人付的運費", "店家收", "進你的收款帳戶"],
            ["Uber 運費", "Uber 向你收", "每趟從你綁的卡扣款"],
            ["系統服務費", "你付給我們", "依報價單，與趟次無關或另計"],
        ],
        [4.6, 4.6, 7.4],
    )
    body(doc, "尖峰、雨天、距離都會影響 Uber 報價，每次派車前系統都會先詢價，你可以決定要不要送。")

    h1(doc, "五、常見問題")
    h2(doc, "Q1：卡會不會被亂扣？")
    body(doc, "只會扣實際完成的趟次，Dashboard 每趟都有明細可查。", indent=0.6)
    h2(doc, "Q2：可以換卡嗎？")
    body(doc, "可以，Billing 頁面隨時換，不影響已完成的趟次。", indent=0.6)
    h2(doc, "Q3：不想用了怎麼關？")
    body(doc, "Dashboard 可以停用；同時跟我們說一聲，我們會把金鑰撤掉。", indent=0.6)
    h2(doc, "Q4：司機一直沒來怎麼辦？")
    body(doc, "系統會標記派車失敗並通知你；Dashboard 也能看到最新狀態。", indent=0.6)
    h2(doc, "Q5：金鑰外洩怎麼辦？")
    body(doc, "到 Developer 重新產生一組，舊的立刻失效，再通知我們更新即可。", indent=0.6)
    h2(doc, "Q6：客人地址在服務區外？")
    body(doc, "詢價會直接失敗，系統會請客人改地址，或改用 Lalamove。", indent=0.6)
    h2(doc, "Q7：為什麼不你們幫我申請就好？")
    body(doc, "卡是你的、合約是你的、帳單也是你的，所以綁卡與簽名一定要本人；我們可以代跑流程，但不能代替你持有帳號。", indent=0.6)

    h1(doc, "六、安全提醒")
    bullet(doc, "Client Secret 與 Signing Key 等於你的帳號密碼，不要貼群組、不要放共用雲端。")
    bullet(doc, "離職員工若看過金鑰，請立刻重新產生。")
    bullet(doc, "我們不會主動跟你要信用卡號；看到這種訊息請直接向我們求證。")
    bullet(doc, "任何時候都可以在 Dashboard 撤銷憑證，撤銷後系統立即失效。")

    doc.save(path)
    return path


# ---------------------------------------------------------------- 文件二：服務說明與報價

def build_service_doc(path):
    doc = Document()
    page_setup(doc)
    cover(
        doc,
        "服務說明與報價",
        "外送派車系統對接：服務說明書與報價單",
        "版本 1.0 ・ 2026-12-09 ・ 對象：門市負責人 ・ 含雙方責任、SLA 與簽署欄",
    )

    note_box(doc, [
        "本文件說明：我們做什麼、不做什麼、多少錢、多久完成。雙方簽回後作為合作依據，細節可另附正式合約。",
    ])

    h1(doc, "一、服務範圍（包含）")
    bullet(doc, "Uber Direct 系統串接：詢價、派車、查貨態、取消")
    bullet(doc, "每店獨立金鑰托管（Cloudflare Secrets，不進資料庫、不進前端）")
    bullet(doc, "貨態自動回寫訂單：已指派、已取餐、運送中、已送達、已取消")
    bullet(doc, "派車失敗通知與第一線排查")
    bullet(doc, "上線前 Sandbox 測試與實店 pilot 陪同")
    bullet(doc, "店家操作教學（線上 1 小時）")
    bullet(doc, "每月用量與失敗率報表")

    h1(doc, "二、不包含（由店家或 Uber 負責）")
    make_table(
        doc,
        ["項目", "負責方"],
        [
            ["Uber Direct 合約、費率、服務範圍", "店家與 Uber 直接簽訂"],
            ["每趟運費", "Uber 從店家綁定的卡扣款"],
            ["運費代墊、代收貨款", "不提供"],
            ["司機理賠、客訴處理", "店家對 Uber"],
            ["店家信用卡失效、帳號被停權", "店家"],
            ["平台 API 改版造成的重大重構", "另行報價"],
            ["硬體、網路、印表機", "店家"],
        ],
        [10.4, 6.2],
    )

    doc.add_page_break()
    h1(doc, "三、雙方責任")
    make_table(
        doc,
        ["事項", "店家", "我方"],
        [
            ["申請 Uber 帳號、綁卡、簽約", "●", ""],
            ["提供 Customer ID／Client ID／Secret／Signing Key", "●", ""],
            ["系統開發與 API 串接", "", "●"],
            ["金鑰保管與輪替提醒", "", "●"],
            ["每趟運費與帳單", "●", ""],
            ["貨態異常第一線排查", "", "●"],
            ["客訴、理賠、退款", "●", ""],
            ["每月報表", "", "●"],
        ],
        [9.0, 3.8, 3.8],
    )

    h1(doc, "四、費用（報價單）")
    make_table(
        doc,
        ["項目", "金額", "說明"],
        [
            ["系統建置費（一次性）", "NT$ ＿＿＿＿", "含串接、測試、上線"],
            ["代辦 Uber Direct 申請（選配）", "NT$ ＿＿＿＿", "我們跑流程，店家簽名與綁卡"],
            ["月維護費", "NT$ ＿＿＿＿／月", "金鑰托管、貨態、報表、基本支援"],
            ["每趟手續費（選配）", "NT$ ＿＿／趟", "或運費差額 ＿＿%"],
            ["追加門市", "NT$ ＿＿＿＿／店", "同一品牌第二間起"],
            ["非服務時間緊急支援", "NT$ ＿＿＿＿／次", "例：週末晚間"],
        ],
        [6.4, 5.0, 5.2],
    )
    body(doc, "付款方式：簽約 50%、驗收上線 50%；月費每月 5 日寄帳單，次月 15 日前付款。")
    note_box(doc, [
        "以上不含 Uber 運費、金流手續費與第三方費用。",
        "報價有效期 30 天；超過期限或需求變更，另行報價。",
    ])

    doc.add_page_break()
    h1(doc, "五、時程")
    make_table(
        doc,
        ["階段", "工作天", "誰負責"],
        [
            ["簽約", "1", "雙方"],
            ["店家申請 Uber＋綁卡", "1–3", "店家（我們協助）"],
            ["憑證設定＋Sandbox 測試", "2–3", "我方"],
            ["實店 pilot（實際叫車）", "1–2", "雙方"],
            ["正式上線", "1", "我方"],
        ],
        [8.4, 4.0, 4.2],
    )
    body(doc, "Uber 的審核時間不在我方承諾範圍；若卡在審核，我們會協助追蹤但不保證時程。")

    h1(doc, "六、服務水準（SLA）")
    make_table(
        doc,
        ["項目", "承諾"],
        [
            ["派車失敗通報", "營業時間內 2 小時回應"],
            ["貨態未回寫", "24 小時內完成排查"],
            ["系統可用性", "99%（不含 Uber 平台本身故障）"],
            ["計畫性維護", "提前 3 天通知"],
            ["報表", "每月 5 日前提供"],
        ],
        [6.4, 10.2],
    )

    h1(doc, "七、資料與資安")
    bullet(doc, "平台金鑰只存在 Cloudflare Secrets（加密），不寫入資料庫、不出現在前端。")
    bullet(doc, "所有推播驗簽（Uber：`x-uber-signature`），驗簽失敗一律拒絕。")
    bullet(doc, "我方不接觸店家信用卡號；所有付款由店家在 Uber Dashboard 完成。")
    bullet(doc, "合作終止後 30 天內刪除金鑰與訂單快取，並提供撤銷清單。")

    h1(doc, "八、合作期間與終止")
    bullet(doc, "期間：12 個月，期滿未書面終止自動續 12 個月。")
    bullet(doc, "任一方可於 30 天前書面終止；已發生費用仍需支付。")
    bullet(doc, "終止後我方協助撤銷平台授權，店家可自行接續或換廠商。")

    h1(doc, "九、責任上限")
    bullet(doc, "賠償上限：過去 12 個月已付服務費總額。")
    bullet(doc, "不承擔間接損失（營業損失、商譽、客人流失）。")
    bullet(doc, "Uber 平台中斷、費率調整、服務區域變更，不視為我方違約。")

    h1(doc, "十、簽署")
    signature_block(doc, [
        ("甲方（店家）", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("統一編號", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("代表人", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("日期", "＿＿＿＿年＿＿月＿＿日"),
        ("乙方（我方）", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("統一編號", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("代表人", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("日期", "＿＿＿＿年＿＿月＿＿日"),
    ])

    h1(doc, "十一、附件：報價明細（可拆項）")
    make_table(
        doc,
        ["品項", "數量", "單價", "小計"],
        [
            ["系統建置（含串接、測試、上線）", "1", "＿＿＿＿", "＿＿＿＿"],
            ["代辦 Uber Direct 申請", "1", "＿＿＿＿", "＿＿＿＿"],
            ["月維護（第 1 個月起）", "＿＿", "＿＿＿＿", "＿＿＿＿"],
            ["追加門市", "＿＿", "＿＿＿＿", "＿＿＿＿"],
            ["", "", "合計", "＿＿＿＿"],
        ],
        [7.4, 2.2, 3.4, 3.6],
    )

    doc.save(path)
    return path


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    build_store_guide(os.path.join(out, "Uber_Direct_店家申請步驟.docx"))
    build_service_doc(os.path.join(out, "外送派車對接_服務說明與報價單.docx"))
    print("done")
