@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist "C:\node.js\node.exe" set "PATH=C:\node.js;%PATH%"
node scripts\release.mjs rollback
if errorlevel 1 pause
