@echo off
setlocal
title FTZ Trace - N2 Haikou Customs Node (7002)
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" node.js N2
echo.
echo N2 node stopped. Press any key to close this window...
pause >nul
