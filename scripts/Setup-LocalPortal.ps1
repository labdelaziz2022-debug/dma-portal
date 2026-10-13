param([Parameter(Mandatory=$true)][ValidateSet('Install','Start')][string]$Mode)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $root
$configPath = Join-Path $env:LOCALAPPDATA 'DMA-Portal\local-config.json'
function Run-Checked([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE." }
}
function Ask([string]$Label, [string]$Default) {
    $value = Read-Host "$Label [$Default]"
    if ([string]::IsNullOrWhiteSpace($value)) { $value = $Default }
    if ([string]::IsNullOrWhiteSpace($value)) { throw "$Label is required. Run Install again." }
    return $value.Trim()
}
try {
    foreach ($command in @('node.exe','npm.cmd','dotnet.exe')) {
        if (-not (Get-Command $command -ErrorAction SilentlyContinue)) { throw "Install Node.js 22 or newer and the .NET 10 SDK, then reopen this file. Missing: $command" }
    }
    $nodeMajor = [int]((& node.exe --version).TrimStart('v').Split('.')[0])
    if ($nodeMajor -lt 22) { throw 'Node.js 22 or newer is required.' }
    $sdkList = & dotnet.exe --list-sdks
    if (-not ($sdkList -match '^10\.')) { throw 'Install the .NET 10 SDK first.' }
    if ($Mode -eq 'Install') {
        $old = $null
        if (Test-Path -LiteralPath $configPath) { $old = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json }
        $dnsDomain = $env:USERDNSDOMAIN
        $server = $env:LOGONSERVER -replace '^\\\\',''
        if ($server -and $dnsDomain -and -not $server.Contains('.')) { $server = "$server.$dnsDomain" }
        $baseDn = ''
        if ($dnsDomain) { $baseDn = (($dnsDomain.Split('.') | ForEach-Object { "DC=$_" }) -join ',') }
        $domain = $env:USERDOMAIN
        $sqlServer = $env:SQL_SERVER
        $database = 'DMA'
        $folder = Join-Path $env:LOCALAPPDATA 'DMA-Portal\certificates\ad'
        if ($old) { $server=$old.AdServer; $domain=$old.AdDomain; $baseDn=$old.AdBaseDn; $sqlServer=$old.SqlServer; $database=$old.SqlDatabase; $folder=$old.CertificateFolder }
        $settings = [ordered]@{
            AdServer = Ask 'AD controller DNS name (LDAPS port 636)' $server
            AdDomain = Ask 'AD login domain' $domain
            AdBaseDn = Ask 'AD base DN (example DC=company,DC=local)' $baseDn
            SqlServer = Ask 'SQL server or listener name' $sqlServer
            SqlDatabase = Ask 'SQL database' $database
            CertificateFolder = Ask 'Folder for AD root/intermediate public CA certificates' $folder
        }
        if (-not [IO.Path]::IsPathRooted($settings.CertificateFolder)) { throw 'Certificate folder must be an absolute path.' }
        New-Item -ItemType Directory -Path (Split-Path $configPath -Parent) -Force | Out-Null
        New-Item -ItemType Directory -Path $settings.CertificateFolder -Force | Out-Null
        $settings | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding UTF8
        Run-Checked 'npm.cmd' @('ci','--prefix','client')
        Run-Checked 'npm.cmd' @('ci','--prefix','server')
        Run-Checked 'dotnet.exe' @('restore','backend/DmaPortal.Api/DmaPortal.Api.csproj')
        Run-Checked 'dotnet.exe' @('dev-certs','https','--trust')
        Write-Host "Installed. Copy your AD root and intermediate public .cer/.crt/.pem certificates into: $($settings.CertificateFolder)"
        Write-Host 'Then run Start-DMA-Portal.bat. Local test administrator: superadmin / superadmin12.'
        Write-Host 'SQL requires Microsoft ODBC Driver 18 for SQL Server and SQL permission for your Windows account.'
    } else {
        if (-not (Test-Path -LiteralPath $configPath)) { throw 'Run Install-DMA-Portal.bat first.' }
        $settings = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
        foreach ($field in @('AdServer','AdDomain','AdBaseDn','SqlServer','SqlDatabase','CertificateFolder')) {
            if ([string]::IsNullOrWhiteSpace($settings.$field)) { throw "Missing $field. Run Install again." }
        }
        if (-not (Test-Path -LiteralPath $settings.CertificateFolder)) { throw 'AD certificate folder does not exist. Run Install again.' }
        $certs = @(Get-ChildItem -LiteralPath $settings.CertificateFolder -File | Where-Object { $_.Extension.ToLowerInvariant() -in @('.cer','.crt','.pem') })
        if ($certs.Count -eq 0) { throw "Copy AD public CA certificates into $($settings.CertificateFolder) first." }
        $ports = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
        if ($ports | Where-Object { $_.Port -in @(4001,7443) }) { throw 'Port 4001 or 7443 is in use. Stop the previous portal instance first.' }
        $env:Authentication__Ldap__Server = $settings.AdServer
        $env:Authentication__Ldap__Domain = $settings.AdDomain
        $env:Authentication__Ldap__BaseDn = $settings.AdBaseDn
        $env:Authentication__Ldap__CertificateFolder = $settings.CertificateFolder
        $env:SQL_SERVER = $settings.SqlServer
        $env:SQL_DATABASE = $settings.SqlDatabase
        $env:Authentication__SuperAdmin__Username = 'superadmin'
        $env:Authentication__SuperAdmin__InitialPassword = 'superadmin12'
        $env:Authentication__SuperAdmin__AllowLocalTestPassword = 'true'
        Write-Host 'Starting. Open https://localhost:7443 when the API reports it is listening. Stop with Ctrl+C.'
        Write-Host 'Local test login: superadmin / superadmin12. Existing persistent administrator passwords are not reset.'
        Run-Checked 'npm.cmd' @('run','dev:ldap')
    }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
