@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist "C:\node.js\node.exe" set "PATH=C:\node.js;%PATH%"
node scripts\start-local.mjs --no-open
if errorlevel 1 goto failed
echo 正在开通跨网络访问，请保持电脑联网。按 Ctrl+C 或双击「停止好友试用」可关闭。
node --import tsx scripts\friends.mjs
if errorlevel 1 goto failed
exit /b 0
:failed
pause
exit /b 1
