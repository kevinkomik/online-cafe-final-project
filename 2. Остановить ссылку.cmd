@echo off
chcp 65001 >nul
title CafeOnlain - stop public link
cd /d "%~dp0"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop-link.ps1" %*

echo.
pause >nul
