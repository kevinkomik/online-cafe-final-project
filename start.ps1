# Запуск приложения «Кафе «Тёплый угол»» (production-подобный режим):
# поднимает портативный PostgreSQL (если не запущен) и Django, который отдаёт
# собранный React из frontend/dist.
#
#   .\start.ps1
#
# Сайт: http://127.0.0.1:8000
# API:  http://127.0.0.1:8000/api/
# Админка Django: http://127.0.0.1:8000/django-admin/

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$pgBin = Join-Path $root "tools\pg\pgsql\bin"
$pgData = Join-Path $root "data\pgdata"
$frontendIndex = Join-Path $root "frontend\dist\index.html"

function Test-Port([int]$port) {
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $client.Connect("127.0.0.1", $port)
        $client.Close()
        return $true
    } catch {
        return $false
    }
}

if (-not (Test-Path (Join-Path $pgBin "postgres.exe"))) {
    Write-Host "PostgreSQL не найден в tools\pg." -ForegroundColor Red
    Write-Host "Установите PostgreSQL и укажите параметры в backend\.env," -ForegroundColor Yellow
    Write-Host "либо распакуйте портативную сборку в tools\pg (см. README)." -ForegroundColor Yellow
    exit 1
}

if (-not (Test-Path $pgData)) {
    Write-Host "Первый запуск: инициализирую кластер PostgreSQL..." -ForegroundColor Cyan
    New-Item -ItemType Directory -Force -Path (Split-Path $pgData) | Out-Null
    & "$pgBin\initdb.exe" -D $pgData -U cafe -A trust --encoding=UTF8 --no-locale | Out-Null
    Add-Content -Path (Join-Path $pgData "postgresql.conf") -Value "`nport = 5433`nlisten_addresses = '127.0.0.1'`n"
}

if (-not (Test-Port 5433)) {
    Write-Host "Запускаю PostgreSQL на порту 5433..." -ForegroundColor Cyan
    Start-Process -FilePath (Join-Path $pgBin "postgres.exe") `
        -ArgumentList @("-D", $pgData) -WindowStyle Hidden
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-Port 5433) { break }
    }
    if (-not (Test-Port 5433)) {
        Write-Host "Не удалось запустить PostgreSQL. Смотрите data\pg.log" -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "PostgreSQL уже запущен на порту 5433." -ForegroundColor Green
}

if (-not (Test-Path $frontendIndex)) {
    Write-Host "Фронтенд не собран. Выполните:" -ForegroundColor Yellow
    Write-Host "  cd frontend" -ForegroundColor Yellow
    Write-Host "  pnpm install" -ForegroundColor Yellow
    Write-Host "  pnpm build" -ForegroundColor Yellow
    Write-Host "Пока запускаю только API." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "  Сайт:    http://127.0.0.1:8000" -ForegroundColor Green
Write-Host "  API:     http://127.0.0.1:8000/api/" -ForegroundColor Green
Write-Host "  Django:  http://127.0.0.1:8000/django-admin/" -ForegroundColor Green
Write-Host "  Вход:    admin@cafe.ru / admin12345  (админ)" -ForegroundColor Green
Write-Host "           client@cafe.ru / client12345 (клиент)" -ForegroundColor Green
Write-Host ""

Set-Location (Join-Path $root "backend")
python manage.py runserver 127.0.0.1:8000
