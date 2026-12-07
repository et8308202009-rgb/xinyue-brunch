<#
  vercel-www-redirect.ps1
  用途：把 Vercel 專案上的 www.chuangfeng.live 設成 308 轉址到 chuangfeng.live
  用法：.\vercel-www-redirect.ps1            （會提示輸入 Token）
        .\vercel-www-redirect.ps1 -Token xxx （直接帶入）

  Token 取得：https://vercel.com/account/tokens → Create Token
  注意：Vercel Token 等同帳號完整權限，用完請立刻 Revoke。
#>
param(
    [string]$Token,
    [string]$SourceDomain = 'www.chuangfeng.live',
    [string]$TargetDomain = 'chuangfeng.live'
)

if (-not $Token) {
    $Token = Read-Host "貼上 Vercel Token"
}

$headers = @{
    Authorization = "Bearer $Token"
    'Content-Type' = 'application/json'
}

function Invoke-VercelApi {
    param([string]$Uri, [string]$Method = 'GET', [string]$Body)
    if ($Body) {
        return Invoke-RestMethod -Method $Method -Uri $Uri -Headers $headers -Body $Body
    }
    return Invoke-RestMethod -Method $Method -Uri $Uri -Headers $headers
}

# 1) 收集個人帳號 + 所有 Team 的 scope
$scopes = @([pscustomobject]@{ id = $null; label = 'personal' })
try {
    $teams = Invoke-VercelApi -Uri 'https://api.vercel.com/v2/teams'
    foreach ($t in $teams.teams) {
        $scopes += [pscustomobject]@{ id = $t.id; label = $t.slug }
    }
} catch {
    Write-Host "讀取 Team 失敗（可能只有個人帳號）：$($_.Exception.Message)" -ForegroundColor DarkYellow
}

$found = $null
foreach ($scope in $scopes) {
    $q = if ($scope.id) { "?teamId=$($scope.id)" } else { "" }
    try {
        $projects = Invoke-VercelApi -Uri "https://api.vercel.com/v9/projects$q"
    } catch {
        Write-Host "略過 $($scope.label)：$($_.Exception.Message)" -ForegroundColor DarkGray
        continue
    }
    foreach ($p in $projects.projects) {
        $dq = if ($scope.id) { "?teamId=$($scope.id)" } else { "" }
        try {
            $domains = Invoke-VercelApi -Uri "https://api.vercel.com/v9/projects/$($p.id)/domains$dq"
        } catch {
            continue
        }
        foreach ($d in $domains.domains) {
            if ($d.name -eq $SourceDomain) {
                $found = [pscustomobject]@{
                    ProjectId = $p.id
                    ProjectName = $p.name
                    TeamId = $scope.id
                    TeamLabel = $scope.label
                    Domain = $d.name
                }
            }
        }
    }
}

if (-not $found) {
    Write-Host "在 Vercel 上找不到 $SourceDomain（可能不在你的帳號，或還沒加到專案）" -ForegroundColor Red
    exit 1
}

Write-Host "找到：專案 $($found.ProjectName)（scope: $($found.TeamLabel)）" -ForegroundColor Cyan

# 2) 設成 308 轉址
$patchBody = @{
    redirect = $TargetDomain
    redirectStatusCode = 308
} | ConvertTo-Json

$patchUri = "https://api.vercel.com/v9/projects/$($found.ProjectId)/domains/$SourceDomain"
if ($found.TeamId) { $patchUri += "?teamId=$($found.TeamId)" }

try {
    $result = Invoke-VercelApi -Uri $patchUri -Method 'PATCH' -Body $patchBody
    Write-Host "OK：$SourceDomain → $TargetDomain（$($result.redirectStatusCode)）" -ForegroundColor Green
} catch {
    Write-Host "設定失敗：$($_.Exception.Message)" -ForegroundColor Red
    if ($_.ErrorDetails) { Write-Host $_.ErrorDetails.Message }
    exit 1
}

# 3) 驗證
Start-Sleep -Seconds 3
try {
    $check = Invoke-VercelApi -Uri $patchUri
    Write-Host "驗證：redirect=$($check.redirect) status=$($check.redirectStatusCode)"
} catch {
    Write-Host "驗證查詢失敗（設定已送出）：$($_.Exception.Message)" -ForegroundColor DarkYellow
}
