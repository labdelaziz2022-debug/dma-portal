#Requires -Version 5.1
#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'

function Read-Setting([string]$Label, [string]$Default = '') {
    do {
        $prompt = if ($Default) { "$Label [$Default]" } else { $Label }
        $value = (Read-Host $prompt).Trim()
        if (!$value) { $value = $Default }
    } until ($value)
    $value
}

if (Get-Service -Name DmaPortal -ErrorAction SilentlyContinue) {
    throw 'DMA Portal is already installed. See README.md for upgrade instructions.'
}
if (!(Get-OdbcDriver -Name 'ODBC Driver 18 for SQL Server' -Platform '64-bit' -ErrorAction SilentlyContinue)) {
    throw 'Install the x64 Microsoft ODBC Driver 18 for SQL Server, then run Setup again.'
}
$destination = Join-Path $env:ProgramFiles 'DmaPortal'
if (Test-Path -LiteralPath $destination) {
    throw "A package already exists at $destination. Move it aside before running Setup again."
}
if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'Server\DmaPortal.Api.exe'))) {
    throw 'Extract the Windows release ZIP and run Setup.cmd from the extracted folder.'
}

Write-Host 'DMA Portal setup. Have your Windows service account, SQL login, and Active Directory details ready.'
$config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'server.example.json') -Raw | ConvertFrom-Json
$portalHost = Read-Setting 'Portal full DNS name'
$config.WindowsDeployment.PortalHost = $portalHost
$config.WindowsDeployment.PortalUrl = "https://${portalHost}:8443/"
$config.Kestrel.Endpoints.Https.Certificate.Subject = Read-Setting 'Installed HTTPS certificate subject' $portalHost
$sqlServer = Read-Setting 'SQL Server full DNS name'
$sqlPort = Read-Setting 'SQL TCP port' '1433'
$config.LegacySql.SQL_SERVER = $sqlServer
$config.LegacySql.SQL_PORT = $sqlPort
$config.LegacySql.SQL_ATDL_SERVER = Read-Setting 'PostTrade SQL Server full DNS name' $sqlServer
$config.LegacySql.SQL_ATDL_PORT = Read-Setting 'PostTrade SQL TCP port' $sqlPort
foreach ($target in @('Reporting', 'Archive')) {
    $connection = New-Object System.Data.SqlClient.SqlConnectionStringBuilder($config.ConnectionStrings.$target)
    $connection.DataSource = "$sqlServer,$sqlPort"
    $config.ConnectionStrings.$target = $connection.ConnectionString
}
$config.SqlAuthentication.Mode = 'SqlLogin'
$config.SqlAuthentication.Username = Read-Setting 'SQL Server login username'
$sqlCredential = Get-Credential -UserName $config.SqlAuthentication.Username -Message 'Enter the SQL Server login password.'
if (!$sqlCredential -or $sqlCredential.UserName -ne $config.SqlAuthentication.Username -or !$sqlCredential.Password.Length) {
    throw 'Enter a password for the specified SQL login.'
}
$config.SqlAuthentication.Password = $sqlCredential.GetNetworkCredential().Password
$config.Authentication.Ldap.Domain = Read-Setting 'Active Directory short domain name'
$config.Authentication.Windows.AllowedDomains = @($config.Authentication.Ldap.Domain)
$config.Authentication.Ldap.Server = Read-Setting 'LDAPS domain controller full DNS name'
$config.Authentication.Ldap.BaseDn = Read-Setting 'AD search base (for example DC=company,DC=local)'
$config.WindowsDeployment.ServiceAccount = Read-Setting 'Windows service username (DOMAIN\username)'
$serviceCredential = Get-Credential -UserName $config.WindowsDeployment.ServiceAccount -Message 'Enter the Windows service account password.'
if (!$serviceCredential -or $serviceCredential.UserName -ne $config.WindowsDeployment.ServiceAccount -or !$serviceCredential.Password.Length) {
    throw 'Enter a password for the specified Windows service account.'
}
$config.Authentication.SuperAdmin.Username = Read-Setting 'Portal administrator username' 'admin'
$adminPassword = Read-Host 'New portal administrator password (14 to 128 characters)' -AsSecureString
if ($adminPassword.Length -lt 14 -or $adminPassword.Length -gt 128) {
    throw 'Choose a portal administrator password between 14 and 128 characters.'
}
$config.Authentication.SuperAdmin.InitialPassword = [pscredential]::new('bootstrap', $adminPassword).GetNetworkCredential().Password

[void](New-Item -Path $destination -ItemType Directory)
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Server') -Destination $destination -Recurse
& (Join-Path $PSScriptRoot 'Install-Service.ps1') -Settings $config -ReleaseDirectory $destination -Credential $serviceCredential
Start-Service DmaPortal
Write-Host "Windows service started. Check ${portalHost}:8443/health/ready over HTTPS before signing in."
Write-Host "Portal URL: $($config.WindowsDeployment.PortalUrl)"
Write-Host 'After first login, remove InitialPassword from %ProgramData%\DmaPortal\Config\server.json and restart the service.'
