@echo off
setlocal
pushd "%~dp0"
powershell.exe -NoProfile -File "%~dp0scripts\Setup-LocalPortal.ps1" -Mode Install
set "result=%errorlevel%"
popd
if not "%result%"=="0" echo DMA Portal failed. Read the message above.
pause
exit /b %result%
