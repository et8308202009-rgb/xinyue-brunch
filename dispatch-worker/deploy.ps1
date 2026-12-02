# 昕悅／創峰 派車 Worker - 一鍵部署腳本
# 用法：
#   1. 在 PowerShell 執行： powershell -ExecutionPolicy Bypass -File .\deploy.ps1
#   2. 第一次會開瀏覽器請你登入 Cloudflare（只有這步需要你）
#   3. 之後全部自動：建立 KV、填 id、設定金鑰、部署、健康檢查
#
# 不帶參數＝互動模式（會問你要不要設定哪家金鑰）
# 已設定過金鑰可加 -SkipSecrets 只重新部署

param(
    [switch]$SkipSecrets,
    [string]$AllowedOrigin = "https://et8308202009-rgb.github.io"
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $here

function Write-Step($msg) { Write-Host "`n=== $msg ===" -ForegroundColor Cyan }

Write-Step "1/6 檢查 Node 與 wrangler"
$nodeOk = $null -ne (Get-Command node -ErrorAction SilentlyContinue)
if (-not $nodeOk) {
    Write-Host "找不到 Node.js。請先安裝：https://nodejs.org（選 LTS 版本）" -ForegroundColor Red
    exit 1
}
$wrangler = Get-Command wrangler -ErrorAction SilentlyContinue
if (-not $wrangler) {
    Write-Host "尚未安裝 wrangler，正在安裝（npm i -g wrangler）…"
    npm i -g wrangler
    if ($LASTEXITCODE -ne 0) { Write-Host "wrangler 安裝失敗，請確認 npm 可用" -ForegroundColor Red; exit 1 }
}
Write-Host "OK：wrangler $((wrangler --version) 2>$null)" -ForegroundColor Green

Write-Step "2/6 登入 Cloudflare（第一次會開瀏覽器）"
wrangler whoami 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "需要登入，請在彈出的瀏覽器按 Allow…"
    wrangler login
    if ($LASTEXITCODE -ne 0) { Write-Host "登入失敗" -ForegroundColor Red; exit 1 }
}
Write-Host "已登入" -ForegroundColor Green

Write-Step "3/6 建立 KV（店家金鑰儲存空間）"
$tomlPath = Join-Path $here 'wrangler.toml'
$toml = [System.IO.File]::ReadAllText($tomlPath, [System.Text.Encoding]::UTF8)
$needKv = $toml -match 'KV_ID_PLACEHOLDER'

if ($needKv) {
    Write-Host "正在建立 KV namespace…"
    $out = wrangler kv namespace create STORE_KEYS 2>&1 | Out-String
    Write-Host $out
    $m = [regex]::Match($out, 'id\s*=\s*"([a-f0-9]{20,})"')
    if (-not $m.Success) { $m = [regex]::Match($out, '"id"\s*:\s*"([a-f0-9]{20,})"') }
    if (-not $m.Success) {
        Write-Host "無法自動取得 KV id。請複製上面輸出裡的 id，貼進 wrangler.toml 的 KV_ID_PLACEHOLDER 位置。" -ForegroundColor Yellow
        exit 1
    }
    $kvId = $m.Groups[1].Value
    $toml = $toml.Replace('KV_ID_PLACEHOLDER', $kvId)
    [System.IO.File]::WriteAllText($tomlPath, $toml, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "已寫入 KV id：$kvId" -ForegroundColor Green
} else {
    Write-Host "KV 已建立過，跳過" -ForegroundColor Green
}

# 更新允許來源
$toml = [System.IO.File]::ReadAllText($tomlPath, [System.Text.Encoding]::UTF8)
$toml = [regex]::Replace($toml, 'ALLOWED_ORIGIN\s*=\s*"[^"]*"', "ALLOWED_ORIGIN = `"$AllowedOrigin`"")
[System.IO.File]::WriteAllText($tomlPath, $toml, (New-Object System.Text.UTF8Encoding($false)))

function Set-SecretIfProvided($name, $prompt) {
    $val = Read-Host "$prompt（直接按 Enter 跳過）"
    if ([string]::IsNullOrWhiteSpace($val)) {
        Write-Host "  跳過 $name" -ForegroundColor DarkGray
        return
    }
    $val | wrangler secret put $name | Out-Null
    if ($LASTEXITCODE -eq 0) { Write-Host "  已設定 $name" -ForegroundColor Green }
    else { Write-Host "  設定 $name 失敗" -ForegroundColor Red }
}

if (-not $SkipSecrets) {
    Write-Step "4/6 設定金鑰（可以全部跳過，之後再補）"
    Write-Host "以下金鑰只會存在 Cloudflare，前端與資料庫都拿不到。" -ForegroundColor DarkGray

    Write-Host "`n-- 總部管理密鑰（必填，HQ 後台要用同一組）--" -ForegroundColor Yellow
    Set-SecretIfProvided 'ADMIN_TOKEN' '請輸入 ADMIN_TOKEN（自訂長字串）'

    Write-Host "`n-- Lalamove（台灣機車快遞，免統編可申請）--" -ForegroundColor Yellow
    Set-SecretIfProvided 'LALAMOVE_KEY' 'Lalamove API Key'
    Set-SecretIfProvided 'LALAMOVE_SECRET' 'Lalamove API Secret'
    Set-SecretIfProvided 'LALAMOVE_MARKET' 'Lalamove 市場代碼（TW）'
    Set-SecretIfProvided 'LALAMOVE_WEBHOOK_SECRET' 'Lalamove 貨態推播密鑰（自訂，選填）'

    Write-Host "`n-- Uber Direct（需統編簽約，選填）--" -ForegroundColor Yellow
    Set-SecretIfProvided 'UBER_CUSTOMER_ID' 'Uber Direct Customer ID'
    Set-SecretIfProvided 'UBER_CLIENT_ID' 'Uber Direct Client ID'
    Set-SecretIfProvided 'UBER_CLIENT_SECRET' 'Uber Direct Client Secret'

    Write-Host "`n-- 選填 --" -ForegroundColor Yellow
    Set-SecretIfProvided 'GOOGLE_MAPS_KEY' 'Google Maps API Key（沒有就用免費定位）'
    Set-SecretIfProvided 'FIREBASE_API_KEY' 'Firebase 網頁 API Key（貨態自動回寫訂單用）'
} else {
    Write-Step "4/6 略過金鑰設定（-SkipSecrets）"
}

Write-Step "5/6 部署"
wrangler deploy
if ($LASTEXITCODE -ne 0) { Write-Host "部署失敗，請看上面錯誤訊息" -ForegroundColor Red; exit 1 }

Write-Step "6/6 健康檢查"
$workerUrl = $null
$deployOut = wrangler deployments list 2>&1 | Out-String
$m2 = [regex]::Match($deployOut, 'https://[a-z0-9\-]+\.workers\.dev')
if ($m2.Success) { $workerUrl = $m2.Value }

if (-not $workerUrl) {
    $guess = (Get-Content $tomlPath | Select-String 'name\s*=\s*"([^"]+)"').Matches[0].Groups[1].Value
    Write-Host "請手動確認 Worker 網址（通常是 https://$guess.<你的子網域>.workers.dev）" -ForegroundColor Yellow
} else {
    try {
        $res = Invoke-WebRequest "$workerUrl/health" -UseBasicParsing -TimeoutSec 20
        $j = $res.Content | ConvertFrom-Json
        Write-Host "`n✅ 部署成功：$workerUrl" -ForegroundColor Green
        Write-Host "   派車金鑰：Lalamove=$($j.providers.lalamove) / UberDirect=$($j.providers.uberDirect)" -ForegroundColor Green
        Write-Host "   地址定位：$($j.geocoder)" -ForegroundColor Green
        Write-Host "`n把這個網址貼到後台：「店舖與 API 設定 → 即時物流派車 → 派車伺服器網址」" -ForegroundColor Cyan
        Write-Host "（或貼到 HQ 的「全域派車」，所有店家共用）" -ForegroundColor Cyan
    } catch {
        Write-Host "部署完成，但健康檢查失敗：$($_.Exception.Message)" -ForegroundColor Yellow
        Write-Host "請手動開啟 $workerUrl/health 確認" -ForegroundColor Yellow
    }
}

Write-Host "`n完成。之後要改金鑰：wrangler secret put 名稱" -ForegroundColor DarkGray
