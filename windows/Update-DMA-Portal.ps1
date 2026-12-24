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
$dll = Join-Path $server 'DmaPortal.Api.dll'
$replacement = Join-Path $PSScriptRoot 'DmaPortal.Api.dll'
$oldDll = "$dll.backup.$suffix"
foreach ($file in @($dll,$replacement)) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) {throw "Missing service component $file"}
}
foreach ($file in @('DmaPortal.Api.deps.json','DmaPortal.Api.runtimeconfig.json')) {
    if ((Get-FileHash -LiteralPath (Join-Path $server $file)).Hash -ne (Get-FileHash -LiteralPath (Join-Path $PSScriptRoot $file)).Hash) {
        throw "Service version differs from this update. No installed files were replaced."
    }
}
Copy-Item -LiteralPath $dll -Destination $oldDll
$reports = @('db\dmaReferenceRepository.js','routes\router.js','db\accountCodesRepository.js','db\forceCancelRepository.js','db\ordersRepository.js','lib\entitlements.js','middleware\auth.js','mockData\users.js','routes\accountCodes.js','routes\forceCancel.js','routes\orders.js','routes\portalApis.js')
$reportRoot = Join-Path $server 'reporting\dist'
foreach ($item in $reports) {
    $installed = Join-Path $reportRoot $item
    if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot $item) -PathType Leaf)) {throw "Missing update file $item"}
    Copy-Item -LiteralPath $installed -Destination "$installed.backup.$suffix"
}
$wasRunning = $service.Status -eq 'Running'
if ($service.Status -ne 'Stopped') { Stop-Service -Name DmaPortal }

try {
    foreach ($item in $reports) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $item) -Destination (Join-Path $reportRoot $item) -Force
    }
    Copy-Item -LiteralPath $replacement -Destination $dll -Force
    Move-Item -LiteralPath $current -Destination $backup
    Move-Item -LiteralPath $staged -Destination $current
    Start-Service -Name DmaPortal
    Start-Sleep -Seconds 5
    if ((Get-Service -Name DmaPortal).Status -ne 'Running') {throw 'Portal stopped during startup.'}
} catch {
    if ((Get-Service -Name DmaPortal).Status -ne 'Stopped') {Stop-Service -Name DmaPortal}
    foreach ($item in $reports) {
        $installed = Join-Path $reportRoot $item
        Copy-Item -LiteralPath "$installed.backup.$suffix" -Destination $installed -Force
    }
    Copy-Item -LiteralPath $oldDll -Destination $dll -Force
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
if (Test-Path -LiteralPath (Join-Path $PSScriptRoot "Set-DailyPortalRestart.ps1")) {
    & (Join-Path $PSScriptRoot "Set-DailyPortalRestart.ps1")
}
Write-Host 'Update installed. Refresh your browser with Ctrl+F5.'
Write-Host "Previous service saved at $oldDll"
Write-Host "Previous frontend saved at $backup"
