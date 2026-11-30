<#
.SYNOPSIS  Runs the API (http://localhost:5080) and the Vue client (http://localhost:5173) together.
           Runs on Windows PowerShell 5.1 (no PowerShell 7 required).
.PARAMETER Database  Sqlite (default, zero setup, seeded) or LocalDb (SQL Server LocalDB, migrations applied).
.PARAMETER ResetDb   Deletes the local SQLite database first so demo data is re-seeded.
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\run.ps1
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\run.ps1 -Database LocalDb
#>
param(
    [ValidateSet('Sqlite', 'LocalDb')] [string]$Database = 'Sqlite',
    [switch]$ResetDb
)
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent)

if ($ResetDb) { Remove-Item 'src\Meridian.Api\meridian-dev.db*' -ErrorAction SilentlyContinue }

$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ASPNETCORE_URLS = 'http://localhost:5080'
if ($Database -eq 'LocalDb') {
    $env:Database__Provider = 'SqlServer'
    $env:ConnectionStrings__Meridian = 'Server=(localdb)\MSSQLLocalDB;Database=MeridianInsurance;Trusted_Connection=True;TrustServerCertificate=True'
}

Write-Host "Starting API ($Database) on http://localhost:5080 ..." -ForegroundColor Cyan
$api = Start-Process -FilePath 'dotnet' -ArgumentList @('run', '--project', 'src/Meridian.Api', '--no-launch-profile') -PassThru -NoNewWindow

try {
    $healthy = $false
    $deadline = (Get-Date).AddSeconds(120)
    while (-not $healthy -and (Get-Date) -lt $deadline -and -not $api.HasExited) {
        Start-Sleep -Seconds 2
        try {
            $response = Invoke-WebRequest -Uri 'http://localhost:5080/health/ready' -UseBasicParsing -TimeoutSec 3
            $healthy = ($response.StatusCode -eq 200)
        } catch {
            $healthy = $false
        }
    }
    if (-not $healthy) {
        Write-Host 'API did not become healthy. Check the output above.' -ForegroundColor Red
        exit 1
    }

    Write-Host 'API ready:  http://localhost:5080/scalar/v1' -ForegroundColor Green
    Write-Host 'Client:     http://localhost:5173  (Ctrl+C stops both)' -ForegroundColor Green
    npm --prefix client run dev
}
finally {
    if ($api -and -not $api.HasExited) { Stop-Process -Id $api.Id -Force -ErrorAction SilentlyContinue }
}
