#Requires -Version 5.1
#Requires -RunAsAdministrator
[CmdletBinding(DefaultParameterSetName = 'File')]
param(
    [Parameter(Mandatory, ParameterSetName = 'File')][string]$ConfigPath,
    [Parameter(Mandatory, ParameterSetName = 'Settings')][pscustomobject]$Settings,
    [string]$ReleaseDirectory = $PSScriptRoot,
    [System.Management.Automation.PSCredential]$Credential
)

$ErrorActionPreference = 'Stop'
$name = 'DmaPortal'
if (Get-Service -Name $name -ErrorAction SilentlyContinue) {
    throw "The $name service already exists. Use the upgrade procedure in README.md."
}

$root = (Get-Item -LiteralPath $ReleaseDirectory).FullName
$server = Join-Path $root 'Server'
$exe = Join-Path $server 'DmaPortal.Api.exe'
foreach ($file in @($exe, (Join-Path $server 'reporting\node.exe'), (Join-Path $server 'wwwroot\index.html'))) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Incomplete release. Missing $file." }
}

$config = if ($PSCmdlet.ParameterSetName -eq 'File') { Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json } else { $Settings }
$account = $config.WindowsDeployment.ServiceAccount
if ($account -notmatch '^[^\\]+\\[^\\]+$' -or $account -eq 'EXAMPLE\svc_dma_portal' -or $account.EndsWith('$')) {
    throw 'Configure a dedicated DOMAIN\service-user account in WindowsDeployment.ServiceAccount.'
}
$sid = (New-Object System.Security.Principal.NTAccount($account)).Translate([System.Security.Principal.SecurityIdentifier])
$configuredPassword = $config.WindowsDeployment.ServiceAccountPassword
if (!$Credential -and $configuredPassword) {
    try {
        $password = ConvertTo-SecureString -String $configuredPassword -ErrorAction Stop
        $Credential = [System.Management.Automation.PSCredential]::new($account, $password)
    } catch {
        throw 'Cannot decrypt WindowsDeployment.ServiceAccountPassword. Generate it on this server as the Windows user running this installer.'
    }
}
if (!$Credential) { $Credential = Get-Credential -UserName $account -Message 'Enter the Windows service account password for Service Control Manager.' }
# The password is only needed by the installer. Keep it out of the runtime configuration.
$config.WindowsDeployment.PSObject.Properties.Remove('ServiceAccountPassword')
if (!$Credential -or $Credential.UserName -ne $account) { throw 'The supplied credential must match WindowsDeployment.ServiceAccount.' }

$state = $config.WindowsDeployment.DataDirectory
if ($state -notmatch '^[A-Za-z]:\\' -or $state -eq [IO.Path]::GetPathRoot($state)) {
    throw 'Configure a dedicated absolute local data directory.'
}
$configDirectory = Join-Path $env:ProgramData 'DmaPortal\Config'
$privateConfig = Join-Path $configDirectory 'server.json'
if (Test-Path -LiteralPath $privateConfig) { throw 'An installed configuration already exists. It must be preserved.' }

function Set-PrivateDirectory([string]$Directory, $ServiceRights) {
    [void](New-Item -Path $Directory -ItemType Directory -Force)
    $item = Get-Item -LiteralPath $Directory
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "A normal directory is required at $Directory." }
    $acl = Get-Acl -LiteralPath $Directory
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($rule in @($acl.Access)) { $acl.RemoveAccessRuleAll($rule) }
    $acl.SetOwner((New-Object System.Security.Principal.SecurityIdentifier('S-1-5-32-544')))
    $inherit = [System.Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
    $system = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-18')
    $admins = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-32-544')
    foreach ($principal in @($system, $admins, $sid)) {
        $rights = if ($principal -eq $sid) { $ServiceRights } else { 'FullControl' }
        $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($principal, $rights, $inherit, 'None', 'Allow')
        $acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $Directory -AclObject $acl
}

# Reuse of existing portal state is an explicit administrator migration after installation.
if ((Test-Path -LiteralPath $state) -and (Get-ChildItem -LiteralPath $state -Force | Select-Object -First 1)) {
    throw 'For a new installation, use an empty data directory.'
}
Set-PrivateDirectory $state 'Modify'
Set-PrivateDirectory $configDirectory 'ReadAndExecute'

function New-SigningKey {
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = New-Object byte[] 48
        $rng.GetBytes($bytes)
        [Convert]::ToBase64String($bytes)
    } finally { $rng.Dispose() }
}
if (!$config.Authentication.DemoSecret) { $config.Authentication.DemoSecret = New-SigningKey }
if (!$config.Legacy.GatewaySecret) { $config.Legacy.GatewaySecret = New-SigningKey }
$config | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $privateConfig -Encoding UTF8

$binary = '"{0}" --environment Production --WindowsDeployment:ConfigPath "{1}"' -f $exe, $privateConfig
try {
    New-Service -Name $name -DisplayName 'DMA Portal' -Description 'DMA Portal HTTPS API and SQL reporting' `
        -BinaryPathName $binary -Credential $Credential -StartupType Automatic | Out-Null
} catch {
    Remove-Item -LiteralPath $privateConfig
    throw
}
Write-Output "Installed $name under $account. Start the service after granting certificate private-key access and SQL permissions."
