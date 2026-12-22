@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist "C:\node.js\node.exe" (
  "C:\node.js\node.exe" scripts\start-local.mjs %*
) else (
  node scripts\start-local.mjs %*
)
if errorlevel 1 (
  pause
  exit /b 1
)
