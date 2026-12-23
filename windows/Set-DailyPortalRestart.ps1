#Requires -RunAsAdministrator
#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$taskName = 'DmaPortal-Daily-Restart-UTC'
$null = Get-Service -Name DmaPortal
$next = [DateTime]::UtcNow.Date.AddHours(1)
if ($next -le [DateTime]::UtcNow) { $next = $next.AddDays(1) }
# A trailing Z synchronizes the trigger across time zones, including DST changes.
$trigger = New-ScheduledTaskTrigger -Daily -At $next.ToLocalTime()
$trigger.StartBoundary = $next.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", [Globalization.CultureInfo]::InvariantCulture)
$exe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$action = New-ScheduledTaskAction -Execute $exe -Argument '-NoProfile -NonInteractive -Command "$ErrorActionPreference = ''Stop''; Restart-Service -Name DmaPortal; Start-Sleep -Seconds 10; if ((Get-Service -Name DmaPortal).Status -ne ''Running'') { throw ''DmaPortal did not stay running'' }"'
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
$null = Register-ScheduledTask -TaskName $taskName -Trigger $trigger -Action $action -Settings $settings -Principal $principal -Description 'Restart DMA Portal daily at 01:00 GMT.' -Force
$info = Get-ScheduledTaskInfo -TaskName $taskName
if ($info.NextRunTime.ToUniversalTime().ToString('HH:mm') -ne '01:00') {
    Disable-ScheduledTask -TaskName $taskName | Out-Null
    throw 'Daily restart disabled because Windows did not report a 01:00 GMT trigger.'
}
Write-Host "Daily restart enabled at 01:00 GMT. Next run in server local time: $($info.NextRunTime)"
