@echo off
cd /d "%~dp0"
start "Cafe server - keep this window open" powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1"
echo Starting the cafe website...
for /L %%i in (1,1,30) do (
    powershell.exe -NoProfile -Command "try { $r=Invoke-WebRequest 'http://127.0.0.1:8000/' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
    if not errorlevel 1 (
        start "" "http://127.0.0.1:8000/"
        exit /b 0
    )
    timeout /t 1 /nobreak >nul
)
echo Site did not start. Check the Cafe server window for errors.
pause
exit /b 1
