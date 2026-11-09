# Run once from an elevated PowerShell window. Only the Vite frontend is exposed.
$ErrorActionPreference = 'Stop'
$ruleName = 'EFG ET Portal LAN (TCP 5173)'
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existing) {
    Set-NetFirewallRule -DisplayName $ruleName -Enabled True -Profile Private -Action Allow
} else {
    New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5173 -Profile Private | Out-Null
}
Write-Host 'Windows Private-network access is enabled for EFG ET Portal on TCP 5173.' -ForegroundColor Green
Write-Host 'Backend ports 4000 and 4001 remain unexposed.'
