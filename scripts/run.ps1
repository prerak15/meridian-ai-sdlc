<#
.SYNOPSIS  Runs the API (http://localhost:5080) and the Vue client (http://localhost:5173) together.
           Runs on Windows PowerShell 5.1 (no PowerShell 7 required).
           The API uses SQL Server LocalDB (MeridianInsurance): migrations are applied on start and demo data is
           seeded only when the database is empty. Data is kept between runs.
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\run.ps1
#>
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent)
. "$PSScriptRoot\use-node.ps1"

$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ASPNETCORE_URLS = 'http://localhost:5080'

Write-Host 'Starting API (LocalDB) on http://localhost:5080 ...' -ForegroundColor Cyan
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
