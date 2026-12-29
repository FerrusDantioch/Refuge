@echo off
chcp 65001 >nul
setlocal
set "EXE=%~dp0dist\Refuge-win32-x64\Refuge.exe"
if exist "%EXE%" (
  start "" "%EXE%"
) else (
  call npm.cmd --prefix "%~dp0" start
)
