/* 創峰推廣頁：右側浮動聯絡面板（LINE／電話／Email） */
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
        '<a class="cf-dock-btn cf-dock-line" href="' + LINE_URL + '" target="_blank" rel="noopener" aria-label="加入創峰官方 LINE" aria-expanded="false">LINE',
        '  <span class="cf-dock-tip">加官方 LINE</span>',
        '</a>',
        '<a class="cf-dock-btn cf-dock-call" href="' + PHONE_TEL + '" aria-label="電話 ' + PHONE_DISPLAY + '">📞',
        '  <span class="cf-dock-tip">' + PHONE_DISPLAY + '</span>',
        '</a>',
        '<a class="cf-dock-btn cf-dock-mail" href="mailto:' + MAIL + '" aria-label="寄 Email 給創峰">📧',
        '  <span class="cf-dock-tip">' + MAIL + '</span>',
        '</a>',
        '<div class="cf-dock-panel" role="dialog" aria-label="加入創峰官方 LINE">',
        '  <div class="cf-dock-head"><span>加入創峰官方 LINE</span>',
        '    <button type="button" class="cf-dock-close" aria-label="關閉">✕</button>',
        '  </div>',
        '  <p class="cf-dock-note">掃描 QR Code，或按下方按鈕直接加好友。開店、報價、串接問題都可以直接問。</p>',
        '  <img class="cf-dock-qr" src="assets/line-qr.png" alt="創峰官方 LINE QR Code" width="320" height="320" loading="lazy">',
        '  <a class="cf-dock-cta" href="' + LINE_URL + '" target="_blank" rel="noopener">📲 用手機加好友</a>',
        '  <div class="cf-dock-split"></div>',
        '  <a class="cf-dock-row" href="' + PHONE_TEL + '">📞 ' + PHONE_DISPLAY + '</a>',
        '  <a class="cf-dock-row" href="mailto:' + MAIL + '">📧 ' + MAIL + '</a>',
        '</div>'
    ].join('');

    document.body.appendChild(dock);

    var lineBtn = dock.querySelector('.cf-dock-line');
    var closeBtn = dock.querySelector('.cf-dock-close');
    var canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    var hoverTimer = null;

    function openPanel() {
        window.clearTimeout(hoverTimer);
        dock.classList.add('open');
        lineBtn.setAttribute('aria-expanded', 'true');
    }

    function closePanel() {
        dock.classList.remove('open');
        lineBtn.setAttribute('aria-expanded', 'false');
    }

    if (canHover) {
        dock.addEventListener('mouseenter', openPanel);
        dock.addEventListener('mouseleave', function () {
            hoverTimer = window.setTimeout(closePanel, 300);
        });
        dock.addEventListener('focusin', openPanel);
        dock.addEventListener('focusout', function (event) {
            if (!dock.contains(event.relatedTarget)) closePanel();
        });
    } else {
        // 觸控裝置：先展開面板（可掃碼／看電話），再從面板按鈕開啟 LINE
        lineBtn.addEventListener('click', function (event) {
            event.preventDefault();
            if (dock.classList.contains('open')) {
                closePanel();
            } else {
                openPanel();
            }
        });
    }

    closeBtn.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        closePanel();
    });

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') closePanel();
    });

    document.addEventListener('click', function (event) {
        if (!canHover && dock.classList.contains('open') && !dock.contains(event.target)) closePanel();
    });

    // 方便預覽：任何頁面加上 ?dock=open 會自動展開面板
    if (/[?&]dock=open\b/.test(window.location.search)) {
        window.setTimeout(openPanel, 400);
    }
})();
