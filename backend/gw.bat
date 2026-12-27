@echo off
chcp 65001 >nul
title 自贸港存证 · 网关与控制台 (8080)
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" gateway.js
echo.
echo 网关已退出。
pause
