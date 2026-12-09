#Requires -Version 5.1
[CmdletBinding()]
param([Parameter(Mandatory)][string]$OutputDirectory)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Build this release on a Windows x64 machine.' }

function Invoke-Checked([string]$Program, [string[]]$ArgumentList) {
    & $Program @ArgumentList
    if ($LASTEXITCODE -ne 0) { throw "$Program failed (exit $LASTEXITCODE)." }
}

$node = (Get-Command node.exe).Source
$nodeVersion = & $node -p 'process.platform + ":" + process.arch + ":" + process.versions.node.split(".")[0]'
if ($nodeVersion -ne 'win32:x64:22') { throw 'Install x64 Node.js 22 for the reporting build.' }
$repo = Split-Path -Parent $PSScriptRoot
$output = [System.IO.Path]::GetFullPath($OutputDirectory)
if (Test-Path -LiteralPath $output) { throw 'Choose a new release output directory.' }
$parent = Split-Path -Parent $output
[void](New-Item -Path $parent -ItemType Directory -Force)
$stage = Join-Path $parent ('.dma-release-' + [guid]::NewGuid().ToString('N'))

try {
    $server = Join-Path $stage 'Server'
    $desktop = Join-Path $stage 'Desktop'
    $reporting = Join-Path $server 'reporting'
    [void](New-Item -Path $reporting -ItemType Directory -Force)

    Push-Location (Join-Path $repo 'frontend')
    try {
        Invoke-Checked npm.cmd @('ci')
        $previousBase = $env:VITE_API_BASE_URL
        try {
            $env:VITE_API_BASE_URL = ''
            Invoke-Checked npm.cmd @('run', 'build')
        } finally { $env:VITE_API_BASE_URL = $previousBase }
    } finally { Pop-Location }

    Push-Location (Join-Path $repo 'backend')
    try {
        Invoke-Checked npm.cmd @('ci', '--ignore-scripts')
        Invoke-Checked npm.cmd @('run', 'build:node')
        Copy-Item -Path 'dist' -Destination $reporting -Recurse
        Copy-Item -Path 'package.json', 'package-lock.json' -Destination $reporting
    } finally { Pop-Location }

    Copy-Item -LiteralPath $node -Destination (Join-Path $reporting 'node.exe')
    Push-Location $reporting
    try {
        Invoke-Checked npm.cmd @('ci', '--omit=dev')
        Invoke-Checked .\node.exe @('-e', "require('mssql/msnodesqlv8.js')")
    } finally { Pop-Location }

    Invoke-Checked dotnet.exe @('publish', (Join-Path $repo 'backend\DmaPortal.Api\DmaPortal.Api.csproj'),
        '-c', 'Release', '-r', 'win-x64', '--self-contained', 'true', '-o', $server)
    Invoke-Checked dotnet.exe @('publish', (Join-Path $PSScriptRoot 'desktop\DmaPortal.Desktop.csproj'),
        '-c', 'Release', '-r', 'win-x64', '--self-contained', 'true', '-o', $desktop)
    $web = Join-Path $server 'wwwroot'
    [void](New-Item -Path $web -ItemType Directory -Force)
    Copy-Item -Path (Join-Path $repo 'frontend\dist\*') -Destination $web -Recurse
    Copy-Item -LiteralPath (Join-Path $repo 'frontend\deploy\app.config.defaults.json') -Destination (Join-Path $web 'app.config.json')
    Copy-Item -Path (Join-Path $PSScriptRoot 'server.example.json'), (Join-Path $PSScriptRoot 'Install-Service.ps1'),
        (Join-Path $PSScriptRoot 'README.md'), (Join-Path $PSScriptRoot 'Setup.ps1'),
        (Join-Path $PSScriptRoot 'Setup.cmd') -Destination $stage
    Move-Item -LiteralPath $stage -Destination $output
    Write-Output "Release created at $output"
} finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
}
