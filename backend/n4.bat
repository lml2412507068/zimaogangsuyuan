@echo off
setlocal
title FTZ Trace - N4 Supervision Backup Node (7004)
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" node.js N4
echo.
echo N4 node stopped. Press any key to close this window...
pause >nul
