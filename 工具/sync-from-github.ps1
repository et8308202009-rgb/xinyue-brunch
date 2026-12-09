param(
    [switch]$Backup = $true,
    [switch]$Quiet
)

# ---------------------------------------------------------------------------
#  兩台電腦同步工具：把本機拉到 GitHub 最新版本
#  - 先備份關鍵檔案到桌面（可關閉：-Backup:$false）
#  - 有未提交的修改時會先警告並列出來（不會直接蓋掉）
#  - 然後 git pull --rebase，最後顯示版本與差異
# ---------------------------------------------------------------------------

$ErrorActionPreference = 'Stop'
$ws = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $ws '.git'))) { $ws = 'C:\Users\User\Desktop\昕悅' }

function Say($m) { if (-not $Quiet) { Write-Host $m } }

Say "=== 同步：$ws ==="

# 1) 檢查
Say "`n[1/4] 檢查本機狀態"
$branch = (git -C $ws rev-parse --abbrev-ref HEAD).Trim()
Say "  分支：$branch"
$dirty = git -C $ws status --porcelain | Where-Object { $_ -notmatch '^\?\?' }
if ($dirty) {
    Say "  ⚠ 有未提交的修改："
    $dirty | Select-Object -First 15 | ForEach-Object { Say "    $_" }
    Say ""
    Say "  這些修改如果直接同步會被覆蓋。"
    Say "  請先選擇："
    Say "    1) 執行 git add -A; git commit -m '本機修改' 後再同步"
    Say "    2) 執行 git stash（暫時收起，之後 git stash pop）"
    Say "    3) 確定不要了：git reset --hard"
    throw "已中止：請先處理未提交的修改"
}

# 2) 備份
Say "`n[2/4] 備份關鍵檔案"
if ($Backup) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmm'
    $bk = "C:\Users\User\Desktop\昕悅_backup_$stamp"
    New-Item -ItemType Directory -Force -Path $bk | Out-Null
    foreach ($f in @('xinyue\index.html', 'index.html', 'pricing.html', 'compare.html', 'features.html')) {
        $p = Join-Path $ws $f
        if (Test-Path $p) {
            $dest = Join-Path $bk $f
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
            Copy-Item $p $dest -Force
        }
    }
    Say "  -> $bk"
} else {
    Say "  （已跳過）"
}

# 3) 同步
Say "`n[3/4] 從 GitHub 拉取"
$before = (git -C $ws rev-parse --short HEAD).Trim()
git -C $ws fetch origin 2>&1 | Out-Null
$behind = (git -C $ws rev-list --count "HEAD..origin/main").Trim()
$ahead  = (git -C $ws rev-list --count "origin/main..HEAD").Trim()
Say "  落後 $behind 個 commit、傾前 $ahead 個 commit"

if ($behind -eq '0') {
    Say "  已是最新，不需要同步。"
} else {
    if ($ahead -ne '0') {
        Say "  本機有未推送的 commit，改用 rebase 疊上去"
        git -C $ws pull --rebase origin main 2>&1 | Select-Object -Last 3 | ForEach-Object { Say "    $_" }
    } else {
        git -C $ws reset --hard origin/main 2>&1 | Select-Object -Last 1 | ForEach-Object { Say "    $_" }
    }
}

# 4) 結果
Say "`n[4/4] 結果"
$after = (git -C $ws rev-parse --short HEAD).Trim()
Say "  HEAD：$before -> $after"
git -C $ws log --oneline -3 | ForEach-Object { Say "    $_" }

$shop = Join-Path $ws 'xinyue\index.html'
if (Test-Path $shop) {
    $txt = [System.IO.File]::ReadAllText($shop, [System.Text.Encoding]::UTF8)
    $ver = [regex]::Matches($txt, 'v\d+\.\d+\.\d+') | ForEach-Object { $_.Value } | Select-Object -Unique
    Say ("`n  點餐系統：xinyue\index.html  {0:N0} bytes  版本 {1}" -f (Get-Item $shop).Length, ($ver -join ', '))
}
$promo = Join-Path $ws 'index.html'
if (Test-Path $promo) {
    Say ("  推廣網站：index.html        {0:N0} bytes" -f (Get-Item $promo).Length)
}

Say "`n=== 同步完成 ==="
