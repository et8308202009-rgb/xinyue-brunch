# -*- coding: utf-8 -*-
"""產生 Uber Direct 店家教學用的示意圖（PNG）。"""

import os

from PIL import Image, ImageDraw, ImageFont

FONT_R = "C:/Windows/Fonts/msjh.ttc"
FONT_B = "C:/Windows/Fonts/msjhbd.ttc"

INK = "#3A1F1B"
BRAND = "#6B1220"
GOLD = "#C9A227"
CREAM = "#FBF6EF"
LINE = "#E0D2C4"
GRAY = "#6B635D"
BLUE = "#2F6FED"
BLUE_BG = "#EAF1FF"
GREEN = "#2E7D4F"
GREEN_BG = "#EAF6EE"
SOFT = "#F4E9E2"


def font(size, bold=False):
    return ImageFont.truetype(FONT_B if bold else FONT_R, size)


def canvas(w, h):
    img = Image.new("RGB", (w, h), "#FFFFFF")
    return img, ImageDraw.Draw(img)


def text(d, xy, s, size=24, bold=False, fill=INK, anchor="la"):
    d.text(xy, s, font=font(size, bold), fill=fill, anchor=anchor)


def badge(d, xy, n, r=22, fill=BRAND, fg="#FFFFFF"):
    x, y = xy
    d.ellipse((x - r, y - r, x + r, y + r), fill=fill)
    text(d, (x, y - 2), str(n), 24, True, fg, anchor="mm")


def box(d, xy, r=16, fill="#FFFFFF", outline=LINE, width=2):
    d.rounded_rectangle(xy, r, fill=fill, outline=outline, width=width)


def browser(d, xy, url, w=1400):
    x0, y0, x1, y1 = xy
    d.rounded_rectangle(xy, 20, fill="#FFFFFF", outline=LINE, width=2)
    d.rounded_rectangle((x0, y0, x1, y0 + 56), 20, fill="#F3EEE8")
    d.rectangle((x0 + 2, y0 + 30, x1 - 2, y0 + 54), fill="#F3EEE8")
    for i, c in enumerate(["#F26D6D", "#F2C14E", "#6CCB7A"]):
        cx = x0 + 26 + i * 26
        d.ellipse((cx - 7, y0 + 21, cx + 7, y0 + 35), fill=c)
    d.rounded_rectangle((x0 + 120, y0 + 13, x1 - 40, y0 + 43), 12, fill="#FFFFFF", outline=LINE)
    text(d, (x0 + 138, y0 + 18), url, 17, False, GRAY)
    return y0 + 56


def arrow(d, x0, y0, x1, y1, color=GOLD, width=5):
    d.line((x0, y0, x1, y1), fill=color, width=width)
    import math
    ang = math.atan2(y1 - y0, x1 - x0)
    L = 18
    for s in (-0.5, 0.5):
        d.line((x1, y1, x1 - L * math.cos(ang - s), y1 - L * math.sin(ang - s)), fill=color, width=width)


def footnote(d, w, h, s):
    text(d, (w // 2, h - 34), s, 18, False, GRAY, anchor="mm")


def check(d, xy, on=True):
    x, y = xy
    d.rounded_rectangle((x, y, x + 26, y + 26), 6, fill=GREEN if on else "#FFFFFF", outline=GREEN if on else LINE, width=2)
    if on:
        d.line((x + 7, y + 14, x + 12, y + 19), fill="#FFFFFF", width=3)
        d.line((x + 12, y + 19, x + 20, y + 8), fill="#FFFFFF", width=3)


# ---------------------------------------------------------------- 圖 1：流程

def fig_flow(path):
    W, H = 1600, 1180
    img, d = canvas(W, H)
    text(d, (80, 54), "Uber Direct 申請流程：7 個步驟", 44, True, BRAND)
    text(d, (80, 116), "照順序做完，最後把 6 個值交給系統，就能開始叫車。", 24, False, GRAY)

    steps = [
        ("準備資料", "公司名稱、統編、門市地址電話、一張信用卡"),
        ("登入 direct.uber.com", "用 Uber 帳號登入；沒有就現場註冊"),
        ("建立組織與門市", "填公司資料，新增取件門市（external_store_id）"),
        ("綁定信用卡", "Billing 綁卡；沒綁不能拿正式憑證"),
        ("拿三組號碼", "Developer 分頁：Customer ID / Client ID / Secret"),
        ("建立 Webhook", "貼上系統網址、勾 delivery_status、複製 Signing Key"),
        ("交給系統＋切正式", "把 6 個值交給我們；審核過後換正式憑證"),
    ]

    y = 200
    d.line((130, y, 130, y + 120 * (len(steps) - 1) + 20), fill=LINE, width=8)
    for i, (title, desc) in enumerate(steps, start=1):
        cy = y + (i - 1) * 120
        badge(d, (130, cy), i, 28)
        text(d, (200, cy - 26), title, 32, True, INK)
        text(d, (200, cy + 12), desc, 24, False, GRAY)

    box(d, (1330, 210, 1560, 820), 20, CREAM, GOLD)
    text(d, (1445, 250), "完成後", 24, True, GOLD, anchor="mm")
    text(d, (1445, 300), "可以做到", 24, True, BRAND, anchor="mm")
    lines = ["客人下單", "系統詢價", "Uber 派車", "貨態自動", "回到訂單"]
    for i, s in enumerate(lines):
        text(d, (1445, 380 + i * 90), s, 26, i == 0, INK, anchor="mm")
        if i < len(lines) - 1:
            text(d, (1445, 424 + i * 90), "↓", 22, False, GOLD, anchor="mm")

    footnote(d, W, H, "示意圖；實際畫面依 Uber 帳號版本略有不同")
    img.save(path)


# ---------------------------------------------------------------- 圖 2：登入

def fig_login(path):
    W, H = 1600, 940
    img, d = canvas(W, H)
    text(d, (80, 44), "步驟 1：登入 direct.uber.com", 40, True, BRAND)

    top = browser(d, (100, 120, 1460, 800), "https://direct.uber.com")

    card = (600, top + 60, 1040, top + 520)
    box(d, card, 24, "#FFFFFF", LINE)
    text(d, (820, card[1] + 46), "Uber Direct", 40, True, INK, anchor="mm")
    text(d, (820, card[1] + 96), "登入或建立商家帳號", 24, False, GRAY, anchor="mm")

    for label, ypos in (("Email", card[1] + 150), ("Password", card[1] + 250)):
        text(d, (card[0] + 40, ypos - 26), label, 20, True, INK)
        d.rounded_rectangle((card[0] + 40, ypos, card[2] - 40, ypos + 54), 12, fill="#FFFFFF", outline=LINE, width=2)

    d.rounded_rectangle((card[0] + 40, card[1] + 340, card[2] - 40, card[1] + 400), 12, fill="#1C1C1C")
    text(d, (820, card[1] + 370), "Continue", 24, True, "#FFFFFF", anchor="mm")

    text(d, (820, card[1] + 440), "沒有帳號？點 Sign up，用 Email 或手機註冊", 20, False, GRAY, anchor="mm")

    badge(d, (170, 300), 1)
    text(d, (205, 276), "先登入", 26, True, INK)
    text(d, (205, 312), "用你平常用的 Uber 帳號", 20, False, GRAY)
    arrow(d, 500, 300, 590, 300)

    badge(d, (170, 470), 2)
    text(d, (205, 446), "沒有帳號就註冊", 26, True, INK)
    text(d, (205, 484), "一個 Email 只能一個組織", 20, False, GRAY)
    arrow(d, 500, 470, 590, 470)

    box(d, (1100, 620, 1440, 760), 16, "#FFF4F4", "#E5B4B4")
    text(d, (1120, 640), "出現這段話？", 22, True, "#A33")
    text(d, (1120, 676), "We're unable to set up", 20, False, "#A33")
    text(d, (1120, 704), "your account.", 20, False, "#A33")
    text(d, (1120, 736), "→ 截圖給我們，別重複註冊", 20, True, "#A33")

    footnote(d, W, H, "示意圖；實際畫面依 Uber 版本略有不同")
    img.save(path)


# ---------------------------------------------------------------- 圖 3：Dashboard 選單

def fig_dashboard(path):
    W, H = 1600, 940
    img, d = canvas(W, H)
    text(d, (80, 44), "步驟 3～5：Dashboard 左側選單", 40, True, BRAND)

    top = browser(d, (100, 120, 1460, 820), "https://direct.uber.com/dashboard")
    d.rectangle((101, top, 430, 819), fill=CREAM)
    d.line((430, top, 430, 819), fill=LINE, width=2)

    items = ["Home", "Stores", "Billing", "Developer", "Webhooks", "Reports"]
    for i, name in enumerate(items):
        y = top + 50 + i * 74
        active = name == "Developer"
        if active:
            d.rounded_rectangle((120, y - 26, 410, y + 26), 12, fill=SOFT)
        text(d, (146, y), name, 24, active, BRAND if active else INK, anchor="lm")

    badge(d, (402, top + 50 + 2 * 74), 3, 16)
    badge(d, (402, top + 50 + 3 * 74), 4, 16)
    badge(d, (402, top + 50 + 4 * 74), 5, 16)

    text(d, (480, top + 40), "Dashboard", 34, True, INK)
    box(d, (480, top + 100, 940, top + 250), 16, "#FFFFFF")
    text(d, (506, top + 122), "本週完成趟次", 22, False, GRAY)
    text(d, (506, top + 160), "128", 46, True, BRAND)

    box(d, (970, top + 100, 1420, top + 250), 16, "#FFFFFF")
    text(d, (996, top + 122), "本週運費", 22, False, GRAY)
    text(d, (996, top + 160), "NT$ 9,640", 40, True, BRAND)

    text(d, (480, top + 300), "左側選單對應下面的步驟：", 24, True, INK)
    rows = [
        ("3", "Billing", "綁定信用卡（付運費的卡）"),
        ("4", "Developer", "拿 Customer ID / Client ID / Secret"),
        ("5", "Webhooks", "設定貨態推播網址與 Signing Key"),
    ]
    for i, (n, name, desc) in enumerate(rows):
        y = top + 360 + i * 74
        badge(d, (506, y), n, 18)
        text(d, (540, y - 16), name, 24, True, INK)
        text(d, (700, y - 16), desc, 22, False, GRAY)

    footnote(d, W, H, "示意圖；選單名稱可能是 Stores 或 Locations，依帳號版本略有不同")
    img.save(path)


# ---------------------------------------------------------------- 圖 4：Developer 憑證

def fig_developer(path):
    W, H = 1800, 960
    img, d = canvas(W, H)
    text(d, (80, 44), "步驟 6：Developer 分頁拿三組號碼", 40, True, BRAND)

    top = browser(d, (80, 120, 1360, 850), "https://direct.uber.com/developer")

    d.rounded_rectangle((120, top + 24, 1320, top + 96), 12, fill=BLUE_BG)
    d.ellipse((144, top + 46, 164, top + 66), fill=BLUE)
    text(d, (180, top + 44), "TEST MODE：測試環境的憑證不會產生真實外送", 22, True, BLUE)

    d.rounded_rectangle((980, top + 120, 1120, top + 170), 25, fill="#1C1C1C")
    text(d, (1050, top + 145), "Test", 20, True, "#FFFFFF", anchor="mm")
    d.rounded_rectangle((1120, top + 120, 1300, top + 170), 25, fill="#FFFFFF", outline=LINE, width=2)
    text(d, (1210, top + 145), "Production", 20, False, GRAY, anchor="mm")

    fields = [
        ("Customer ID", "cus_9f2a7c41-3b8e-4d10-9a55-71c2e0d4b6aa"),
        ("Client ID", "d1rect-7f3c9a2e5b8d4c60"),
        ("Client Secret", "••••••••••••••••••••••••••••"),
    ]
    for i, (label, value) in enumerate(fields):
        y = top + 210 + i * 110
        text(d, (130, y - 30), label, 22, True, INK)
        d.rounded_rectangle((130, y, 900, y + 58), 12, fill="#FFFFFF", outline=LINE, width=2)
        text(d, (152, y + 14), value, 21, False, GRAY)
        d.rounded_rectangle((920, y, 1040, y + 58), 12, fill=SOFT, outline=LINE)
        text(d, (980, y + 29), "複製", 20, True, BRAND, anchor="mm")

    annot = [
        ("1", "三組都要複製", "缺一組就不能動", "複製時不要多按空白"),
        ("2", "Production 會換一組", "切換後三組都不同", "要再拿一次給系統替換"),
        ("3", "Customer ID ≠ Client ID", "前者是組織 UUID", "後者是程式登入帳號"),
    ]
    for i, (n, title, l1, l2) in enumerate(annot):
        y = 250 + i * 210
        badge(d, (1430, y), n, 22)
        text(d, (1470, y - 22), title, 25, True, INK)
        text(d, (1470, y + 14), l1, 20, False, GRAY)
        text(d, (1470, y + 44), l2, 20, False, GRAY)

    text(d, (130, top + 640), "小提醒：Secret 很長，請用「複製」按鈕，不要手打；貼上後核對前後各 4 碼。", 20, False, GRAY)
    footnote(d, W, H, "示意圖；Customer ID 是「組織 UUID」，不是 Client ID")
    img.save(path)


# ---------------------------------------------------------------- 圖 5：Webhook

def fig_webhook(path):
    W, H = 1800, 1060
    img, d = canvas(W, H)
    text(d, (80, 44), "步驟 7：建立 Webhook（讓貨態自動回寫）", 40, True, BRAND)

    top = browser(d, (80, 120, 1360, 960), "https://direct.uber.com/developer → Webhooks")

    box(d, (120, top + 24, 1320, top + 400), 18, "#FFFFFF", LINE)
    text(d, (150, top + 44), "Create Webhook", 28, True, INK)

    text(d, (150, top + 96), "Webhook URL", 20, True, INK)
    d.rounded_rectangle((150, top + 124, 1180, top + 178), 12, fill="#FFFFFF", outline=LINE, width=2)
    text(d, (170, top + 138), "https://你的worker網址/webhook/uberdirect", 21, False, GRAY)

    text(d, (150, top + 200), "要接收的事件", 20, True, INK)
    evs = [("event.delivery_status", True), ("event.courier_update", False), ("event.refund_request", False)]
    for i, (name, on) in enumerate(evs):
        y = top + 236 + i * 46
        check(d, (152, y), on)
        text(d, (194, y + 2), name, 21, on, INK)

    d.rounded_rectangle((1130, top + 320, 1290, top + 376), 12, fill="#1C1C1C")
    text(d, (1210, top + 348), "Create", 21, True, "#FFFFFF", anchor="mm")

    box(d, (120, top + 440, 1320, top + 780), 18, CREAM, GOLD)
    text(d, (150, top + 462), "Signing Key（建立後才看得到）", 26, True, BRAND)
    d.rounded_rectangle((150, top + 510, 980, top + 566), 12, fill="#FFFFFF", outline=LINE, width=2)
    text(d, (170, top + 524), "whsec_5f1c8a7e2d4b9f60a3c8e1d7b2f4a6c9", 20, False, GRAY)
    d.rounded_rectangle((1000, top + 510, 1120, top + 566), 12, fill=SOFT, outline=LINE)
    text(d, (1060, top + 538), "複製", 20, True, BRAND, anchor="mm")

    text(d, (150, top + 590), "注意：只顯示一次，關掉視窗就看不到", 20, True, "#A33")
    text(d, (150, top + 626), "弄丟了：Edit → Rotate signing secret，舊的立刻失效", 20, False, GRAY)
    text(d, (150, top + 672), "建好後跟我們說，我們送一筆測試推播確認", 20, True, GREEN)

    annot = [
        ("1", "網址照貼", "用我們給你的那串", "不要自己改路徑"),
        ("2", "只勾 delivery_status", "courier_update 每 20 秒", "會打一次，非必要"),
        ("3", "Signing Key 只顯示一次", "複製後連同三組號碼", "一起交給我們"),
    ]
    for i, (n, title, l1, l2) in enumerate(annot):
        y = 250 + i * 210
        badge(d, (1430, y), n, 22)
        text(d, (1470, y - 22), title, 25, True, INK)
        text(d, (1470, y + 14), l1, 20, False, GRAY)
        text(d, (1470, y + 44), l2, 20, False, GRAY)

    footnote(d, W, H, "示意圖；欄位名稱與按鈕位置依 Uber 版本略有不同")
    img.save(path)


if __name__ == "__main__":
    import sys
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out, exist_ok=True)
    fig_flow(os.path.join(out, "fig1_flow.png"))
    fig_login(os.path.join(out, "fig2_login.png"))
    fig_dashboard(os.path.join(out, "fig3_dashboard.png"))
    fig_developer(os.path.join(out, "fig4_developer.png"))
    fig_webhook(os.path.join(out, "fig5_webhook.png"))
    print("images done")
