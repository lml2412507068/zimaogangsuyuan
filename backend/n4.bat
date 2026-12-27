@echo off
chcp 65001 >nul
title 自贸港存证 · N4 监管备份节点 (7004)
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" node.js N4
echo.
echo N4 节点已退出。
pause
