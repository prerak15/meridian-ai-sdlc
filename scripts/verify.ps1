<#
.SYNOPSIS  The single feedback-loop command for humans and AI agents. Stops at the first failure.
           Ends with "VERIFY: PASSED" when everything is green. Runs on Windows PowerShell 5.1.
           Every run also writes, in UTF-8 and with a unique name, so no agent has to capture terminal output:
             .copilot-eval/verify/verify-<yyyyMMdd-HHmmss>.log   the full output
             .copilot-eval/verify/last.json                       { result: RUNNING|PASSED|FAILED|BLOCKED, ... }
           Agents run this in the FOREGROUND and read last.json; never redirect it with > or *> (UTF-16 on 5.1).
           Only one run at a time: a second run while one is in progress stops with "VERIFY: BLOCKED".
           C# whitespace is formatted here, once per run (changed .cs files under src/ and tests/, not Migrations/),
           instead of after every edit: dotnet format takes ~15 s per call. Changed client files under client/src are
           formatted here too, with Prettier only (~2 s; ESLint --fix would add ~20 s of type loading), so a file
           written without the format-and-lint hook (a shell command, a generator) does not fail the 'client format
           check' step and cost a whole second run.
           The client checks run alongside the .NET steps in one hidden process (its own log, verify-<…>.client.log,
           copied into the main log when it ends). Every step prints how long it took.
.PARAMETER SkipClient  Only verify the .NET solution.
.PARAMETER IfStale     Reuse the last run instead of rebuilding when it PASSED on exactly the content there is now:
                       every file it checks (any file but intent/, docs/, .github/, .vscode/ and Markdown) still has
                       the content the run recorded as its fingerprint. Prints "VERIFY: PASSED (reused …)".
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
$fingerprint = ''

function Save-Result([string]$Result, [string]$FailedStep = '', [int]$ExitCode = 0) {
    $finished = ''
    if ($Result -ne 'RUNNING') { $finished = (Get-Date).ToUniversalTime().ToString('o') }
    $json = [ordered]@{ result = $Result; failedStep = $FailedStep; exitCode = $ExitCode; startedAt = $startedAt
        finishedAt = $finished; head = $head; fingerprint = $fingerprint; skipClient = [bool]$SkipClient; pid = $PID
        log = $log } | ConvertTo-Json -Compress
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

function Fail([string]$Step, [int]$Code) {
    Out-Line "VERIFY: FAILED at '$Step' (exit code $Code)"
    Out-Line "Log: $log"
    Save-Result 'FAILED' $Step $Code
    exit 1
}

function Run([string]$Name, [scriptblock]$Command) {
    Out-Line ''
    Out-Line "==> $Name"
    $watch = [Diagnostics.Stopwatch]::StartNew()
    & $Command 2>&1 | ForEach-Object { Out-Line ([string]$_) }
    $code = $LASTEXITCODE
    Out-Line ('    ({0:N1} s)' -f $watch.Elapsed.TotalSeconds)
    if ($code -ne 0) { Fail $Name $code }
    # Report a client failure between .NET steps rather than after all of them.
    if ($clientLane -and $clientLane.HasExited -and $clientLane.ExitCode -ne 0) { Complete-ClientLane $clientLane }
}

# The client checks need nothing from the .NET steps, so they run alongside them: one hidden cmd.exe runs typecheck,
# lint, format check and tests in order and stops at the first failure (&&). Each step first echoes "==> <step>", so
# a failure is named by the last marker in the lane's log. One lane, not one process per step: splitting it was tried
# on Windows and gave no further gain (the steps compete for the same CPU).
$clientLog = [IO.Path]::ChangeExtension($log, '.client.log')
$clientSteps = [ordered]@{
    'client typecheck'    = 'typecheck'
    'client lint'         = 'lint'
    'client format check' = 'format:check'
    'client tests'        = 'test'
}
function Start-ClientLane {
    $chain = @($clientSteps.Keys | ForEach-Object { "echo ==^> $_&& call npm.cmd --prefix client run $($clientSteps[$_])" }) -join '&& '
    # /s: cmd.exe drops only the outer pair of quotes, so the quoted log path inside survives.
    $p = Start-Process -FilePath $env:ComSpec -WindowStyle Hidden -PassThru -WorkingDirectory (Get-Location).Path `
        -ArgumentList "/d /s /c `"($chain) 1>`"$clientLog`" 2>&1`""
    $null = $p.Handle   # Windows PowerShell 5.1 reports ExitCode only if the handle was opened while the process ran.
    return $p
}
function Complete-ClientLane($Lane) {
    Out-Line ''
    Out-Line '==> client checks (ran alongside the .NET steps)'
    $wait = [Diagnostics.Stopwatch]::StartNew()
    $Lane.WaitForExit()
    $lines = @()
    if (Test-Path $clientLog) { $lines = @([IO.File]::ReadAllLines($clientLog, $utf8)) }
    foreach ($line in $lines) { Out-Line $line }
    Out-Line ('    (client lane {0:N1} s; verify waited {1:N1} s for it)' -f `
        ($Lane.ExitTime - $Lane.StartTime).TotalSeconds, $wait.Elapsed.TotalSeconds)
    if ($Lane.ExitCode -ne 0) {
        $step = 'client checks'
        $marker = @($lines | Where-Object { $_ -like '==> *' }) | Select-Object -Last 1
        if ($marker) { $step = $marker.Substring(4).Trim() }
        Fail $step $Lane.ExitCode
    }
}

# Changed or new files under the given folders (deleted ones skipped, renames by their new name).
function Get-ChangedFiles([string[]]$Folders) {
    $files = @()
    foreach ($line in @(git status --porcelain --untracked-files=all -- $Folders)) {
        if ($line.Length -lt 4 -or $line.Substring(0, 2).Contains('D')) { continue }
        $path = $line.Substring(3)
        $arrow = $path.IndexOf(' -> ')
        if ($arrow -ge 0) { $path = $path.Substring($arrow + 4) }
        $path = $path.Trim('"')
        if (Test-Path $path) { $files += $path }
    }
    return $files
}

# Changed .cs files under src/ and tests/, minus Migrations/ (generated; never reformatted).
function Get-ChangedCSharpFiles {
    @(Get-ChangedFiles @('src', 'tests') | Where-Object { $_ -like '*.cs' -and $_ -notlike '*/Migrations/*' })
}

# Changed client/src files Prettier formats, relative to client/ (where its config lives).
function Get-ChangedClientFiles {
    @(Get-ChangedFiles @('client/src') | Where-Object { $_ -match '\.(ts|vue|js|mjs|json|css)$' } | ForEach-Object { $_.Substring('client/'.Length) })
}

# Prettier only: lint problems are still reported by the 'client lint' step.
function Format-ClientFiles([string[]]$Files) {
    Push-Location client
    try { node node_modules/prettier/bin/prettier.cjs --write --log-level warn $Files }
    finally { Pop-Location }
}

$clientLane = $null
try {
    $changedCs = @(Get-ChangedCSharpFiles)
    $changedClient = @()
    if (-not $SkipClient) { $changedClient = @(Get-ChangedClientFiles) }
    if ($changedCs.Count -gt 0) {
        Run "dotnet format whitespace ($($changedCs.Count) changed C# file(s))" { dotnet format whitespace --folder --include $changedCs }
    }
    if ($changedClient.Count -gt 0) {
        Run "client format ($($changedClient.Count) changed client file(s))" { Format-ClientFiles $changedClient }
    }
    if ($changedCs.Count -gt 0 -or $changedClient.Count -gt 0) {
        # Formatting rewrote files after the run started, so the run starts now, after the formatting.
        $startedAt = (Get-Date).ToUniversalTime().ToString('o')
    }
    # What this run checks: a fingerprint of the content of every file it covers, taken after the formatting.
    # stop-gate, verdict-gate and -IfStale count the run as current only while the files still have exactly this
    # content. A run that cannot take it fails here: it could never count as current.
    $fingerprint = (node scripts/verify-fresh.mjs --fingerprint | Out-String).Trim()
    if ($fingerprint -notmatch '^[0-9a-f]{64}$') {
        Out-Line 'Could not take the fingerprint of the checked files (node scripts/verify-fresh.mjs --fingerprint). Is git on PATH?'
        $fingerprint = ''
        Fail 'fingerprint of the checked files' 1
    }
    Save-Result 'RUNNING'
    # The client lane starts only now, after the fingerprint is taken: every check must read the files after it, or a
    # file saved in between would count as checked without having been.
    if (-not $SkipClient) { $clientLane = Start-ClientLane }
    Run 'dotnet build (warnings are errors)' { dotnet build Meridian.slnx --nologo -v q }
    Run 'dotnet test (unit, integration, architecture)' { dotnet test --solution Meridian.slnx --no-build }
    Run 'EF model has no pending changes' { dotnet ef migrations has-pending-model-changes -p src/Meridian.Infrastructure -s src/Meridian.Api --no-build }
    if ($clientLane) { Complete-ClientLane $clientLane }
    Out-Line ''
    Out-Line 'VERIFY: PASSED'
    Out-Line "Log: $log"
    Save-Result 'PASSED'
    exit 0
}
finally {
    # A failed .NET step or Ctrl+C must not leave the client lane running (/T: cmd.exe and the node processes under it).
    if ($clientLane -and -not $clientLane.HasExited) { taskkill /T /F /PID $clientLane.Id 2>&1 | Out-Null }
    # Ctrl+C or a killed terminal must not leave a stale RUNNING record behind.
    try {
        $now = Get-Content $resultFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($now.result -eq 'RUNNING' -and $now.pid -eq $PID) { Save-Result 'FAILED' 'interrupted' 1 }
    } catch { }
}
