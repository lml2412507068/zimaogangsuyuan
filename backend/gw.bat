@echo off
setlocal
title FTZ Trace - Gateway and Console (8080)
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" gateway.js
echo.
echo Gateway stopped. Press any key to close this window...
pause >nul
