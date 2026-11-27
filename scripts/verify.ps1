#Requires -Version 7.0
<#
.SYNOPSIS  The single feedback-loop command for humans and AI agents. Exits non-zero on the first failure.
           Ends with "VERIFY: PASSED" when everything is green.
.PARAMETER SkipClient  Only verify the .NET solution.
#>
param([switch]$SkipClient)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

function Run($name, [scriptblock]$cmd) {
    Write-Host "`n==> $name" -ForegroundColor Cyan
    & $cmd
    if ($LASTEXITCODE -ne 0) { Write-Host "VERIFY: FAILED at '$name'" -ForegroundColor Red; exit 1 }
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
$base = if (git rev-parse --verify --quiet main) { 'main' } else { $null }
if ($base -and (git branch --show-current) -ne 'main') { Run 'guardrails (branch vs main)' { node scripts/guardrails/check.mjs --base main } }
else { Run 'guardrails (staged changes)' { node scripts/guardrails/check.mjs --staged } }

Write-Host "`nVERIFY: PASSED" -ForegroundColor Green
