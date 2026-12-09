param(
    [string]$Workspace = "C:\Users\User\Desktop\昕悅",
    [string]$OutDir = "$env:USERPROFILE\Desktop",
    [switch]$AllSessions,
    [switch]$NoAttachments
)

# ---------------------------------------------------------------------------
#  Export one DSH workspace (sessions + config) into a ZIP for another machine.
#  Default: only the sessions that belong to -Workspace (read from
#  ~/.dsh/storages/workspace.json). Use -AllSessions to copy every project.
# ---------------------------------------------------------------------------

$ErrorActionPreference = 'Stop'
$dshHome = Join-Path $env:USERPROFILE '.dsh'
$stamp   = Get-Date -Format 'yyyyMMdd-HHmm'
$stage   = Join-Path $env:TEMP ("dsh-handoff-" + $stamp)
$zip     = Join-Path $OutDir ("dsh-handoff-" + $stamp + ".zip")

function Say($m) { Write-Host $m }
function Norm-Path([string]$p) { return ($p -replace '/', '\').TrimEnd('\').ToLowerInvariant() }

if (-not (Test-Path $dshHome)) { throw "DSH home not found: $dshHome" }
if (-not (Test-Path $Workspace)) { throw "Workspace not found: $Workspace" }

Say "=== 1/6 read workspace index ==="
$wsFile = Join-Path $dshHome 'storages\workspace.json'
$targetIds = New-Object System.Collections.Generic.HashSet[string]
$wsPath = $null
if (Test-Path $wsFile) {
    $ws = Get-Content $wsFile -Raw -Encoding UTF8 | ConvertFrom-Json
    $tables = $ws.tables.workspaces
    if ($tables) {
        foreach ($prop in $tables.PSObject.Properties) {
            $entry = $prop.Value
            if ($entry.path -and (Norm-Path $entry.path) -eq (Norm-Path $Workspace)) {
                $wsPath = $entry.path
                foreach ($sid in $entry.sessionIds) { [void]$targetIds.Add($sid) }
            }
        }
    }
}
Say ("  workspace matched : {0}" -f ($(if ($wsPath) { $wsPath } else { '(not found in index)' })))
Say ("  sessions in scope : {0}" -f $(if ($AllSessions) { 'ALL projects' } else { $targetIds.Count.ToString() }))

Say "=== 2/6 staging ==="
New-Item -ItemType Directory -Force -Path $stage | Out-Null
$sesOut = Join-Path $stage 'sessions'
New-Item -ItemType Directory -Force -Path $sesOut | Out-Null

$sessionsRoot = Join-Path $dshHome 'sessions'
$copied = 0
if (Test-Path $sessionsRoot) {
    foreach ($projDir in Get-ChildItem $sessionsRoot -Directory) {
        foreach ($sesDir in Get-ChildItem $projDir.FullName -Directory) {
            $inScope = $AllSessions -or $targetIds.Contains($sesDir.Name)
            if (-not $inScope) { continue }
            $dest = Join-Path (Join-Path $sesOut $projDir.Name) $sesDir.Name
            New-Item -ItemType Directory -Force -Path $dest | Out-Null
            Get-ChildItem $sesDir.FullName -File | ForEach-Object {
                Copy-Item $_.FullName (Join-Path $dest $_.Name) -Force
            }
            $copied++
            Say ("  + {0}\{1}" -f $projDir.Name, $sesDir.Name)
        }
    }
}
Say ("  session folders copied: {0}" -f $copied)

Say "=== 3/6 config (no credentials) ==="
foreach ($pair in @(@('storages', 'storages'), @('profiles', 'profiles'), @('skills', 'skills'))) {
    $src = Join-Path $dshHome $pair[0]
    if (Test-Path $src) {
        Copy-Item $src (Join-Path $stage $pair[1]) -Recurse -Force
        Say ("  + " + $pair[0])
    }
}

Say "=== 4/6 workspace files ==="
$wsOut = Join-Path $stage 'workspace'
New-Item -ItemType Directory -Force -Path $wsOut | Out-Null
Get-ChildItem $Workspace -Force | Where-Object {
    $_.Name -notin @('.git', 'node_modules') -and -not ($_.Name -like '_preview_*')
} | ForEach-Object {
    Copy-Item $_.FullName (Join-Path $wsOut $_.Name) -Recurse -Force
}
Say "  copied (skipped .git / node_modules / _preview_*.png)"

if (-not $NoAttachments) {
    Say "=== 5/6 attachments ==="
    $att = Join-Path $dshHome 'attachments'
    if (Test-Path $att) {
        $mb = [math]::Round(((Get-ChildItem $att -Recurse -File | Measure-Object Length -Sum).Sum / 1MB), 1)
        Copy-Item $att (Join-Path $stage 'attachments') -Recurse -Force
        Say ("  + attachments ({0} MB)" -f $mb)
    }
} else {
    Say "=== 5/6 attachments skipped ==="
}

$readme = @"
DSH handoff package ($stamp)
============================
source machine : $env:COMPUTERNAME (user $env:USERNAME)
workspace      : $Workspace
sessions       : $(if ($AllSessions) { 'ALL projects' } else { "$copied folders of this workspace" })

Folders
-------
sessions\     session event logs (session.v4.jsonl.zstd)  -> %USERPROFILE%\.dsh\sessions
storages\     sidebar index (workspace.json / projcache)   -> %USERPROFILE%\.dsh\storages
profiles\     DSH profile config                           -> %USERPROFILE%\.dsh\profiles
skills\       custom skills                                -> %USERPROFILE%\.dsh\skills
attachments\  images used by sessions                      -> %USERPROFILE%\.dsh\attachments
workspace\    project files (index.html, promo\, docs)     -> same path as source

Restore (method A: keep the conversation)
-----------------------------------------
1. Install the same or newer DSH Desktop (source used 0.2.2-rc.5).
2. Put workspace\ back at the SAME absolute path ($Workspace).
3. Quit DSH completely.
4. Copy sessions\ into %USERPROFILE%\.dsh\sessions\  (keep the project-folder name as-is)
   and storages\ / profiles\ / skills\ / attachments\ into %USERPROFILE%\.dsh\
5. Start DSH, open that folder; the session shows up in the sidebar.

If the target machine has a DIFFERENT user name or path, do this instead:
- open DSH at the new path, start one chat, quit (DSH creates its own project folder),
- then move the copied session-<uuid> folders into that new folder.

Method B (recommended, version-proof): start a new chat on the new machine and
paste 交接_HANDOFF.md + the opening prompt inside section 10.

.credentials.yaml (API keys) is intentionally NOT included.
"@
Set-Content -Path (Join-Path $stage 'README.txt') -Value $readme -Encoding UTF8

Say "=== 6/6 compress ==="
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -CompressionLevel Optimal
$sizeMB = [math]::Round(((Get-Item $zip).Length / 1MB), 1)
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue

Say ""
Say "DONE"
Say ("  ZIP : " + $zip)
Say ("  size: {0} MB" -f $sizeMB)
Say ""
