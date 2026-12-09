<#
.SYNOPSIS  One-time developer setup for Meridian. Runs on Windows PowerShell 5.1 (no PowerShell 7 required).
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -DisablePush   # work computer: every git remote fetch-only
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -Utf8Profile   # make new PowerShell windows UTF-8
#>
param([switch]$DisablePush, [switch]$Utf8Profile)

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
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail 'Node.js not found. Install Node.js 22 (22.22.2 or newer).' }
$nodeVersion = (node --version).Trim()
# The lowest Node every client package supports (client/package.json "engines"). Node 22 is the supported line.
if ([version]$nodeVersion.TrimStart('v') -lt [version]'22.22.2') {
    Fail "Node.js 22.22.2 or newer required (found $nodeVersion at $((Get-Command node).Source)). Update Node.js 22 to its latest 22.x release."
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Fail 'Git not found.' }
if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { Fail 'npm.cmd not found. Reinstall Node.js with "Add to PATH" selected.' }

# Agents start new terminals that read PATH from the registry, not from this window. A tool that works here but is
# only on this session's PATH shows up later as "dotnet/git is not recognized" inside an agent's terminal.
$persistedPath = ([Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')).ToLowerInvariant()
foreach ($tool in 'dotnet', 'git', 'node', 'npm.cmd') {
    $folder = Split-Path (Get-Command $tool).Source -Parent
    if (-not $persistedPath.Contains($folder.ToLowerInvariant().TrimEnd('\'))) {
        Write-Warning "$tool ($folder) is on this window's PATH only. Add it to the User or System PATH, then restart VS Code."
    }
}
Write-Host ("PowerShell {0}  .NET SDK {1}  Node {2}  {3}" -f $PSVersionTable.PSVersion, (dotnet --version), $nodeVersion, (git --version))

# The app's database is SQL Server LocalDB; the tests use in-memory SQLite and do not need it.
Step 'Checking SQL Server LocalDB'
if (-not (Get-Command sqllocaldb -ErrorAction SilentlyContinue)) {
    Write-Warning 'sqllocaldb not found. Install SQL Server Express LocalDB (SQL Server Express installer, or Visual Studio "Data storage and processing"); run.ps1 needs it, verify.ps1 does not.'
} else {
    # A fresh machine often has LocalDB installed but the default instance never created; 'start' then fails. Only
    # the empty instance is created here: the app creates and migrates its database on first start.
    $info = (sqllocaldb info MSSQLLocalDB 2>&1 | Out-String)
    if ($info -match 'not created|does ?n.t exist') {
        Write-Host '  MSSQLLocalDB does not exist yet; creating and starting it'
        sqllocaldb create MSSQLLocalDB -s
    } else {
        sqllocaldb start MSSQLLocalDB
    }
    if ($LASTEXITCODE -ne 0) { Write-Warning "Could not create or start MSSQLLocalDB (exit code $LASTEXITCODE); run.ps1 needs it, verify.ps1 does not." }
    sqllocaldb info MSSQLLocalDB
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

if ($Utf8Profile) {
    # Windows PowerShell 5.1 defaults to the OEM code page for native output and UTF-16 for > redirection, which
    # agents' read and search tools cannot read. This makes every new PowerShell window UTF-8.
    Step "Making PowerShell output UTF-8 ($PROFILE)"
    $line = '[Console]::OutputEncoding = [Text.Encoding]::UTF8; $OutputEncoding = [Text.Encoding]::UTF8; $PSDefaultParameterValues[''Out-File:Encoding''] = ''utf8'''
    New-Item -ItemType File -Force -Path $PROFILE -ErrorAction SilentlyContinue | Out-Null
    if (-not (Select-String -Path $PROFILE -SimpleMatch 'OutputEncoding = [Text.Encoding]::UTF8' -Quiet)) { Add-Content -Path $PROFILE -Value $line }
    Write-Host '  done (takes effect in new terminals)'
}

Step 'Trusting the ASP.NET Core HTTPS development certificate'
dotnet dev-certs https --trust *> $null

Write-Host ""
Write-Host 'Setup complete. Next: powershell -ExecutionPolicy Bypass -File .\scripts\run.ps1' -ForegroundColor Green
