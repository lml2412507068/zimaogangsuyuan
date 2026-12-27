@echo off
chcp 65001 >nul
title 自贸港跨境商品溯源与存证系统
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" start.js
echo.
echo 服务已退出（正常停止请按 Ctrl+C）。
pause
