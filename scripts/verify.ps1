<#
.SYNOPSIS  The single feedback-loop command for humans and AI agents. Stops at the first failure.
           Ends with "VERIFY: PASSED" when everything is green. Runs on Windows PowerShell 5.1.
           Every run also writes, in UTF-8 and with a unique name, so no agent has to capture terminal output:
             .copilot-eval/verify/verify-<yyyyMMdd-HHmmss>.log   the full output
             .copilot-eval/verify/last.json                       { result: RUNNING|PASSED|FAILED|BLOCKED, ... }
           Agents run this in the FOREGROUND and read last.json; never redirect it with > or *> (UTF-16 on 5.1).
           Only one run at a time: a second run while one is in progress stops with "VERIFY: BLOCKED".
           C# whitespace is formatted here, once per run (changed .cs files under src/ and tests/, not Migrations/),
           instead of after every edit: dotnet format takes ~15 s per call.
.PARAMETER SkipClient  Only verify the .NET solution.
.PARAMETER IfStale     Reuse the last run instead of rebuilding when it PASSED on this commit and no code file
                       (src/, client/src/, tests/) changed since it started. Prints "VERIFY: PASSED (reused …)".
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1 -IfStale
#>
param([switch]$SkipClient, [switch]$IfStale)
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$OutputEncoding = [Text.Encoding]::UTF8
$utf8 = New-Object System.Text.UTF8Encoding($false)

if ($IfStale -and -not $SkipClient) {
    node scripts/verify-fresh.mjs
    if ($LASTEXITCODE -eq 0) { exit 0 }
}

$dir = Join-Path (Get-Location) '.copilot-eval\verify'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$resultFile = Join-Path $dir 'last.json'
$log = Join-Path $dir ('verify-{0}.log' -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
$startedAt = (Get-Date).ToUniversalTime().ToString('o')
$head = (git rev-parse HEAD 2>$null | Out-String).Trim()

function Save-Result([string]$Result, [string]$FailedStep = '', [int]$ExitCode = 0) {
    $finished = ''
    if ($Result -ne 'RUNNING') { $finished = (Get-Date).ToUniversalTime().ToString('o') }
    $json = [ordered]@{ result = $Result; failedStep = $FailedStep; exitCode = $ExitCode; startedAt = $startedAt
        finishedAt = $finished; head = $head; skipClient = [bool]$SkipClient; pid = $PID; log = $log } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($resultFile, $json, $utf8)
}
function Out-Line([string]$Text) {
    Write-Host $Text
    [IO.File]::AppendAllText($log, $Text + "`n", $utf8)
}

# One run at a time: overlapping runs share build outputs and the SQLite files and corrupt each other's output.
if (Test-Path $resultFile) {
    try {
        $previous = Get-Content $resultFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($previous.result -eq 'RUNNING' -and $previous.pid -and (Get-Process -Id $previous.pid -ErrorAction SilentlyContinue)) {
            Write-Host "VERIFY: BLOCKED another verify run (pid $($previous.pid)) is still running; wait for it to finish, then read $resultFile" -ForegroundColor Yellow
            exit 2
        }
    } catch { }
}
Save-Result 'RUNNING'

function Run([string]$Name, [scriptblock]$Command) {
    Out-Line ''
    Out-Line "==> $Name"
    & $Command 2>&1 | ForEach-Object { Out-Line ([string]$_) }
    $code = $LASTEXITCODE
    if ($code -ne 0) {
        Out-Line "VERIFY: FAILED at '$Name' (exit code $code)"
        Out-Line "Log: $log"
        Save-Result 'FAILED' $Name $code
        exit 1
    }
}

# Changed or new .cs files under src/ and tests/ (deleted ones skipped, renames by their new name), minus Migrations/.
function Get-ChangedCSharpFiles {
    $files = @()
    foreach ($line in @(git status --porcelain --untracked-files=all -- src tests)) {
        if ($line.Length -lt 4 -or $line.Substring(0, 2).Contains('D')) { continue }
        $path = $line.Substring(3)
        $arrow = $path.IndexOf(' -> ')
        if ($arrow -ge 0) { $path = $path.Substring($arrow + 4) }
        $path = $path.Trim('"')
        if ($path -like '*.cs' -and $path -notlike '*/Migrations/*' -and (Test-Path $path)) { $files += $path }
    }
    return $files
}

try {
    $changedCs = @(Get-ChangedCSharpFiles)
    if ($changedCs.Count -gt 0) {
        Run "dotnet format whitespace ($($changedCs.Count) changed C# file(s))" { dotnet format whitespace --folder --include $changedCs }
        # Formatting rewrote files after the run started. stop-gate, verdict-gate and -IfStale count a run as current
        # only if it started after the newest code change, so the run starts now, after the formatting.
        $startedAt = (Get-Date).ToUniversalTime().ToString('o')
        Save-Result 'RUNNING'
    }
    Run 'dotnet build (warnings are errors)' { dotnet build Meridian.slnx --nologo -v q }
    Run 'dotnet test (unit, integration, architecture)' { dotnet test --solution Meridian.slnx --no-build }
    Run 'EF model has no pending changes' { dotnet ef migrations has-pending-model-changes -p src/Meridian.Infrastructure -s src/Meridian.Api --no-build }
    if (-not $SkipClient) {
        Run 'client typecheck' { npm.cmd --prefix client run typecheck }
        Run 'client lint' { npm.cmd --prefix client run lint }
        Run 'client format check' { npm.cmd --prefix client run format:check }
        Run 'client tests' { npm.cmd --prefix client test }
    }
    Out-Line ''
    Out-Line 'VERIFY: PASSED'
    Out-Line "Log: $log"
    Save-Result 'PASSED'
    exit 0
}
finally {
    # Ctrl+C or a killed terminal must not leave a stale RUNNING record behind.
    try {
        $now = Get-Content $resultFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($now.result -eq 'RUNNING' -and $now.pid -eq $PID) { Save-Result 'FAILED' 'interrupted' 1 }
    } catch { }
}
