#Requires -Version 7.0
<#
.SYNOPSIS  Runs the API (http://localhost:5080) and the Vue client (http://localhost:5173) together.
.PARAMETER Database  Sqlite (default, zero setup, seeded) or LocalDb (SQL Server LocalDB on Windows, migrations applied).
.PARAMETER ResetDb   Deletes the local SQLite database first so demo data is re-seeded.
#>
param(
    [ValidateSet('Sqlite', 'LocalDb')] [string]$Database = 'Sqlite',
    [switch]$ResetDb
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

if ($ResetDb) { Remove-Item src/Meridian.Api/meridian-dev.db* -ErrorAction SilentlyContinue }

$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ASPNETCORE_URLS = 'http://localhost:5080'
if ($Database -eq 'LocalDb') {
    $env:Database__Provider = 'SqlServer'
    $env:ConnectionStrings__Meridian = 'Server=(localdb)\MSSQLLocalDB;Database=MeridianInsurance;Trusted_Connection=True;TrustServerCertificate=True'
}

Write-Host "Starting API ($Database) on http://localhost:5080 ..." -ForegroundColor Cyan
$api = Start-Process dotnet -ArgumentList 'run', '--project', 'src/Meridian.Api', '--no-launch-profile' -PassThru -NoNewWindow

try {
    $deadline = (Get-Date).AddSeconds(90)
    do {
        Start-Sleep -Seconds 1
        try { $ok = (Invoke-WebRequest http://localhost:5080/health/ready -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { $ok = $false }
    } until ($ok -or (Get-Date) -gt $deadline -or $api.HasExited)
    if (-not $ok) { throw 'API did not become healthy. Check the output above.' }

    Write-Host "API ready → http://localhost:5080/scalar/v1" -ForegroundColor Green
    Write-Host "Client    → http://localhost:5173  (Ctrl+C stops both)" -ForegroundColor Green
    npm --prefix client run dev
}
finally {
    if (-not $api.HasExited) { Stop-Process -Id $api.Id -Force -ErrorAction SilentlyContinue }
}
