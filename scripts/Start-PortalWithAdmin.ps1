# Initial bootstrap on the API host. Configure Portal SQL and OIDC through host settings first.
param([Parameter(Mandatory=$true)][string]$ApiDll, [string]$Username = 'superadmin')
$ErrorActionPreference = 'Stop'
$resolvedApi = (Resolve-Path $ApiDll).Path
$securePassword = Read-Host 'Initial super administrator passphrase (14-128 characters)' -AsSecureString
$pointer = [IntPtr]::Zero
$previousPassword = $env:Authentication__SuperAdmin__InitialPassword
$previousUsername = $env:Authentication__SuperAdmin__Username
try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $initialPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    if ($initialPassword.Length -lt 14 -or $initialPassword.Length -gt 128) { throw 'Use 14-128 characters.' }
    $env:Authentication__SuperAdmin__Username = $Username
    $env:Authentication__SuperAdmin__InitialPassword = $initialPassword
    Remove-Variable initialPassword
    Push-Location (Split-Path $resolvedApi)
    try { & dotnet $resolvedApi; if ($LASTEXITCODE -ne 0) { throw 'Portal process exited unsuccessfully.' } }
    finally { Pop-Location }
} finally {
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    $env:Authentication__SuperAdmin__InitialPassword = $previousPassword
    $env:Authentication__SuperAdmin__Username = $previousUsername
    $securePassword.Dispose()
}
