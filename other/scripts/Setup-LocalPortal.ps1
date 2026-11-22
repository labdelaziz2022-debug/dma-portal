param([Parameter(Mandatory=$true)][ValidateSet('Install','Start')][string]$Mode, [switch]$Configure)
$ErrorActionPreference = 'Stop'
$rootCandidates = @(
    [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
    [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
    [IO.Path]::GetFullPath($PSScriptRoot)
)
$root = $rootCandidates | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'package.json') } | Select-Object -First 1
if (-not $root) { throw "Cannot find the DMA Portal root beside $PSScriptRoot. Download and extract the complete repository first." }
Set-Location -LiteralPath $root
foreach ($requiredPath in @('frontend/client/package.json','backend/server/package.json','backend/DmaPortal.Api/DmaPortal.Api.csproj')) {
    if (-not (Test-Path -LiteralPath (Join-Path $root $requiredPath))) { throw "Required project file is missing: $requiredPath. Download and extract the latest complete repository." }
}
$configPath = Join-Path $env:LOCALAPPDATA 'DMA-Portal\local-config.json'
function Run-Checked([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE." }
}
function Ask([string]$Label, [string]$Default) {
    $value = $Default
    if ($Configure) { $value = Read-Host "$Label [$Default]" }
    if ([string]::IsNullOrWhiteSpace($value)) { $value = $Default }
    if ([string]::IsNullOrWhiteSpace($value)) { throw "$Label is missing. Set it in $configPath or run this script with -Mode Install -Configure once." }
    return $value.Trim()
}
function Ask-Optional([string]$Label, [string]$Default) {
    $value = $Default
    if ($Configure) { $value = Read-Host "$Label [$Default]" }
    if ([string]::IsNullOrWhiteSpace($value)) { return $Default }
    if ($value.Trim() -eq '-') { return '' }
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
        $trustSql = 'no'
        $portalDb = ''
        $portalServer = ''
        $sqlDriver = 'ODBC Driver 18 for SQL Server'
        $domain = $env:USERDOMAIN
        $sqlServer = 'EFGDMADB-DAG.UAE.EFG-Hermes.local'
        if ($env:SQL_SERVER) { $sqlServer = $env:SQL_SERVER }
        $database = 'DMA'
        $folder = Join-Path $env:LOCALAPPDATA 'DMA-Portal\certificates\ad'
        if ($old) { $server=$old.AdServer; $domain=$old.AdDomain; $baseDn=$old.AdBaseDn; $sqlServer=$old.SqlServer; $database=$old.SqlDatabase; $folder=$old.CertificateFolder }
        if ($sqlServer -and $sqlServer.Trim() -in @('EFG-DMADB02','EFGDMADB-AG','UAE-DMADBN01','UAE-DMADBN02')) { $sqlServer = 'EFGDMADB-DAG.UAE.EFG-Hermes.local' }
        if ($old.SqlTrustServerCertificate -eq $true) { $trustSql = 'yes' }
        if ($old.PortalDatabase) { $portalDb = $old.PortalDatabase }
        if ($old.PortalServer) { $portalServer = $old.PortalServer }
        if ($old.SqlDriver) { $sqlDriver = $old.SqlDriver }
        if (-not $Configure) { Write-Host 'Installing with saved settings and Windows environment defaults; no configuration prompts.' }
        $settings = [ordered]@{
            AdServer = Ask 'AD controller DNS name (LDAPS port 636)' $server
            AdDomain = Ask 'AD login domain' $domain
            AdBaseDn = Ask 'AD base DN (example DC=company,DC=local)' $baseDn
            SqlServer = Ask 'SQL server or listener name' $sqlServer
            SqlDatabase = Ask 'Existing Orders SQL database' $database
            SqlDriver = Ask '64-bit ODBC driver name' $sqlDriver
            PortalDatabase = Ask-Optional 'Separate portal settings database (blank keeps default, - disables; enter DMA_Portal only after creating its schema)' $portalDb
            CertificateFolder = Ask 'Folder for AD root/intermediate public CA certificates' $folder
        }
        if ($settings.PortalDatabase) {
            $settings.PortalServer = Ask-Optional 'Portal database SQL server (blank = same as Orders SQL server)' $portalServer
        }
        # Persist the local SQL view identifier without publishing company infrastructure in source.
        $settings.SqlCurrencyRatesView = $env:SQL_CURRENCY_RATES_VIEW
        if (-not $settings.SqlCurrencyRatesView -and $old.SqlCurrencyRatesView) { $settings.SqlCurrencyRatesView = $old.SqlCurrencyRatesView }
        # A login pasted by mistake must not become the configured NetBIOS domain.
        $settings.AdDomain = ($settings.AdDomain -split '\\')[0]
        $settings.AdServer = $settings.AdServer -replace '^\\\\',''
        if ($settings.AdDomain -notmatch '^[A-Za-z0-9_-]+$') { throw 'AD login domain must be a NetBIOS domain only, without a username.' }
        $trustAnswer = Ask 'Trust SQL server certificate for local testing? Match the SSMS setting (yes/no)' $trustSql
        if ($trustAnswer -notin @('yes','no')) { throw 'Enter yes or no for SQL certificate trust.' }
        $settings.SqlTrustServerCertificate = ($trustAnswer -eq 'yes')
        if ($settings.SqlTrustServerCertificate) { Write-Host 'Local testing: SQL encryption stays enabled; SQL certificate verification is bypassed. Use a trusted SQL certificate for deployment.' }
        if (-not [IO.Path]::IsPathRooted($settings.CertificateFolder)) { throw 'Certificate folder must be an absolute path.' }
        New-Item -ItemType Directory -Path (Split-Path $configPath -Parent) -Force | Out-Null
        New-Item -ItemType Directory -Path $settings.CertificateFolder -Force | Out-Null
        $settings | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding UTF8
        Run-Checked 'npm.cmd' @('ci','--prefix','frontend/client')
        Run-Checked 'npm.cmd' @('ci','--prefix','backend/server')
        Run-Checked 'dotnet.exe' @('restore','backend/DmaPortal.Api/DmaPortal.Api.csproj')
        Run-Checked 'dotnet.exe' @('dev-certs','https','--trust')
        Write-Host "Installed. Copy your AD root and intermediate public .cer/.crt/.pem certificates into: $($settings.CertificateFolder)"
        Write-Host 'Then run Start-DMA-Portal.bat. Local test administrator: admin / admin123.'
        Write-Host 'SQL requires Microsoft ODBC Driver 18 for SQL Server and SQL permission for your Windows account.'
    } else {
        if (-not (Test-Path -LiteralPath $configPath)) { throw 'Run Install-DMA-Portal.bat first.' }
        $settings = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
        # Approved reporting-server move. Preserve all other local settings and
        # separately configured portal/ATDL servers.
        if ($settings.SqlServer -and $settings.SqlServer.Trim() -in @('EFG-DMADB02','EFGDMADB-AG','UAE-DMADBN01','UAE-DMADBN02')) {
            Copy-Item -LiteralPath $configPath -Destination "$configPath.before-dag-migration.bak" -ErrorAction Stop
            $settings.SqlServer = 'EFGDMADB-DAG.UAE.EFG-Hermes.local'
            $settings | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding UTF8
            Write-Host 'Main reporting SQL server updated to EFGDMADB-DAG.UAE.EFG-Hermes.local.'
        }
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
        if (-not $env:SQL_CURRENCY_RATES_VIEW -and $settings.SqlCurrencyRatesView) { $env:SQL_CURRENCY_RATES_VIEW = $settings.SqlCurrencyRatesView }
        $fxFile = Join-Path $env:LOCALAPPDATA 'DMA-Portal\usd-rates.json'
        if (-not $env:MARKET_USD_RATES_FILE -and (Test-Path -LiteralPath $fxFile)) { $env:MARKET_USD_RATES_FILE = $fxFile }
        $env:SQL_DRIVER = 'ODBC Driver 18 for SQL Server'
        if ($settings.SqlDriver) { $env:SQL_DRIVER = $settings.SqlDriver }
        if ($settings.AdDomain -notmatch '^[A-Za-z0-9_-]+$') { throw 'Run Install again: AD login domain must contain only the domain, without a username.' }
        $arch = & node.exe -p 'process.arch'
        if ($arch -ne 'x64') { throw 'Install 64-bit Node.js for the native Windows SQL driver.' }
        $drivers = @(Get-OdbcDriver -Platform '64-bit' | Where-Object Name -eq $env:SQL_DRIVER)
        if ($drivers.Count -eq 0) { throw "Install the 64-bit $env:SQL_DRIVER driver or correct the driver name in Install." }
        # Explicit environment override takes precedence for a one-session diagnostic.
        if (-not $env:SQL_TRUST_SERVER_CERTIFICATE) {
            $env:SQL_TRUST_SERVER_CERTIFICATE = 'false'
            if ($settings.SqlTrustServerCertificate -eq $true) { $env:SQL_TRUST_SERVER_CERTIFICATE = 'true' }
        }
        $env:SQL_ENCRYPT = 'true'
        $env:SQL_MULTI_SUBNET_FAILOVER = 'true'
        $env:SQL_CONNECTION_TIMEOUT_MS = '30000'
        if ($settings.PortalDatabase) {
            if ($settings.PortalDatabase -notmatch '^[A-Za-z0-9_]+$') { throw 'Invalid portal database name.' }
            if ($settings.PortalDatabase -in @('DMA','Arch_dma','DMAstream','Arch_dmastream','BS')) { throw 'Portal settings must use a separate database, not a trading database.' }
            $builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
            $builder['Data Source'] = $settings.SqlServer
            if ($settings.PortalServer) { $builder['Data Source'] = $settings.PortalServer }
            $builder['Initial Catalog'] = $settings.PortalDatabase
            $builder['Integrated Security'] = $true
            $builder['Encrypt'] = $true
            $builder['TrustServerCertificate'] = ($env:SQL_TRUST_SERVER_CERTIFICATE -eq 'true')
            $builder['MultiSubnetFailover'] = $true
            $builder['Connect Timeout'] = 30
            $env:ConnectionStrings__Portal = $builder.ConnectionString
        } else {
            Write-Host 'Portal administrator/users/settings will be saved to private JSON storage.'
        }
        $env:Authentication__SuperAdmin__Username = 'admin'
        $env:Authentication__SuperAdmin__InitialPassword = 'admin123'
        $env:Authentication__SuperAdmin__AllowLocalTestPassword = 'true'
        Write-Host 'Starting. Open https://localhost:7443 when the API reports it is listening. Stop with Ctrl+C.'
        Write-Host 'Local test login: admin / admin123. Existing persistent administrator passwords are not reset.'
        Run-Checked 'npm.cmd' @('run','dev:ldap')
    }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
