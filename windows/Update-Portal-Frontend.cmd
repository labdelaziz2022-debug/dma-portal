@echo off
setlocal
set "DMA_UPDATE_SCRIPT=%~dp0Update-Portal-Frontend.ps1"
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList ('-NoProfile -NoExit -File ' + [char]34 + $env:DMA_UPDATE_SCRIPT + [char]34)"
if errorlevel 1 pause
