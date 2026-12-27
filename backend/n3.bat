@echo off
chcp 65001 >nul
title 自贸港存证 · N3 保税仓储节点 (7003)
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" node.js N3
echo.
echo N3 节点已退出。
pause
