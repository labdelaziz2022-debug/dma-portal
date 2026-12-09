#Requires -Version 5.1
#Requires -RunAsAdministrator
[CmdletBinding(SupportsShouldProcess)]
param(
    [string]$InstallDirectory = (Join-Path $env:ProgramFiles 'DmaPortal'),
    [string]$ConfigPath = (Join-Path $env:ProgramData 'DmaPortal\Config\server.json')
)

$ErrorActionPreference = 'Stop'
$serviceWasRunning = (Get-Service -Name DmaPortal).Status -eq 'Running'
$installed = Join-Path $InstallDirectory 'Server\DmaPortal.Api.dll'
$update = Join-Path $PSScriptRoot 'DmaPortal.Api.dll'
foreach ($file in @($installed, $update, $ConfigPath)) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing $file." }
}
$config = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json
if ($config.SqlAuthentication.Mode -ne 'Integrated') {
    throw 'This update requires SqlAuthentication.Mode to be Integrated.'
}
if (!$PSCmdlet.ShouldProcess('DmaPortal', 'Install the updated API and make SQL encryption optional')) { return }

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$configBackup = "$ConfigPath.$timestamp.bak"
$apiBackup = "$installed.$timestamp.bak"
Copy-Item -LiteralPath $ConfigPath -Destination $configBackup
Copy-Item -LiteralPath $installed -Destination $apiBackup
if ((Get-Service -Name DmaPortal).Status -ne 'Stopped') { Stop-Service -Name DmaPortal }

try {
    Copy-Item -LiteralPath $update -Destination $installed -Force
    $config.SqlAuthentication | Add-Member -NotePropertyName Encryption -NotePropertyValue Optional -Force
    $config | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $ConfigPath -Encoding UTF8
    Start-Service -Name DmaPortal
} catch {
    Copy-Item -LiteralPath $apiBackup -Destination $installed -Force
    Copy-Item -LiteralPath $configBackup -Destination $ConfigPath -Force
    if ($serviceWasRunning) {
        Start-Service -Name DmaPortal -ErrorAction SilentlyContinue
    }
    throw
}

Get-Service -Name DmaPortal
Write-Host ('Check readiness at ' + ([uri]::new([uri]$config.WindowsDeployment.PortalUrl, '/health/ready')).AbsoluteUri)
