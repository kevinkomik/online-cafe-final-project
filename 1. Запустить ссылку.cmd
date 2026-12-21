@echo off
chcp 65001 >nul
title CafeOnlain - start site and public link
cd /d "%~dp0"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0public-link.ps1" %*

echo.
pause >nul
