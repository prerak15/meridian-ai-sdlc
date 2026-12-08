<#
.SYNOPSIS  Starts or stops the app for agents and scripted checks, without leaving a terminal blocked.
           start  launches the API (5080) and the client (5173) as detached processes with UTF-8 logs in
                  .copilot-eval/app/, waits in the foreground until both answer, then returns
                  "APP: READY" (exit 0) or "APP: FAILED" (exit 1, app stopped again).
           stop   stops both process trees and anything still listening on 5080/5173 ("APP: STOPPED").
           status prints "APP: RUNNING" or "APP: STOPPED".
           Use this instead of running run.ps1 as a background/async terminal: a subagent cannot wait for one.
           Always pair start with stop, including when a check fails.
.PARAMETER ResetData  With start: drop the LocalDB development database first, so the API migrates it and seeds the
                      demo data again. Every check then starts from the same seeded claims and policies, however
                      earlier runs changed them. Deletes everything in that database.
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\app.ps1 start
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\app.ps1 start -ResetData
.EXAMPLE   powershell -ExecutionPolicy Bypass -File .\scripts\app.ps1 stop
#>
param([ValidateSet('start', 'stop', 'status')] [string]$Action = 'status', [switch]$ResetData)
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent)
. "$PSScriptRoot\use-node.ps1"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$dir = Join-Path (Get-Location) '.copilot-eval\app'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$pidFile = Join-Path $dir 'pids.json'

function Test-Url([string]$Url) {
    try { return (Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 } catch { return $false }
}

function Stop-App {
    if (Test-Path $pidFile) {
        $saved = Get-Content $pidFile -Raw -Encoding UTF8 | ConvertFrom-Json
        foreach ($id in @($saved.api, $saved.client)) {
            if ($id) { & taskkill.exe /PID $id /T /F 2>&1 | Out-Null }
        }
        Remove-Item $pidFile -ErrorAction SilentlyContinue
    }
    foreach ($port in 5080, 5173) {
        $owners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
        foreach ($id in $owners) { if ($id) { & taskkill.exe /PID $id /T /F 2>&1 | Out-Null } }
    }
}

# Drops the database named in the Development connection string (System.Data.SqlClient ships with Windows PowerShell
# 5.1, so this needs no build and no sqlcmd). The API recreates and reseeds it on start (InitializeOnStartup, SeedDemoData).
function Reset-Database {
    $settings = Get-Content 'src\Meridian.Api\appsettings.Development.json' -Raw -Encoding UTF8 | ConvertFrom-Json
    $builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder($settings.ConnectionStrings.Meridian)
    # PowerShell treats a connection string builder as a dictionary: '.InitialCatalog = x' would add an unknown key.
    # Use the indexer with the real keyword instead.
    $name = [string]$builder['Initial Catalog']
    if ($name -eq '' -or $name -eq 'master') {
        Write-Host "APP: FAILED the Development connection string names no application database to reset ('$name')"
        return $false
    }
    $builder['Initial Catalog'] = 'master'
    $connection = New-Object System.Data.SqlClient.SqlConnection($builder.ConnectionString)
    try {
        $connection.Open()
        $command = $connection.CreateCommand()
        $command.CommandText = "IF DB_ID(@name) IS NOT NULL BEGIN DECLARE @sql nvarchar(max) = N'ALTER DATABASE ' + QUOTENAME(@name) + N' SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE ' + QUOTENAME(@name) + N';'; EXEC sp_executesql @sql; END"
        $null = $command.Parameters.AddWithValue('@name', $name)
        $null = $command.ExecuteNonQuery()
        Write-Host "Database $name dropped; the API recreates it with the demo data."
        return $true
    }
    catch {
        Write-Host "APP: FAILED could not reset database ${name}: $($_.Exception.Message)"
        return $false
    }
    finally { $connection.Dispose() }
}

switch ($Action) {
    'status' {
        if ((Test-Url 'http://localhost:5080/health/ready') -and (Test-Url 'http://localhost:5173')) { Write-Host 'APP: RUNNING' } else { Write-Host 'APP: STOPPED' }
        exit 0
    }
    'stop' {
        Stop-App
        Write-Host 'APP: STOPPED'
        exit 0
    }
    'start' {
        Stop-App   # never reuse a half-dead instance from an earlier session
        if ($ResetData -and -not (Reset-Database)) { exit 1 }
        $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
        $env:ASPNETCORE_ENVIRONMENT = 'Development'
        $env:ASPNETCORE_URLS = 'http://localhost:5080'
        $env:DOTNET_CLI_UI_LANGUAGE = 'en'
        $apiLog = Join-Path $dir "api-$stamp.log"
        $clientLog = Join-Path $dir "client-$stamp.log"
        # cmd.exe does the redirection to the log files. With -RedirectStandardOutput the long-running children kept a
        # handle to the caller's output pipe, so 'app.ps1 start | ...' (or an agent terminal capturing output) did not
        # return until the app stopped. The saved PIDs are the cmd.exe parents; Stop-App kills each whole tree (/T).
        $api = Start-Process -FilePath $env:ComSpec -WindowStyle Hidden -PassThru `
            -ArgumentList "/d /c dotnet run --project src/Meridian.Api --no-launch-profile 1>`"$apiLog`" 2>`"$apiLog.err`""
        $client = Start-Process -FilePath $env:ComSpec -WindowStyle Hidden -PassThru `
            -ArgumentList "/d /c npm.cmd --prefix client run dev 1>`"$clientLog`" 2>`"$clientLog.err`""
        [IO.File]::WriteAllText($pidFile, (@{ api = $api.Id; client = $client.Id; startedAt = (Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json -Compress), (New-Object System.Text.UTF8Encoding($false)))

        $deadline = (Get-Date).AddSeconds(180)
        $apiUp = $false; $clientUp = $false
        while ((Get-Date) -lt $deadline -and -not ($apiUp -and $clientUp)) {
            Start-Sleep -Seconds 2
            if (-not $apiUp) { $apiUp = Test-Url 'http://localhost:5080/health/ready' }
            if (-not $clientUp) { $clientUp = Test-Url 'http://localhost:5173' }
            if ($api.HasExited -and -not $apiUp) { break }
        }
        if ($apiUp -and $clientUp) {
            Write-Host 'APP: READY api=http://localhost:5080/scalar/v1 client=http://localhost:5173'
            Write-Host "Logs: $apiLog  $clientLog"
            Write-Host 'Stop it when done: powershell -ExecutionPolicy Bypass -File .\scripts\app.ps1 stop'
            exit 0
        }
        Write-Host "APP: FAILED api=$apiUp client=$clientUp (see $apiLog, $clientLog)"
        Stop-App
        exit 1
    }
}
