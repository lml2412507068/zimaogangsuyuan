@echo off
chcp 65001 >nul
title 自贸港存证 · N2 海口海关节点 (7002)
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" node.js N2
echo.
echo N2 节点已退出。
pause
