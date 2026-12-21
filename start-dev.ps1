# Режим разработки: PostgreSQL + Django (API :8000) + Vite (UI :5173, hot reload).
#
#   .\start-dev.ps1
#
# UI:  http://127.0.0.1:5173  (проксирует /api и /media на :8000)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$pgBin = Join-Path $root "tools\pg\pgsql\bin"
$pgData = Join-Path $root "data\pgdata"

function Test-Port([int]$port) {
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $client.Connect("127.0.0.1", $port)
        $client.Close()
        return $true
    } catch { return $false }
}

if (-not (Test-Port 5433)) {
    Write-Host "Запускаю PostgreSQL..." -ForegroundColor Cyan
    Start-Process -FilePath (Join-Path $pgBin "postgres.exe") `
        -ArgumentList @("-D", $pgData) -WindowStyle Hidden
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-Port 5433) { break }
    }
}

Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$root\backend'; python manage.py runserver 127.0.0.1:8000"
)

$node = "C:\Users\Admin\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
$pnpm = "C:\Users\Admin\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.mjs"

Write-Host "UI: http://127.0.0.1:5173" -ForegroundColor Green
Set-Location (Join-Path $root "frontend")
if (Get-Command pnpm -ErrorAction SilentlyContinue) {
    pnpm dev
} elseif (Test-Path $node) {
    & $node $pnpm dev
} else {
    npm run dev
}
