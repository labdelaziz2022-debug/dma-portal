@echo off
setlocal
pushd "%~dp0"
rem Apply RemoteSigned only to this child process; domain policy still takes precedence.
rem Unblock only the portal setup script from this downloaded package.
set "DMA_PORTAL_SETUP=%~dp0scripts\Setup-LocalPortal.ps1"
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -Command "try { $ErrorActionPreference = 'Stop'; $policy = Get-ExecutionPolicy; if ($policy -eq 'Restricted' -or $policy -eq 'AllSigned') { throw 'Company PowerShell policy blocks this unsigned setup script. Ask IT to approve or sign it.' }; Unblock-File -LiteralPath $env:DMA_PORTAL_SETUP; & $env:DMA_PORTAL_SETUP -Mode Install; if (-not $?) { exit 1 } } catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }"
set "result=%errorlevel%"
popd
if not "%result%"=="0" echo DMA Portal failed. Read the message above.
pause
exit /b %result%
