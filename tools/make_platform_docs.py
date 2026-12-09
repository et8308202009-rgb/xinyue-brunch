# -*- coding: utf-8 -*-
"""產生兩份對外文件：店家授權說明、平台業務申請信。"""

from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.section import WD_SECTION
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

INK = RGBColor(0x3A, 0x1F, 0x1B)
BRAND = RGBColor(0x6B, 0x12, 0x20)
GOLD = RGBColor(0xA8, 0x7A, 0x2A)
GRAY = RGBColor(0x6B, 0x63, 0x5D)
FONT = "Microsoft JhengHei"


# ------------------------------------------------------------------ 基本工具

def set_run_font(run, size=None, bold=None, color=None, font=FONT):
    run.font.name = font
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    rfonts.set(qn("w:ascii"), font)
    rfonts.set(qn("w:hAnsi"), font)
    rfonts.set(qn("w:eastAsia"), font)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = color


def shade(cell, hex_color):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tc_pr.append(shd)


def cell_margins(table, top=60, bottom=60, left=100, right=100):
    tbl_pr = table._tbl.tblPr
    mar = OxmlElement("w:tblCellMar")
    for side, val in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:w"), str(val))
        el.set(qn("w:type"), "dxa")
        mar.append(el)
    tbl_pr.append(mar)


def bottom_rule(paragraph, color="C9A227", size="8"):
    p_pr = paragraph._p.get_or_add_pPr()
    border = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), size)
    bottom.set(qn("w:space"), "3")
    bottom.set(qn("w:color"), color)
    border.append(bottom)
    p_pr.append(border)


def page_setup(doc):
    section = doc.sections[0]
    section.page_height = Cm(29.7)
    section.page_width = Cm(21.0)
    section.top_margin = Cm(2.0)
    section.bottom_margin = Cm(1.9)
    section.left_margin = Cm(2.1)
    section.right_margin = Cm(2.1)

    normal = doc.styles["Normal"]
    normal.font.name = FONT
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = INK
    rpr = normal.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    rfonts.set(qn("w:eastAsia"), FONT)

    footer_p = section.footer.paragraphs[0]
    footer_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = footer_p.add_run("昕悅系統整合｜本文件僅供指定對象使用")
    set_run_font(run, 8, False, GRAY)


def cover(doc, kicker, title, meta):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(2)
    r = p.add_run(kicker)
    set_run_font(r, 9, True, GOLD)

    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(4)
    r = p.add_run(title)
    set_run_font(r, 21, True, BRAND)

    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(14)
    r = p.add_run(meta)
    set_run_font(r, 9, False, GRAY)
    bottom_rule(p)


def h1(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(12)
    p.paragraph_format.space_after = Pt(5)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, 13, True, BRAND)
    bottom_rule(p, "E6D3C2", "4")
    return p


def h2(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(9)
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, 11, True, INK)
    return p


def _rich_runs(p, text, size, color=INK, bold=False):
    """支援 **粗體** 與 `code`（code 只去掉反引號），避免 Markdown 符號直接印出。"""
    import re
    for part in re.split(r"(\*\*[^*]+\*\*)", str(text)):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            run = p.add_run(part[2:-2].replace("`", ""))
            set_run_font(run, size, True, color)
        else:
            run = p.add_run(part.replace("`", ""))
            set_run_font(run, size, bold, color)


def body(doc, text, bold_prefix=None, size=10.5, space_after=4, indent=0.0, keep_next=False):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.27
    if keep_next:
        p.paragraph_format.keep_with_next = True
    if indent:
        p.paragraph_format.left_indent = Cm(indent)
    if bold_prefix:
        r = p.add_run(bold_prefix)
        set_run_font(r, size, True, INK)
    _rich_runs(p, text, size, INK)
    return p


def bullet(doc, text, bold_prefix=None, size=10.5):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.75)
    p.paragraph_format.first_line_indent = Cm(-0.42)
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.line_spacing = 1.27
    mark = p.add_run("・ ")
    set_run_font(mark, size, True, GOLD)
    if bold_prefix:
        r = p.add_run(bold_prefix)
        set_run_font(r, size, True, INK)
    _rich_runs(p, text, size, INK)
    return p


def check_item(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.75)
    p.paragraph_format.first_line_indent = Cm(-0.55)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.line_spacing = 1.3
    box = p.add_run("☐  ")
    set_run_font(box, 11, False, GRAY)
    r = p.add_run(text)
    set_run_font(r, 10.5, False, INK)
    return p


def set_col_widths(table, widths):
    table.autofit = False
    tbl_pr = table._tbl.tblPr
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    tbl_pr.append(layout)
    for i, width in enumerate(widths):
        table.columns[i].width = Cm(width)
    for row in table.rows:
        for i, width in enumerate(widths):
            row.cells[i].width = Cm(width)


def make_table(doc, headers, rows, widths, header_fill="F4E9E2", font_size=9.5):
    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    cell_margins(table)

    hdr = table.rows[0].cells
    tr_pr = table.rows[0]._tr.get_or_add_trPr()
    tr_pr.append(OxmlElement("w:tblHeader"))
    for i, text in enumerate(headers):
        hdr[i].text = ""
        p = hdr[i].paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(text)
        set_run_font(r, font_size, True, BRAND)
        shade(hdr[i], header_fill)

    for row in rows:
        cells = table.add_row().cells
        for i, text in enumerate(row):
            cells[i].text = ""
            p = cells[i].paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.2
            _rich_runs(p, str(text), font_size, INK)

    for row in table.rows:
        for i, width in enumerate(widths):
            row.cells[i].width = Cm(width)
        tr_pr = row._tr.get_or_add_trPr()
        tr_pr.append(OxmlElement("w:cantSplit"))
    set_col_widths(table, widths)

    # 淡灰框線
    tbl_pr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "4")
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), "D9CBBF")
        borders.append(el)
    tbl_pr.append(borders)

    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)
    return table


def note_box(doc, lines, fill="FBF6EF", border="D9C08B"):
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    cell_margins(table, 120, 120, 160, 160)
    cell = table.rows[0].cells[0]
    cell.width = Cm(16.6)
    shade(cell, fill)
    cell.text = ""
    for idx, line in enumerate(lines):
        p = cell.paragraphs[0] if idx == 0 else cell.add_paragraph()
        p.paragraph_format.space_after = Pt(1)
        p.paragraph_format.line_spacing = 1.28
        _rich_runs(p, line, 9.5, INK)

    tr_pr = table.rows[0]._tr.get_or_add_trPr()
    tr_pr.append(OxmlElement("w:cantSplit"))

    tbl_pr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "6")
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), border)
        borders.append(el)
    tbl_pr.append(borders)
    set_col_widths(table, [16.6])

    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)


def signature_block(doc, rows):
    table = doc.add_table(rows=0, cols=2)
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    cell_margins(table, 90, 90, 40, 80)
    for label, value in rows:
        cells = table.add_row().cells
        cells[0].width = Cm(3.2)
        cells[1].width = Cm(12.5)
        r = cells[0].paragraphs[0].add_run(label)
        set_run_font(r, 10, True, INK)
        r = cells[1].paragraphs[0].add_run(value)
        set_run_font(r, 10, False, INK)
    set_col_widths(table, [3.4, 13.2])


# ------------------------------------------------------------------ 文件一：給店家

def build_merchant_doc(path):
    doc = Document()
    page_setup(doc)
    cover(
        doc,
        "外送平台整合說明",
        "讓平台訂單自動進系統：店家需要配合的事",
        "版本 1.0 ・ 2026-12-09 ・ 適用對象：門市負責人／店長 ・ 平台：Uber Eats、foodpanda",
    )

    note_box(doc, [
        "重點先講：這份文件請您做的只有三件事——確認帳號權限、向平台提出整合申請、把平台給的識別碼交給我們。",
        "您不需要提供任何登入密碼、信用卡或銀行資料。工程與資安由我方負責。",
    ])

    h1(doc, "一、需要您做的三件事")
    make_table(
        doc,
        ["#", "要做的事", "誰做", "時間"],
        [
            ["1", "確認您是 Uber 商家後台／foodpanda Partner Portal 的管理員", "店家", "10 分鐘"],
            ["2", "向平台業務提出「POS／系統整合」申請，並授權我方 App", "店家（我方提供信件與話術）", "Uber 4–8 週\nfoodpanda 1–3 週"],
            ["3", "把平台核發的識別碼交給我們（store_id、vendor_id 等）", "店家", "5 分鐘"],
        ],
        [1.0, 8.6, 4.4, 3.2],
    )

    h1(doc, "二、為什麼要由您出面，不是我們直接申請")
    body(doc, "平台把 API 權限綁在「與平台簽約的帳號」上，而店家才是平台的簽約客戶。")
    bullet(doc, "若由我方名義申請，平台仍會要求您逐一授權門市，手續沒有比較少。")
    bullet(doc, "由您具名申請，憑證所有權在您；日後換系統或停止合作，您在平台後台撤銷即可，不會被特定廠商綁住。")
    bullet(doc, "您原本的接單平板與 Uber Eats App 完全不受影響，API 只是「多一份資料」到您的系統。")

    h1(doc, "三、Uber Eats：實際流程")
    body(doc, "有商家帳號 ≠ 有 API 權限。", "先確認一件事：")
    body(doc, "商家後台可以看到菜單、訂單、報表，但 API 屬於另一個「整合夥伴」計畫，必須另外申請。這就是為什麼原本就在用 Uber Eats，還是要走一次流程。")
    body(doc, "步驟：", keep_next=True)
    bullet(doc, "登入 merchants.ubereats.com，確認門市資料與聯絡窗口是你的 Email。", "① ")
    bullet(doc, "寫信給您的 Uber Eats 商家業務（或客服轉業務），說明：我們要與自建 POS 整合，需要 Marketplace API 與 store_id。把本文件與我方申請信一起附上。", "② ")
    bullet(doc, "Uber 會寄 NDA／API 合約給您簽（簽約主體是店家，不是我方）。", "③ ")
    bullet(doc, "開通後，Uber 會請您在後台把門市「授權」給指定的 App；這個動作不需要交出密碼。", "④ ")
    bullet(doc, "把 store_id 交給我們。", "⑤ ")
    note_box(doc, [
        "實務提醒：Uber 對單店自建整合審核較嚴，有時會請您改找「已認證的 POS 廠商」。",
        "若業務這樣回覆，請把信件轉給我們，我們會改走認證夥伴或中間商方案，不會讓您卡住。",
    ])

    h1(doc, "四、foodpanda：實際流程")
    bullet(doc, "確認您有 Partner Portal 帳號（沒有請找您的 Account Manager 開通）。", "① ")
    bullet(doc, "請 Account Manager 開通「Shops Integrations Plugin」。", "② ")
    bullet(doc, "在 Partner Portal → Secret Management 產生一組 client_id / client_secret。", "③ ")
    bullet(doc, "在 Webhook Settings 貼上我方網址，Authentication 選 HMAC，產生簽章密鑰（只顯示一次，請立刻複製）。", "④ ")
    bullet(doc, "把 vendor id、chain id（Partner Portal 網址上的 UUID）、client_id／secret、簽章密鑰交給我們。", "⑤ ")
    body(doc, "foodpanda 的憑證本來就開在店家後台，這條路通常比 Uber 快。")

    h1(doc, "五、您完全不需要提供")
    make_table(
        doc,
        ["不需要給", "原因"],
        [
            ["Uber Eats／foodpanda 登入帳號密碼", "平台用「授權 App」機制，不需要密碼"],
            ["信用卡、銀行帳戶、撥款資料", "我們不代收款、不動金流"],
            ["客人姓名、電話、地址", "API 只回傳該門市訂單所需欄位，直接用於出單"],
            ["平台後台最高權限", "只要能開通整合與複製憑證即可"],
        ],
        [7.2, 9.4],
    )

    h1(doc, "六、我們怎麼保護這些資料")
    bullet(doc, "金鑰只存在 Cloudflare Secrets（加密儲存），不寫進網站、不進資料庫、不出現在前端畫面。")
    bullet(doc, "平台每次推播都會驗簽（Uber：X-Uber-Signature；foodpanda：X-DH-Signature），簽章錯誤一律拒絕。")
    bullet(doc, "只處理：新訂單、取消、接單／拒單、開關店；不代收款、不擅自改菜單價格。")
    bullet(doc, "您可隨時在平台後台撤銷授權，撤銷後我方立即失效。")

    h1(doc, "七、費用與時程")
    make_table(
        doc,
        ["項目", "金額／時間", "備註"],
        [
            ["平台 API 費用", "以平台合約為準", "多數情況不另收 API 使用費"],
            ["系統整合費", "＿＿＿＿＿＿", "一次性"],
            ["月維護費", "＿＿＿＿＿＿", "選填"],
            ["預估時程", "平台核准後 ＿＿ 個工作天", "不含平台審核時間"],
        ],
        [5.0, 6.6, 5.0],
    )

    h1(doc, "八、授權書（回覆這段文字即可）")
    note_box(doc, [
        "本人＿＿＿＿＿＿，為「＿＿＿＿＿＿」（統一編號：＿＿＿＿＿＿）之負責人／授權代表，",
        "同意授權＿＿＿＿＿＿（開發商）於＿＿＿＿＿＿（系統名稱）中使用本門市之",
        "Uber Eats／foodpanda 訂單資料，用途僅限：訂單接收、接單狀態回寫、營業報表。",
        "授權期間自平台開通日起，本人得隨時以書面終止。",
        "本人了解平台 API 條款由本門市與平台簽署，開發商僅受託執行技術整合。",
    ], fill="FDFBF7", border="D9C08B")
    signature_block(doc, [
        ("簽署人", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("職稱", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("日期", "＿＿＿＿年＿＿月＿＿日"),
        ("聯絡 Email", "＿＿＿＿＿＿＿＿＿＿＿＿"),
    ])

    h1(doc, "九、常見問題")
    h2(doc, "Q1：會不會影響原本的平板接單？")
    body(doc, "不會。平板與 Uber Eats App 照常使用；API 只是把同一張單再多送一份到您的系統，兩邊可以並行。", indent=0.6)
    h2(doc, "Q2：憑證所有權是誰的？")
    body(doc, "是您的。憑證開在您的平台帳號下，我們只是代為設定；您隨時可以撤銷或更換。", indent=0.6)
    h2(doc, "Q3：之後如果換系統廠商怎麼辦？")
    body(doc, "在平台後台撤銷授權即可；資料不會留在舊系統手中。", indent=0.6)
    h2(doc, "Q4：為什麼 Uber 要這麼久？")
    body(doc, "Uber 要求簽 NDA、API 合約，並通過上線前的品質審核（訂單注入成功率 99%）。foodpanda 走後台開通，通常快很多。", indent=0.6)

    h1(doc, "十、接下來")
    body(doc, "1. 您確認第一節的三件事，並回覆下方的授權文字（Email 即可）。")
    body(doc, "2. 我方在 2 個工作天內寄出「已填好店家資料」的平台申請信，您只要轉寄給您的業務。")
    body(doc, "3. 平台核准後，我方先進 Sandbox 測試，確認金額、品項、接單都正確，才切換正式環境。")
    note_box(doc, [
        "我方聯絡窗口：＿＿＿＿＿＿　電話：＿＿＿＿＿＿　Email：＿＿＿＿＿＿",
        "任何一步卡住，直接把平台回信轉給我們，不需要您自己判斷。",
    ])

    doc.save(path)
    return path


# ------------------------------------------------------------------ 文件二：給平台業務

def build_partner_doc(path):
    doc = Document()
    page_setup(doc)
    cover(
        doc,
        "API 整合申請",
        "外送平台訂單整合申請書",
        "受店家委託之系統開發商 ・ 2026-12-09 ・ 含 Uber Eats 與 foodpanda 兩版（中／英）",
    )

    note_box(doc, [
        "使用說明：本文件可直接寄給平台業務。請先填妥第 0 節的空白欄位，並依平台刪除不需要的段落。",
        "附件一為店家授權書；若平台要求，可一併附上公司登記與統編資料。",
    ])

    h1(doc, "0. 申請資料（請先填寫）")
    make_table(
        doc,
        ["項目", "內容"],
        [
            ["門市名稱", "＿＿＿＿＿＿＿＿＿＿＿＿"],
            ["統一編號", "＿＿＿＿＿＿＿＿＿＿＿＿"],
            ["門市地址", "＿＿＿＿＿＿＿＿＿＿＿＿"],
            ["平台商家帳號 Email", "＿＿＿＿＿＿＿＿＿＿＿＿"],
            ["現有 store_id／vendor id（若已知）", "＿＿＿＿＿＿＿＿＿＿＿＿"],
            ["開發商名稱／統編", "＿＿＿＿＿＿＿＿＿＿＿＿"],
            ["技術聯絡人／電話／Email", "＿＿＿＿＿＿＿＿＿＿＿＿"],
        ],
        [6.4, 10.2],
    )

    h1(doc, "1. Uber Eats（中文）")
    body(doc, "主旨：申請 Uber Eats Marketplace API 整合（單店 POS，受店家委託）", bold_prefix="")
    body(doc, "您好：")
    body(doc, "我們是「＿＿＿＿＿＿」（統編：＿＿＿＿＿＿），受「＿＿＿＿＿＿」（統編：＿＿＿＿＿＿，Uber 商家帳號：＿＿＿＿＿＿）委託，開發其 POS／點餐系統。店家已同意並出具授權書（附件一），授權我方以官方 API 接收該門市訂單。")
    body(doc, "申請範圍：", bold_prefix="")
    bullet(doc, "Marketplace API：Store（門市狀態）、Menu（菜單同步，選配）、Order（訂單接收與接單／拒單）")
    bullet(doc, "Webhook：orders.notification、orders.cancel／orders.failure、orders.release")
    bullet(doc, "OAuth 2.0 client credentials，access token 自動更新")
    body(doc, "我方技術環境：Cloudflare Workers（HTTPS webhook、HMAC 驗簽）、Firestore、可配合 sandbox 驗證與上線 QA。")
    body(doc, "懇請協助：", bold_prefix="")
    bullet(doc, "開通整合夥伴／Sandbox 權限，並提供測試門市與測試訂單流程")
    bullet(doc, "提供該門市之 store_id，以及「門市授權 App（store provisioning）」的操作步驟")
    bullet(doc, "提供 NDA／API 合約與送審文件清單")
    bullet(doc, "告知目前適用的 API 版本與上線前品質要求")
    body(doc, "若單店自建整合不符合貴平台政策，也請不吝告知建議的認證 POS 夥伴名單，我們會與店家討論替代方案。")
    body(doc, "感謝協助，期待回覆。")
    signature_block(doc, [
        ("申請人", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("職稱／公司", "＿＿＿＿＿＿＿＿＿＿＿＿"),
        ("日期", "＿＿＿＿年＿＿月＿＿日"),
    ])

    h1(doc, "2. Uber Eats (English)")
    body(doc, "Subject: Request for Uber Eats Marketplace API integration — single-store POS (merchant-authorized)")
    body(doc, "Dear Uber Eats Partner Team,")
    body(doc, "We are [Developer Company] (Tax ID: [____]), engaged by [Merchant Name] (Tax ID: [____], Uber merchant account: [____]) to build its POS/ordering system. The merchant has authorized us in writing (Attachment 1) to integrate with its Uber Eats store through the official API.")
    body(doc, "Requested scope:", bold_prefix="")
    bullet(doc, "Marketplace API: Store (status), Menu (optional), Order (receive, accept/deny, cancel)")
    bullet(doc, "Webhooks: orders.notification, orders.cancel/failure, orders.release")
    bullet(doc, "OAuth 2.0 client credentials with automatic token refresh")
    body(doc, "Our stack: Cloudflare Workers (HTTPS webhook with HMAC verification) and Firestore. We can complete sandbox validation and the go-live QA process.")
    body(doc, "We would appreciate your help with:", bold_prefix="")
    bullet(doc, "Partner/sandbox access and a test store")
    bullet(doc, "The store_id for this location, plus the store provisioning steps (merchant grants our client ID access)")
    bullet(doc, "The NDA/API agreement and the review checklist")
    bullet(doc, "The current API version and go-live quality requirements")
    body(doc, "If single-store integrations are not eligible under your program, please advise the recommended certified POS partners so we can discuss alternatives with the merchant.")
    body(doc, "Thank you for your time.")

    h1(doc, "3. foodpanda（中文）")
    body(doc, "主旨：申請開通 Partner Portal 整合權限與 Partner API（單店 POS）")
    body(doc, "您好：")
    body(doc, "我們是「＿＿＿＿＿＿」（統編：＿＿＿＿＿＿），受「＿＿＿＿＿＿」（統編：＿＿＿＿＿＿，foodpanda 門市：＿＿＿＿＿＿）委託開發其 POS／點餐系統。店家已同意並出具授權書（附件一）。")
    body(doc, "申請項目：", bold_prefix="")
    bullet(doc, "開通 Partner Portal 的 Shops Integrations Plugin")
    bullet(doc, "Secret Management：產生 client_id / client_secret")
    bullet(doc, "Webhook：設定我方 HTTPS 端點，Authentication 使用 HMAC（X-DH-Signature）")
    bullet(doc, "Partner API：接收 RECEIVED 訂單、回報 READY_FOR_PICKUP、接收取消事件")
    bullet(doc, "Integration type：平台配送（Pelican Picking）；若需店家自送，請告知 Partner Picking 差異")
    body(doc, "另請提供：chain id、門市 vendor id、Sandbox 環境與測試流程。")
    body(doc, "我方技術環境：Cloudflare Workers、Firestore，已完成 HMAC 驗簽與 OAuth token 自動更新，可直接進 Sandbox 驗證。")

    h1(doc, "4. foodpanda (English)")
    body(doc, "Subject: Request for Partner Portal integrations access and Partner API (single-store POS)")
    body(doc, "Dear foodpanda Partner Team,")
    body(doc, "We are [Developer Company] (Tax ID: [____]), engaged by [Merchant Name] (Tax ID: [____], foodpanda store: [____]) to build its POS/ordering system. The merchant has authorized us in writing (Attachment 1).")
    body(doc, "We would like to request:", bold_prefix="")
    bullet(doc, "Access to the Shops Integrations Plugin in Partner Portal")
    bullet(doc, "Client credentials generated via Secret Management")
    bullet(doc, "Webhook configuration with HMAC authentication (X-DH-Signature)")
    bullet(doc, "Partner API access: receive RECEIVED orders, report READY_FOR_PICKUP, handle cancellations")
    bullet(doc, "Integration type: platform delivery (Pelican Picking)")
    body(doc, "Please also share the chain ID, store vendor ID, sandbox environment and testing steps.")
    body(doc, "Our stack: Cloudflare Workers and Firestore, with HMAC verification and automatic OAuth token refresh already implemented.")

    h1(doc, "附件一：店家授權書")
    note_box(doc, [
        "本人＿＿＿＿＿＿，為「＿＿＿＿＿＿」（統一編號：＿＿＿＿＿＿）之負責人／授權代表，",
        "同意授權＿＿＿＿＿＿（開發商）於＿＿＿＿＿＿（系統名稱）中使用本門市之",
        "Uber Eats／foodpanda 訂單資料，用途僅限：訂單接收、接單狀態回寫、營業報表。",
        "授權期間自平台開通日起，本人得隨時以書面終止。",
        "本人了解平台 API 條款由本門市與平台簽署，開發商僅受託執行技術整合。",
    ])

    h1(doc, "附件二：送出前檢核")
    check_item(doc, "第 0 節資料已填妥（門市名稱、統編、平台帳號 Email）")
    check_item(doc, "已附上店家授權書（簽名或 Email 同意截圖）")
    check_item(doc, "已確認店家是該門市的管理員帳號")
    check_item(doc, "Uber：已確認要申請的 API 範圍與 sandbox 需求")
    check_item(doc, "foodpanda：已確認 Partner Portal 帳號存在、Integration type 選擇正確")
    check_item(doc, "已留下技術聯絡人與可收信的 Email")

    doc.save(path)
    return path


if __name__ == "__main__":
    import sys

    out_dir = sys.argv[1] if len(sys.argv) > 1 else "."
    build_merchant_doc(f"{out_dir}/外送平台整合_店家授權說明.docx")
    build_partner_doc(f"{out_dir}/外送平台整合_平台業務申請信.docx")
    print("done")
