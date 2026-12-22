@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist "C:\node.js\node.exe" set "PATH=C:\node.js;%PATH%"
node scripts\start-local.mjs --no-open
if errorlevel 1 goto failed
node --import tsx scripts\phone-version.mjs --phone %1
if errorlevel 1 goto failed
exit /b 0
:failed
pause
exit /b 1
