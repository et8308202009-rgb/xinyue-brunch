# -*- coding: utf-8 -*-
"""產生「店家申請 Uber Direct：圖解版」教學文件。"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from docx import Document
from docx.shared import Cm, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

from make_platform_docs import (  # noqa: E402  共用版型
    page_setup, cover, h1, h2, body, bullet, note_box, make_table,
    set_run_font, GRAY,
)

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "..", "assets", "uber_direct")


def figure(doc, name, caption):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(2)
    p.add_run().add_picture(os.path.join(ASSETS, name), width=Cm(16.0))

    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap.paragraph_format.space_after = Pt(8)
    r = cap.add_run(caption)
    set_run_font(r, 8.5, False, GRAY)


def page_h1(doc, text):
    p = h1(doc, text)
    p.paragraph_format.page_break_before = True
    return p


def build(path):
    doc = Document()
    page_setup(doc)
    cover(
        doc,
        "Uber Direct 圖解教學",
        "店家申請 Uber Direct：圖解版，一步一步照做",
        "版本 2.0 ・ 2026-12-09 ・ 對象：門市負責人／店長 ・ 約 20–30 分鐘 ・ 含 5 張示意圖",
    )

    note_box(doc, [
        "你只要準備三樣：公司資料、門市地址電話、一張信用卡。全程不用寫程式。",
        "做不完也沒關係，做到哪一步卡住，把畫面截圖給我們（**記得遮住 Secret**）。",
    ])

    h1(doc, "這份教學怎麼用")
    body(doc, "一共 8 步。每一步都照「**你會看到** → **請你做** → **卡住怎麼辦**」寫，照順序做就好。")
    bullet(doc, "金色框是提醒，藍色框是「畫面會出現什麼」。")
    bullet(doc, "圖是示意圖，按鈕位置可能跟你的帳號版本略有不同；找不到就截圖問我們。")
    bullet(doc, "整份大約 20–30 分鐘；被 Uber 審核卡住是正常的，不是你做錯。")

    h2(doc, "手冊包含")
    make_table(
        doc,
        ["步驟", "你會做的事"],
        [
            ["1–2　登入與建立組織", "用 Uber 帳號登入，填公司與統編資料"],
            ["3–4　建立門市與綁卡", "填取件地址、external_store_id，綁信用卡"],
            ["5–6　拿憑證與設 Webhook", "三組號碼＋Signing Key（最重要的一段）"],
            ["7–8　交件與切正式", "把 6 個值交給我們，試跑後上線"],
        ],
        [6.4, 10.2],
    )

    page_h1(doc, "先看懂整個流程")
    body(doc, "前 4 步都在「把帳號弄好」，第 5–7 步才是拿號碼與設定推播，第 8 步切正式。")
    body(doc, "**最容易卡的通常是第 4 步（綁卡）與第 6 步（Webhook）**，這兩步我寫得最細。")
    figure(doc, "fig1_flow.png", "圖 1：7 個步驟，前 4 步開帳號與綁卡，後 3 步拿號碼與設定")

    h1(doc, "名詞小抄（看不懂就查這頁）")
    make_table(
        doc,
        ["名詞", "白話解釋", "在哪裡"],
        [
            ["Customer ID", "你的「組織編號」，系統叫車時要放在網址裡", "Developer 分頁"],
            ["Client ID", "程式登入用的帳號", "Developer 分頁"],
            ["Client Secret", "程式登入用的密碼，外流等於帳號被盜", "Developer 分頁"],
            ["Signing Key", "Uber 通知你貨態時的「簽章密碼」", "Webhook 建立後"],
            ["external_store_id", "你給門市的一組代號，系統靠它對應", "新增門市時自己填"],
            ["Webhook", "Uber 主動通知你「司機到哪了」的網址", "Developer → Webhooks"],
        ],
        [4.2, 9.0, 3.4],
    )
    body(doc, "最常搞錯的是 **Customer ID 與 Client ID**：前者是組織 UUID（像 `cus_...`），後者是登入帳號。貼錯會出現 404。")

    page_h1(doc, "步驟 1：登入 direct.uber.com")
    figure(doc, "fig2_login.png", "圖 2：登入畫面；沒有帳號就按 Sign up")
    h2(doc, "你會看到")
    body(doc, "Uber 的登入頁，要 Email 與密碼；下面有一行「沒有帳號？Sign up」。")
    h2(doc, "請你做")
    bullet(doc, "用你平常叫車的 Uber 帳號登入（同一個 App 帳號就可以）。", "1. ")
    bullet(doc, "沒有帳號 → 點 Sign up，用 Email 或手機號碼註冊。", "2. ")
    bullet(doc, "同意條款後，會進到「建立組織」的畫面。", "3. ")
    note_box(doc, [
        "如果出現「We're unable to set up your account.」：你的 Email 已經有 Uber Direct 組織，或台灣要走業務開通。",
        "**截圖給我們，不要重複註冊**，會跟既有組織衝突。",
    ])

    page_h1(doc, "步驟 2：建立組織資料")
    body(doc, "這頁填的是「簽約與開發票」用的公司資料，照營業登記填即可。")
    make_table(
        doc,
        ["欄位", "怎麼填"],
        [
            ["Company name", "公司或商號名稱，要跟營業登記一致"],
            ["Tax ID / 統一編號", "8 碼統編"],
            ["Business address", "**公司登記地址**（不是門市地址）"],
            ["Contact name", "負責人或店長姓名"],
            ["Phone", "公司聯絡電話"],
            ["Email", "之後收 Uber 通知與帳單用"],
        ],
        [6.0, 10.6],
    )
    h2(doc, "小提醒")
    bullet(doc, "名稱要跟營業登記一樣，之後合約與帳單才對得上。")
    bullet(doc, "畫面可能分成兩頁問，照著填完就好。")
    bullet(doc, "這頁不用填信用卡，下一步才綁。")

    h1(doc, "步驟 3：新增門市（Store）")
    body(doc, "門市就是「司機實際來取餐的地方」。Uber 用門市地址判斷距離與報價。")
    make_table(
        doc,
        ["欄位", "怎麼填"],
        [
            ["Store name", "昕悅早午餐（照招牌填，司機會看到）"],
            ["Address", "門市取件地址，**精確到門牌**"],
            ["Phone", "店內電話；司機找不到人會打這支"],
            ["Hours", "營業時間（之後可改）"],
            ["external_store_id", "**xinyue-brunch**（照填，不要自己改）"],
        ],
        [6.0, 10.6],
    )
    h2(doc, "為什麼一定要填 external_store_id")
    body(doc, "系統靠這組代號把「Uber 的門市」對到「你的店」。之後搬家換地址，只要改地址、不用改程式。")
    note_box(doc, ["external_store_id 請填 `xinyue-brunch`，大小寫要一樣。"])

    page_h1(doc, "步驟 4：綁定信用卡")
    figure(doc, "fig3_dashboard.png", "圖 3：左側選單的 Billing、Developer、Webhooks 對應後面三個步驟")
    h2(doc, "你會看到")
    body(doc, "登入後的 Dashboard，左側有一排選單：Home、Stores、Billing、Developer、Webhooks、Reports。")
    h2(doc, "請你做")
    bullet(doc, "點左側 **Billing**。", "1. ")
    bullet(doc, "按 Add payment method，輸入卡號、到期日、安全碼、帳單地址。", "2. ")
    bullet(doc, "完成簡訊或 App 驗證（3D 驗證）。", "3. ")
    h2(doc, "注意")
    bullet(doc, "綁卡時可能有一筆**小額授權**（約 NT$1–30）確認卡片有效，**不會真的請款**。")
    bullet(doc, "刷不過最常見：銀行擋海外交易、3D 驗證沒完成、額度不足。打給銀行說「要付 Uber 外送費」即可。")
    bullet(doc, "這張卡就是之後每趟運費扣款的卡，建議用公司卡。")
    note_box(doc, ["沒綁卡就只能用測試環境，**不能**拿正式憑證，這步不能跳。"])

    page_h1(doc, "步驟 5：拿三組號碼")
    figure(doc, "fig4_developer.png", "圖 4：Developer 分頁的三組號碼；藍色橫幅代表你在測試環境")
    h2(doc, "你會看到")
    body(doc, "左側點 **Developer**，上方會有一條藍色橫幅寫 TEST MODE。下面有三個值，各有一個「複製」按鈕。")
    h2(doc, "請你做")
    make_table(
        doc,
        ["要複製的", "長相", "用途"],
        [
            ["Customer ID", "`cus_...` 或 UUID", "放在叫車網址裡（不是登入帳號）"],
            ["Client ID", "英數字", "程式登入用"],
            ["Client Secret", "長英數字（常被遮住）", "程式密碼，最敏感"],
        ],
        [4.4, 6.4, 5.8],
    )
    h2(doc, "小提醒")
    bullet(doc, "用「複製」按鈕，不要手打；Secret 很長，少一個字就不能用。")
    bullet(doc, "貼上後核對前後各 4 碼，確整串都有貼到。")
    bullet(doc, "Test 與 Production 是兩套號碼，你現在拿的是 Test。")
    note_box(doc, ["Test 的號碼只能測試，**不會真的叫車、也不會扣款**；正式上線要再拿一次。"])

    page_h1(doc, "步驟 6：建立 Webhook（最重要的一步）")
    body(doc, "Webhook 是「Uber 主動通知你貨態」的網址。沒有它，司機到哪、餐點有沒有送到，你都要自己查。")
    figure(doc, "fig5_webhook.png", "圖 5：建立 Webhook；網址照貼、只勾 delivery_status、複製 Signing Key")
    h2(doc, "你會看到")
    body(doc, "Developer → 上方分頁 **Webhooks** → 按 **Create Webhook**。")
    h2(doc, "請你做")
    bullet(doc, "Webhook URL 貼上我們給你的網址（長這樣：`https://你的worker.workers.dev/webhook/uberdirect`）。", "1. ")
    bullet(doc, "事件只勾 `event.delivery_status`（其他先不要勾）。", "2. ")
    bullet(doc, "按 Create。", "3. ")
    bullet(doc, "在剛建好的那筆按 `...` → Edit，複製 **Signing Key**。", "4. ")
    h2(doc, "卡住怎麼辦")
    make_table(
        doc,
        ["症狀", "原因", "怎麼辦"],
        [
            ["建好後收不到通知", "網址打錯、或事件沒勾", "把網址貼回給我們核對"],
            ["系統回 401 Invalid signature", "Signing Key 貼錯或漏貼", "重新複製一次 Signing Key"],
            ["Signing Key 不見了", "只顯示一次，關掉就看不到", "Edit → Rotate signing secret 換一組"],
            ["不知道要勾哪些事件", "勾錯會多收很多通知", "只勾 delivery_status 就夠"],
        ],
        [5.4, 6.0, 5.2],
    )
    note_box(doc, ["建好後跟我們說一聲，我們會送一筆測試推播，確認你這邊收得到。"])

    h1(doc, "步驟 7：把 6 個值交給我們")
    make_table(
        doc,
        ["#", "要交的值", "去哪裡找", "長相"],
        [
            ["1", "Customer ID", "Developer", "`cus_...` / UUID"],
            ["2", "Client ID", "Developer", "英數字"],
            ["3", "Client Secret", "Developer", "長英數字"],
            ["4", "Signing Key", "Webhooks → ... → Edit", "`whsec_...`"],
            ["5", "external_store_id", "你剛剛填的", "`xinyue-brunch`"],
            ["6", "門市地址、電話", "你自己知道", "文字"],
        ],
        [1.0, 5.2, 6.4, 4.0],
    )
    h2(doc, "交付方式（重要）")
    bullet(doc, "**最安全**：直接貼進系統後台的「金鑰」欄位，或當面輸入。")
    bullet(doc, "**不要**用 LINE、Email 本文、雲端硬碟傳 Secret。")
    bullet(doc, "截圖時把 Secret 與 Signing Key 遮掉（用畫筆塗黑）。")
    h2(doc, "我們收到後會做什麼")
    bullet(doc, "存進 Cloudflare Secrets（加密），不寫進資料庫、不出現在網頁。")
    bullet(doc, "回報「已設定」與測試結果。")
    bullet(doc, "設定完成後，會請你提供一次測試訂單。")

    h1(doc, "步驟 8：切換正式環境與試跑")
    body(doc, "綁卡＋資料審核通過後，Dashboard 會出現切換 production 的按鈕。")
    make_table(
        doc,
        ["動作", "說明"],
        [
            ["切到 Production", "三組號碼會變，要再拿一次給我們替換"],
            ["確認 Webhook", "切換後確認還在、Signing Key 是哪一組；不確定就截圖"],
            ["實店試跑", "我們叫一台車，確認司機到店、客人收到、貨態回到系統"],
            ["正式上線", "之後每筆外送都自動回寫貨態"],
        ],
        [5.2, 11.4],
    )
    note_box(doc, ["**切換前先跟我們說**，我們要同步換金鑰；不要自己先切，會有一小段時間派車失敗。"])

    h1(doc, "安全與撤銷")
    bullet(doc, "Client Secret 與 Signing Key 等於你的帳號密碼，不要貼群組、不要放共用雲端。")
    bullet(doc, "離職員工若看過金鑰，請立刻到 Developer / Webhooks 重新產生一組。")
    bullet(doc, "我們不會主動跟你要信用卡號；看到這種訊息請直接向我們求證。")
    bullet(doc, "任何時候都可以在 Dashboard 撤銷憑證，撤銷後系統立即失效。")
    bullet(doc, "不想用了：跟我們說一聲，我們會把金鑰撤掉並停止派車。")

    page_h1(doc, "卡住怎麼辦（對照表）")
    make_table(
        doc,
        ["你看到什麼", "意思", "怎麼處理"],
        [
            ["We're unable to set up your account", "Email 已有組織，或台灣要走業務開通", "截圖給我們，別重複註冊"],
            ["Your card was declined", "銀行擋交易或 3D 驗證沒過", "打銀行，或換一張卡"],
            ["Quote failed / address not serviceable", "客人地址超出服務範圍", "改地址，或改用 Lalamove"],
            ["404 customer not found", "Customer ID 貼錯（貼成 Client ID）", "回頭複製正確的 Customer ID"],
            ["401 Invalid signature", "Signing Key 不對", "重新複製 Signing Key"],
            ["No couriers available", "當下附近沒車", "等一下再叫，或改用 Lalamove"],
            ["Webhook 沒收到通知", "網址錯、事件沒勾、或系統沒開", "先看 Dashboard 有沒有失敗紀錄，再回報"],
            ["不知道現在是 Test 還是 Production", "看 Developer 上方橫幅", "有藍色橫幅＝Test"],
        ],
        [6.2, 6.4, 4.0],
    )

    h1(doc, "常見問題")
    h2(doc, "Q1：一定要公司才能申請嗎？")
    body(doc, "是，Uber Direct 是企業服務，需要統編與營業登記。", indent=0.6)
    h2(doc, "Q2：可以用個人的卡嗎？")
    body(doc, "可以，但建議公司卡，對帳與報稅比較清楚。", indent=0.6)
    h2(doc, "Q3：多久會開通？")
    body(doc, "綁卡後通常 1–3 天可拿到測試憑證；正式環境要等審核，時間由 Uber 決定。", indent=0.6)
    h2(doc, "Q4：沒有單會不會被收費？")
    body(doc, "不會。只有你真的派車、且完成運送才會扣款。", indent=0.6)
    h2(doc, "Q5：可以只開某些時段嗎？")
    body(doc, "可以。你不派車就不會有費用，等於自然只在你要的時段使用。", indent=0.6)
    h2(doc, "Q6：客人臨時改地址怎麼辦？")
    body(doc, "已派車的話建議取消重建；司機接單後取消可能會有費用，畫面會顯示。", indent=0.6)
    h2(doc, "Q7：可以同時用 Lalamove 嗎？")
    body(doc, "可以，系統可以選派車商；Uber 叫不到車時就改用 Lalamove。", indent=0.6)
    h2(doc, "Q8：之後換系統廠商怎麼辦？")
    body(doc, "在 Dashboard 撤銷授權即可，資料不會留在舊系統手上。", indent=0.6)

    page_h1(doc, "一頁檢查表")
    body(doc, "全部打勾，就可以跟我們說「好了」。")
    make_table(
        doc,
        ["☐ 已完成", "☐ 已完成"],
        [
            ["Uber 帳號登入成功", "公司資料填完（名稱／統編／地址）"],
            ["門市新增完成（地址、電話）", "external_store_id 填 xinyue-brunch"],
            ["信用卡綁定成功", "Customer ID 已複製"],
            ["Client ID 已複製", "Client Secret 已複製"],
            ["Webhook 建立完成", "只勾了 event.delivery_status"],
            ["Signing Key 已複製", "6 個值已交給我們（安全方式）"],
            ["知道 Test 與 Production 的差別", "切正式前會先通知我們"],
        ],
        [8.4, 8.2],
    )
    note_box(doc, [
        "完成後把這頁拍照或打勾回傳即可。",
        "如果只做到一半，也可以先傳，我們會接著幫你確認缺哪一項。",
    ])

    doc.save(path)
    return path


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    build(os.path.join(out, "Uber_Direct_店家申請步驟_圖解版.docx"))
    print("done")
