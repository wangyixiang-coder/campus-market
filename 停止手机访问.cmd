@echo off
setlocal
cd /d "%~dp0"
if exist "C:\node.js\node.exe" set "PATH=C:\node.js;%PATH%"
node -e "require('node:fs').rmSync('.campus-phone',{force:true})"
if errorlevel 1 pause
