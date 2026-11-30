<#
.SYNOPSIS  One-time developer setup for Meridian. Runs on Windows PowerShell 5.1 (no PowerShell 7 required).
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -CheckLocalDb
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -DisablePush   # work computer: every git remote fetch-only
#>
param([switch]$CheckLocalDb, [switch]$DisablePush)

# Windows PowerShell 5.1 can turn a native command's stderr output into an error record; keep going and check
# $LASTEXITCODE explicitly instead.
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent)

function Step([string]$Message) { Write-Host ""; Write-Host "==> $Message" -ForegroundColor Cyan }
function Fail([string]$Message) { Write-Host "SETUP FAILED: $Message" -ForegroundColor Red; exit 1 }
function Run([string]$Name, [scriptblock]$Command) {
    & $Command
    if ($LASTEXITCODE -ne 0) { Fail "$Name (exit code $LASTEXITCODE)" }
}

Step 'Checking prerequisites'
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) { Fail '.NET SDK not found. Install the .NET 10 SDK.' }
$sdk10 = @(dotnet --list-sdks) | Where-Object { $_ -match '^10\.' }
if (-not $sdk10) { Fail '.NET 10 SDK not found (dotnet --list-sdks). Install the .NET 10 SDK.' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail 'Node.js not found. Install Node.js 24 LTS.' }
$nodeVersion = (node --version).Trim()
$nodeMajor = [int]($nodeVersion.TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 24) { Fail "Node.js 24 or newer required (found $nodeVersion)." }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Fail 'Git not found.' }
Write-Host ("PowerShell {0}  .NET SDK {1}  Node {2}  {3}" -f $PSVersionTable.PSVersion, (dotnet --version), $nodeVersion, (git --version))

if ($CheckLocalDb) {
    Step 'Checking SQL Server LocalDB'
    if (-not (Get-Command sqllocaldb -ErrorAction SilentlyContinue)) {
        Write-Warning 'sqllocaldb not found. Install SQL Server Express LocalDB, or keep using SQLite (the default).'
    } else {
        sqllocaldb start MSSQLLocalDB
        sqllocaldb info MSSQLLocalDB
    }
}

Step 'Restoring .NET local tools (dotnet-ef) and packages'
Run 'dotnet tool restore' { dotnet tool restore }
Run 'dotnet restore' { dotnet restore Meridian.slnx }

Step 'Installing client packages'
Run 'npm ci' { npm --prefix client ci }

if ($DisablePush) {
    Step 'Disabling git push for all remotes (code and data stay on this machine)'
    foreach ($remote in @(git remote)) {
        git remote set-url --push $remote 'PUSH-DISABLED'
        Write-Host "  $remote -> fetch-only"
    }
}

Step 'Trusting the ASP.NET Core HTTPS development certificate'
dotnet dev-certs https --trust *> $null

Write-Host ""
Write-Host 'Setup complete. Next: powershell -ExecutionPolicy Bypass -File .\scripts\run.ps1' -ForegroundColor Green
