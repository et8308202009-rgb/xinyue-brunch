# 設定正式站（Firebase）：建專案、建 Firestore、部署規則、寫入 config.js
# 需要你做的只有：登入 Google、在 Console 按「啟用匿名登入」、複製網頁設定。

$ErrorActionPreference = "Stop"
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$live = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Split-Path -Parent $live
Set-Location $repo

function Step($m) { Write-Host "`n=== $m ===" -ForegroundColor Cyan }
function Fail($m) { Write-Host "`n❌ $m" -ForegroundColor Red; Read-Host "按 Enter 結束"; exit 1 }

$fb = "firebase.cmd"
if (-not (Get-Command $fb -ErrorAction SilentlyContinue)) { $fb = "firebase" }
if (-not (Get-Command $fb -ErrorAction SilentlyContinue)) { Fail "找不到 Firebase CLI，請先執行：npm i -g firebase-tools" }

Step "1/6 檢查 Firebase 登入"
& $fb projects:list 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "需要重新登入（會開瀏覽器）…" -ForegroundColor Yellow
    & $fb login --reauth
    if ($LASTEXITCODE -ne 0) { Fail "登入失敗" }
}

Step "2/6 建立專案"
$projectId = Read-Host "輸入新的專案 ID（小寫英數與減號，例：xinyue-live-2026）"
if ($projectId -notmatch '^[a-z][a-z0-9-]{4,28}[a-z0-9]$') { Fail "專案 ID 格式不對" }

Write-Host "建立中：$projectId"
& $fb projects:create $projectId --display-name "昕悅早午餐" 2>&1 | Out-Host
if ($LASTEXITCODE -ne 0) {
    Write-Host "（可能已存在，繼續嘗試後續步驟）" -ForegroundColor Yellow
}

Step "3/6 建立 Firestore（asia-east1）"
& $fb firestore:databases:create "(default)" --location asia-east1 --project $projectId 2>&1 | Out-Host
if ($LASTEXITCODE -ne 0) {
    Write-Host "（資料庫可能已存在，繼續）" -ForegroundColor Yellow
}

Step "4/6 部署 Firestore 安全規則"
& $fb deploy --only firestore:rules --project $projectId 2>&1 | Out-Host

Step "5/6 啟用匿名登入（需要你按一下）"
$authUrl = "https://console.firebase.google.com/project/$projectId/authentication/providers"
Write-Host "已開啟瀏覽器，請按「開始使用」→ 啟用「匿名」。" -ForegroundColor Yellow
Start-Process $authUrl
Read-Host "啟用完成後，按 Enter 繼續"

Step "6/6 取得網頁設定"
$settingsUrl = "https://console.firebase.google.com/project/$projectId/settings/general"
Write-Host "已開啟專案設定。請：新增應用程式 → 網頁 → 註冊 → 複製 firebaseConfig 整段。" -ForegroundColor Yellow
Start-Process $settingsUrl
Read-Host "複製好之後，直接按 Enter（我會從剪貼簿讀取）"

$clip = ""
try { $clip = Get-Clipboard -Raw } catch {}
if (-not $clip -or $clip -notmatch "apiKey") {
    $clip = Read-Host "讀不到剪貼簿，請貼上 firebaseConfig 內容"
}
if ($clip -notmatch "apiKey") { Fail "沒有抓到設定內容" }

function Pick($text, $key) {
    if ($text -match "(?m)$key\s*:\s*[`"']([^`"']+)[`"']") { return $Matches[1] }
    return ""
}

$cfg = @{
    apiKey = Pick $clip "apiKey"
    authDomain = Pick $clip "authDomain"
    projectId = Pick $clip "projectId"
    storageBucket = Pick $clip "storageBucket"
    messagingSenderId = Pick $clip "messagingSenderId"
    appId = Pick $clip "appId"
}
if (-not $cfg.apiKey -or -not $cfg.projectId) { Fail "apiKey 或 projectId 解析失敗，請手動貼進 config.js" }

$configText = @"
/* 昕悅早午餐：正式站 Firebase 設定（由設定腳本產生） */
window.__APP_CONFIG__ = {
  apiKey: "$($cfg.apiKey)",
  authDomain: "$($cfg.authDomain)",
  projectId: "$($cfg.projectId)",
  storageBucket: "$($cfg.storageBucket)",
  messagingSenderId: "$($cfg.messagingSenderId)",
  appId: "$($cfg.appId)",

  storeId: "xinyue-brunch",
  dataAppId: "xinyue-brunch-prod"
};
"@
[IO.File]::WriteAllText((Join-Path $live "config.js"), $configText, (New-Object Text.UTF8Encoding($false)))
[IO.File]::WriteAllText((Join-Path $live ".project-id"), $projectId, (New-Object Text.UTF8Encoding($false)))

# 把 Worker 設定裡的專案 ID 換掉
foreach ($t in @("integration-worker\wrangler.live.toml", "dispatch-worker\wrangler.live.toml")) {
    $p = Join-Path $repo $t
    if (Test-Path $p) {
        $txt = [IO.File]::ReadAllText($p)
        $txt = $txt -replace "__PROJECT_ID__", $projectId
        [IO.File]::WriteAllText($p, $txt, (New-Object Text.UTF8Encoding($false)))
    }
}

Write-Host "`n✅ 完成：config.js 已寫入，Worker 設定的 PROJECT_ID = $projectId" -ForegroundColor Green
Write-Host "下一步：雙擊「部署Worker.bat」部署兩支正式站 Worker。" -ForegroundColor Yellow
Read-Host "按 Enter 結束"
