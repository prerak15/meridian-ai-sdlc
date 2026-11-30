<#
.SYNOPSIS  Deletes the local SQLite dev database; it is recreated and re-seeded on the next API start.
           Runs on Windows PowerShell 5.1.
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\reset-db.ps1
#>
Set-Location (Split-Path $PSScriptRoot -Parent)
Remove-Item 'src\Meridian.Api\meridian-dev.db*' -ErrorAction SilentlyContinue
Write-Host 'SQLite dev database removed. Start the API to recreate and seed it.'
