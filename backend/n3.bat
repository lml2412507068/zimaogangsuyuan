@echo off
setlocal
title FTZ Trace - N3 Bonded Warehouse Node (7003)
cd /d "%~dp0"
set NODE_OPTIONS=
set "NODE_BIN=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"

"%NODE_BIN%" node.js N3
echo.
echo N3 node stopped. Press any key to close this window...
pause >nul
