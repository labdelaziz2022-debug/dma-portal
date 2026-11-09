@echo off
setlocal
cd /d "%~dp0"
title EFG ET Portal - SQL
start "" powershell.exe -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 5; Start-Process 'http://localhost:5173'"
call npm.cmd run dev:sql
if errorlevel 1 (
  echo.
  echo The portal could not start. Review the message above.
  pause
)
endlocal
