#Requires -Version 7.0
<#
.SYNOPSIS  One-time developer setup for Meridian on Windows (also works on macOS/Linux with PowerShell 7).
.EXAMPLE   ./scripts/setup.ps1
.EXAMPLE   ./scripts/setup.ps1 -CheckLocalDb
.EXAMPLE   ./scripts/setup.ps1 -DisablePush   # work computer: make every git remote fetch-only
#>
param([switch]$CheckLocalDb, [switch]$DisablePush)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

Step 'Checking prerequisites'
$sdks = (dotnet --list-sdks) -join "`n"
if ($sdks -notmatch '^10\.') { throw '.NET 10 SDK not found. Install: winget install Microsoft.DotNet.SDK.10' }
$nodeMajor = [int]((node --version).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 24) { throw "Node.js 24 LTS or newer required (found $(node --version)). Install: winget install OpenJS.NodeJS.LTS" }
git --version | Out-Null
Write-Host ".NET: $((dotnet --version))  Node: $(node --version)  $(git --version)"

if ($CheckLocalDb) {
    Step 'Checking SQL Server LocalDB'
    if (-not (Get-Command sqllocaldb -ErrorAction SilentlyContinue)) {
        Write-Warning 'sqllocaldb not found. Install SQL Server Express LocalDB (Visual Studio installer or SQL Server Express setup), or keep using SQLite.'
    } else { sqllocaldb start MSSQLLocalDB; sqllocaldb info MSSQLLocalDB }
}

Step 'Restoring .NET local tools (dotnet-ef) and packages'
dotnet tool restore
dotnet restore Meridian.slnx

Step 'Installing client packages'
npm --prefix client ci

if ($DisablePush) {
    Step 'Disabling git push for all remotes (code and data stay on this machine)'
    foreach ($remote in (git remote)) { git remote set-url --push $remote 'PUSH-DISABLED'; Write-Host "  $remote -> fetch-only" }
}

Step 'Trusting the ASP.NET Core HTTPS development certificate'
dotnet dev-certs https --trust 2>$null | Out-Null

Write-Host "`nSetup complete. Next: ./scripts/run.ps1" -ForegroundColor Green
