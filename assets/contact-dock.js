/* 創峰推廣頁：右側浮動聯絡按鈕（LINE／電話／Email）
   桌機：滑到哪一顆就只顯示那一顆的卡片（CSS :hover 控制）
   手機：點 LINE 直接開 LINE、點電話直接撥號、點 Email 直接開信 */
(function () {
    if (document.getElementById('cf-dock')) return;

    var LINE_URL = 'https://lin.ee/SF8Ovts';
    var PHONE_DISPLAY = '0909-494-143';
    var PHONE_TEL = 'tel:0909494143';
    var MAIL = 'service@chuangfeng.live';

    var dock = document.createElement('div');
    dock.id = 'cf-dock';
    dock.className = 'cf-dock';
    dock.setAttribute('aria-label', '聯絡創峰');

    dock.innerHTML = [
        '<div class="cf-dock-item" data-dock="line">',
        '  <a class="cf-dock-btn cf-dock-line" href="' + LINE_URL + '" target="_blank" rel="noopener" aria-label="加入創峰官方 LINE">',
        '    <img src="assets/line-icon.png" alt="LINE" width="52" height="52">',
        '  </a>',
        '  <div class="cf-dock-pop cf-pop-line" role="dialog" aria-label="加入創峰官方 LINE">',
        '    <div class="cf-pop-title">加入官方 LINE</div>',
        '    <p class="cf-pop-note">用手機掃 QR Code，或按下方按鈕直接加好友。</p>',
        '    <img class="cf-dock-qr" src="assets/line-qr.png" alt="創峰官方 LINE QR Code" width="320" height="320" loading="lazy">',
        '    <a class="cf-dock-cta" href="' + LINE_URL + '" target="_blank" rel="noopener">📲 用手機加好友</a>',
        '  </div>',
        '</div>',
        '<div class="cf-dock-item" data-dock="phone">',
        '  <a class="cf-dock-btn cf-dock-call" href="' + PHONE_TEL + '" aria-label="電話 ' + PHONE_DISPLAY + '">📞</a>',
        '  <div class="cf-dock-pop cf-pop-phone" role="dialog" aria-label="電話聯絡">',
        '    <div class="cf-pop-title">電話聯絡</div>',
        '    <a class="cf-pop-big" href="' + PHONE_TEL + '">' + PHONE_DISPLAY + '</a>',
        '    <p class="cf-pop-hint">週一至週六 09:00–20:00，點號碼直接撥號。</p>',
        '  </div>',
        '</div>',
        '<div class="cf-dock-item" data-dock="mail">',
        '  <a class="cf-dock-btn cf-dock-mail" href="mailto:' + MAIL + '" aria-label="寄 Email 給創峰">📧</a>',
        '  <div class="cf-dock-pop cf-pop-mail" role="dialog" aria-label="Email 聯絡">',
        '    <div class="cf-pop-title">Email</div>',
        '    <a class="cf-pop-big" href="mailto:' + MAIL + '">' + MAIL + '</a>',
        '    <p class="cf-pop-hint">適合傳菜單、設備照片或需求說明，點信箱直接開信。</p>',
        '  </div>',
        '</div>'
    ].join('');

    document.body.appendChild(dock);

    // 方便預覽：任一頁加 ?dock=line / ?dock=phone / ?dock=mail 會固定展開那一張卡片
    var match = window.location.search.match(/[?&]dock=(line|phone|mail)\b/);
    if (match) {
        var target = dock.querySelector('[data-dock="' + match[1] + '"]');
        if (target) target.classList.add('open');
    }
})();
