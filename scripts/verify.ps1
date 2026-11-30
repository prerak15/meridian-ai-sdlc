<#
.SYNOPSIS  The single feedback-loop command for humans and AI agents. Stops at the first failure.
           Ends with "VERIFY: PASSED" when everything is green. Runs on Windows PowerShell 5.1.
.PARAMETER SkipClient  Only verify the .NET solution.
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1
#>
param([switch]$SkipClient)
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent)

function Run([string]$Name, [scriptblock]$Command) {
    Write-Host ""
    Write-Host "==> $Name" -ForegroundColor Cyan
    & $Command
    if ($LASTEXITCODE -ne 0) {
        Write-Host "VERIFY: FAILED at '$Name' (exit code $LASTEXITCODE)" -ForegroundColor Red
        exit 1
    }
}

Run 'dotnet build (warnings are errors)' { dotnet build Meridian.slnx --nologo -v q }
Run 'dotnet test (unit, integration, architecture)' { dotnet test --solution Meridian.slnx --no-build }
Run 'EF model has no pending changes' { dotnet ef migrations has-pending-model-changes -p src/Meridian.Infrastructure -s src/Meridian.Api --no-build }
if (-not $SkipClient) {
    Run 'client typecheck' { npm --prefix client run typecheck }
    Run 'client lint' { npm --prefix client run lint }
    Run 'client format check' { npm --prefix client run format:check }
    Run 'client tests' { npm --prefix client test }
}

Write-Host ""
Write-Host 'VERIFY: PASSED' -ForegroundColor Green
exit 0
