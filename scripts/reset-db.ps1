#Requires -Version 7.0
# Deletes the local SQLite dev database; it is recreated and re-seeded on the next API start.
Set-Location (Split-Path $PSScriptRoot -Parent)
Remove-Item src/Meridian.Api/meridian-dev.db* -ErrorAction SilentlyContinue
Write-Host 'SQLite dev database removed. Start the API to recreate and seed it.'
