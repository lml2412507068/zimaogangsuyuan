@echo off
setlocal
title FTZ Trace and Notary System
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" start.js
echo.
echo Service stopped. Press any key to close this window...
pause >nul
