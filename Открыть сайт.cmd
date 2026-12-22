@echo off
rem CafeOnlain - open the site in a browser.
rem All Russian text lives in open-site.ps1: cmd.exe misreads Cyrillic
rem in .cmd files and tries to run the broken text as commands.
chcp 65001 >nul
title CafeOnlain - open site
cd /d "%~dp0"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0open-site.ps1" %*

rem Keep the window open only when something went wrong, so the message
rem can be read. On success the browser is already open and the window
rem closes by itself.
if errorlevel 1 (
    echo.
    pause >nul
)
