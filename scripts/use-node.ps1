<#
.SYNOPSIS  Dot-sourced by setup, run, app and verify: puts Node 24 first on PATH for that script when
           MERIDIAN_NODE_HOME is set. Not set: nothing changes.
           Windows puts the machine PATH before the user PATH, so an older Node installed for all users (e.g. Node 22)
           wins over a newer one on the user PATH. Then set, once, the folder that holds the Node 24 node.exe:
             setx MERIDIAN_NODE_HOME "%USERPROFILE%\tools\node-v24.x-win-x64"
           and restart VS Code. .vscode/settings.json puts the same folder first in every VS Code terminal.
#>
$meridianNodeHome = $env:MERIDIAN_NODE_HOME
if ($meridianNodeHome) {
    $meridianNodeHome = $meridianNodeHome.TrimEnd('\')
    if (Test-Path (Join-Path $meridianNodeHome 'node.exe')) {
        $env:PATH = $meridianNodeHome + ';' + $env:PATH
    } else {
        Write-Warning "MERIDIAN_NODE_HOME is '$meridianNodeHome' but has no node.exe; using node from PATH."
    }
}
Remove-Variable meridianNodeHome
