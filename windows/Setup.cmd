@echo off
powershell.exe -NoLogo -NoProfile -File "%~dp0Setup.ps1"
set "setup_exit=%errorlevel%"
pause
exit /b %setup_exit%
