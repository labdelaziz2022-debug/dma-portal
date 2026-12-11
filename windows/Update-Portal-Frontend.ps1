#Requires -Version 5.1
#Requires -RunAsAdministrator
[CmdletBinding()]
param([string]$InstallDirectory = (Join-Path $env:ProgramFiles 'DmaPortal'))

$ErrorActionPreference = 'Stop'
$service = Get-Service -Name DmaPortal
$server = Join-Path $InstallDirectory 'Server'
$current = Join-Path $server 'wwwroot'
$source = Join-Path $PSScriptRoot 'wwwroot'
if (!(Test-Path -LiteralPath (Join-Path $current 'index.html') -PathType Leaf) -or
    !(Test-Path -LiteralPath (Join-Path $source 'index.html') -PathType Leaf)) {
    throw 'The installed portal or extracted update is missing wwwroot\index.html.'
}

$suffix = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$staged = Join-Path $server "wwwroot.next.$suffix"
$backup = Join-Path $server "wwwroot.backup.$suffix"
Copy-Item -LiteralPath $source -Destination $staged -Recurse
$runtimeConfig = Join-Path $current 'app.config.json'
if (Test-Path -LiteralPath $runtimeConfig -PathType Leaf) {
    Copy-Item -LiteralPath $runtimeConfig -Destination $staged -Force
}
$wasRunning = $service.Status -eq 'Running'
if ($service.Status -ne 'Stopped') { Stop-Service -Name DmaPortal }

try {
    Move-Item -LiteralPath $current -Destination $backup
    Move-Item -LiteralPath $staged -Destination $current
    Start-Service -Name DmaPortal
} catch {
    if (Test-Path -LiteralPath $backup -PathType Container) {
        if (Test-Path -LiteralPath $current -PathType Container) {
            Move-Item -LiteralPath $current -Destination (Join-Path $server "wwwroot.failed.$suffix")
        }
        Move-Item -LiteralPath $backup -Destination $current
    }
    if ($wasRunning) { Start-Service -Name DmaPortal -ErrorAction SilentlyContinue }
    throw
}

Get-Service -Name DmaPortal
Write-Host 'Update installed. Reload the Orders page in your browser.'
Write-Host "Previous frontend saved at $backup"
