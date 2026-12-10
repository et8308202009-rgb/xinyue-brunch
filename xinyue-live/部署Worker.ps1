# 部署正式站兩支 Worker（Cloudflare）
# 需要你做的只有：登入 Cloudflare、貼上金鑰（可留空）。

$ErrorActionPreference = "Stop"
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$live = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Split-Path -Parent $live
Set-Location $repo

function Step($m) { Write-Host "`n=== $m ===" -ForegroundColor Cyan }
function Fail($m) { Write-Host "`n❌ $m" -ForegroundColor Red; Read-Host "按 Enter 結束"; exit 1 }

$wr = "wrangler.cmd"
if (-not (Get-Command $wr -ErrorAction SilentlyContinue)) { $wr = "wrangler" }
if (-not (Get-Command $wr -ErrorAction SilentlyContinue)) { Fail "找不到 wrangler，請先執行：npm i -g wrangler" }

$projectId = ""
$idFile = Join-Path $live ".project-id"
if (Test-Path $idFile) { $projectId = ([IO.File]::ReadAllText($idFile)).Trim() }
if (-not $projectId) { $projectId = Read-Host "輸入 Firebase 專案 ID（例：xinyue-live-2026）" }
if (-not $projectId) { Fail "需要專案 ID" }

Step "1/5 登入 Cloudflare（會開瀏覽器）"
& $wr login
if ($LASTEXITCODE -ne 0) { Fail "登入失敗" }

Step "2/5 建立 KV（店家金鑰儲存）"
$dispatchToml = Join-Path $repo "dispatch-worker\wrangler.live.toml"
$txt = [IO.File]::ReadAllText($dispatchToml)
$kvId = ""
if ($txt -match '__KV_ID__') {
    Push-Location (Join-Path $repo "dispatch-worker")
    $out = & $wr kv namespace create STORE_KEYS -c wrangler.live.toml 2>&1 | Out-String
    Pop-Location
    Write-Host $out
    if ($out -match 'id\s*=\s*"([^"]+)"') {
        $kvId = $Matches[1]
    } else {
        $kvId = Read-Host "請貼上 KV namespace id"
    }
    $txt = $txt -replace "__KV_ID__", $kvId
    [IO.File]::WriteAllText($dispatchToml, $txt, (New-Object Text.UTF8Encoding($false)))
} else {
    if ($txt -match 'id\s*=\s*"([^"]+)"') { $kvId = $Matches[1] }
}
Write-Host "KV id = $kvId"

Step "3/5 確認設定"
foreach ($t in @("integration-worker\wrangler.live.toml", "dispatch-worker\wrangler.live.toml")) {
    $p = Join-Path $repo $t
    $c = [IO.File]::ReadAllText($p)
    $c = $c -replace "__PROJECT_ID__", $projectId
    [IO.File]::WriteAllText($p, $c, (New-Object Text.UTF8Encoding($false)))
    if ($c -match '__') { Write-Host "⚠ $t 還有未填的 placeholder" -ForegroundColor Yellow }
}

Step "4/5 部署 Integration Worker"
Push-Location (Join-Path $repo "integration-worker")
& $wr deploy -c wrangler.live.toml
$ok1 = ($LASTEXITCODE -eq 0)
Pop-Location

Step "5/5 部署 Dispatch Worker"
Push-Location (Join-Path $repo "dispatch-worker")
& $wr deploy -c wrangler.live.toml
$ok2 = ($LASTEXITCODE -eq 0)
Pop-Location

if (-not $ok1 -or -not $ok2) { Fail "有 Worker 部署失敗，請看上面訊息" }

Write-Host "`n✅ 兩支 Worker 已部署" -ForegroundColor Green
Write-Host "`n接下來設定 Secrets（可留空，之後再補）：" -ForegroundColor Yellow
Write-Host "  FIREBASE_API_KEY 一定要設，否則付款／貨態無法寫回資料庫。"

$firebaseKey = Read-Host "FIREBASE_API_KEY（留空跳過）"
if ($firebaseKey) {
    Push-Location (Join-Path $repo "integration-worker")
    $firebaseKey | & $wr secret put FIREBASE_API_KEY -c wrangler.live.toml
    Pop-Location
    Push-Location (Join-Path $repo "dispatch-worker")
    $firebaseKey | & $wr secret put FIREBASE_API_KEY -c wrangler.live.toml
    Pop-Location
    Write-Host "已設定 FIREBASE_API_KEY" -ForegroundColor Green
}

Write-Host "`n其他金鑰（綠界／藍新／LINE Pay／平台／派車）用下列指令補：" -ForegroundColor Yellow
Write-Host "  cd integration-worker"
Write-Host "  wrangler secret put ECPAY_MERCHANT_ID -c wrangler.live.toml"
Write-Host "  ...（完整清單見 wrangler.live.toml 註解）"
Write-Host "`n別忘了把兩支 Worker 網址填進後台的「整合伺服器」與「叫司機伺服器」。"
Read-Host "按 Enter 結束"
