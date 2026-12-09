# -*- coding: utf-8 -*-
"""一次性調整：把手動分頁改成 page_h1，並移除步驟 7 前的分頁。"""

import io

path = "tools/make_uber_direct_beginner_doc.py"
s = io.open(path, encoding="utf-8").read()

pairs = [
    ("步驟 1：登入 direct.uber.com", True),
    ("步驟 2：建立組織資料", True),
    ("步驟 4：綁定信用卡", True),
    ("步驟 5：拿三組號碼", True),
    ("步驟 6：建立 Webhook（最重要的一步）", True),
    ("步驟 7：把 6 個值交給我們", False),
    ("卡住怎麼辦（對照表）", True),
    ("一頁檢查表", True),
]

for title, as_page in pairs:
    old = f'    doc.add_page_break()\n    h1(doc, "{title}")'
    new = f'    page_h1(doc, "{title}")' if as_page else f'    h1(doc, "{title}")'
    if old not in s:
        print("MISS:", title)
    s = s.replace(old, new)

io.open(path, "w", encoding="utf-8").write(s)
print("patched")
