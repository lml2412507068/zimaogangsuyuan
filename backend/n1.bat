@echo off
chcp 65001 >nul
title 自贸港存证 · N1 洋浦港主节点 (7001)
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" node.js N1
echo.
echo N1 节点已退出。
pause
