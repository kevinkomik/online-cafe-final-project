# Запускает сайт «КафеОнлайн» и создаёт публичную ссылку (Cloudflare Quick Tunnel).
# Обычно запускается через «1. Запустить ссылку.cmd» — двойным щелчком.
#
#   .\public-link.ps1              # поднять сайт, создать ссылку, открыть браузер
#   .\public-link.ps1 -NoBrowser   # не открывать браузер

param(
    [switch]$NoBrowser
)

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$ErrorActionPreference = "Continue"

$root = $PSScriptRoot
$cloudflared = Join-Path $root "tools\cloudflared.exe"
$logsDir = Join-Path $root "tools\logs"
$tunnelLog = Join-Path $logsDir "tunnel.log"
$tunnelOut = Join-Path $logsDir "tunnel.out.log"
$linkFile = Join-Path $root "ПУБЛИЧНАЯ-ССЫЛКА.txt"

# Порт, на котором работает витрина (Vite). Через неё же идёт /api к серверу.
$sitePort = 5173

New-Item -ItemType Directory -Force -Path $logsDir | Out-Null

function Test-Port([int]$port) {
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $client.Connect("127.0.0.1", $port)
        $client.Close()
        return $true
    } catch { return $false }
}

function Show-Banner {
    Write-Host "==============================================================" -ForegroundColor DarkCyan
    Write-Host "   КАФЕОНЛАЙН — запуск сайта и публичной ссылки" -ForegroundColor Cyan
    Write-Host "==============================================================" -ForegroundColor DarkCyan
    Write-Host ""
}

Clear-Host
Show-Banner

# --- 1. Проверяем Docker -------------------------------------------------
Write-Host "[1/4] Проверяю Docker..." -ForegroundColor Cyan
$dockerOk = $false
try {
    $null = docker version --format "{{.Server.Version}}" 2>$null
    if ($LASTEXITCODE -eq 0) { $dockerOk = $true }
} catch { }

if (-not $dockerOk) {
    Write-Host ""
    Write-Host "  Docker не запущен." -ForegroundColor Red
    Write-Host "  Откройте «Docker Desktop» из меню «Пуск» и дождитесь," -ForegroundColor Yellow
    Write-Host "  пока значок кита внизу справа перестанет мигать." -ForegroundColor Yellow
    Write-Host "  Затем запустите этот файл снова." -ForegroundColor Yellow
    Write-Host ""
    Read-Host "  Нажмите Enter, чтобы закрыть"
    exit 1
}
Write-Host "      Docker работает" -ForegroundColor Green

# --- 2. Поднимаем контейнеры --------------------------------------------
Write-Host "[2/4] Запускаю сайт (это может занять до минуты)..." -ForegroundColor Cyan
Push-Location $root
$up = docker compose up -d 2>&1 | Out-String
Pop-Location
if ($LASTEXITCODE -ne 0) {
    Write-Host "      Docker ответил ошибкой:" -ForegroundColor Red
    Write-Host $up -ForegroundColor DarkRed
    Read-Host "  Нажмите Enter, чтобы закрыть"
    exit 1
}

# Ждём, пока витрина начнёт отвечать
$siteReady = $false
for ($i = 0; $i -lt 90; $i++) {
    if (Test-Port $sitePort) {
        try {
            $r = Invoke-WebRequest -Uri "http://127.0.0.1:$sitePort/" -UseBasicParsing -TimeoutSec 3
            if ($r.StatusCode -eq 200) { $siteReady = $true; break }
        } catch { }
    }
    Start-Sleep -Milliseconds 1000
}

if (-not $siteReady) {
    Write-Host ""
    Write-Host "  Сайт не поднялся за 90 секунд." -ForegroundColor Red
    Write-Host "  Проверьте состояние командой:  docker compose ps" -ForegroundColor Yellow
    Write-Host "  Если контейнеры не запущены, выполните:" -ForegroundColor Yellow
    Write-Host "      docker compose up -d --build" -ForegroundColor Yellow
    Read-Host "  Нажмите Enter, чтобы закрыть"
    exit 1
}
Write-Host "      Сайт работает: http://127.0.0.1:$sitePort" -ForegroundColor Green

# --- 3. Создаём туннель --------------------------------------------------
if (-not (Test-Path $cloudflared)) {
    Write-Host ""
    Write-Host "  НЕ НАЙДЕН tools\cloudflared.exe" -ForegroundColor Red
    Write-Host "  Скачайте его командой:" -ForegroundColor Yellow
    Write-Host "      Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile 'tools\cloudflared.exe'" -ForegroundColor Yellow
    Read-Host "  Нажмите Enter, чтобы закрыть"
    exit 1
}

Write-Host "[3/4] Создаю публичную ссылку..." -ForegroundColor Cyan

# Старый туннель закрываем, иначе получим две ссылки и путаницу
$old = Get-Process cloudflared -ErrorAction SilentlyContinue
if ($old) {
    $old | Stop-Process -Force
    Write-Host "      Старый туннель закрыт (прежняя ссылка больше не работает)" -ForegroundColor DarkYellow
    Start-Sleep -Seconds 1
}

Remove-Item $tunnelLog -Force -ErrorAction SilentlyContinue
Remove-Item $tunnelOut -Force -ErrorAction SilentlyContinue

Start-Process -FilePath $cloudflared `
    -ArgumentList @("tunnel", "--url", "http://127.0.0.1:$sitePort", "--no-autoupdate") `
    -RedirectStandardError $tunnelLog `
    -RedirectStandardOutput $tunnelOut `
    -WindowStyle Hidden | Out-Null

$publicUrl = $null
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 1000
    foreach ($log in @($tunnelLog, $tunnelOut)) {
        if (-not (Test-Path $log)) { continue }
        $content = Get-Content $log -Raw -ErrorAction SilentlyContinue
        if (-not $content) { continue }
        $m = [regex]::Match($content, "https://[a-z0-9\-]+\.trycloudflare\.com")
        if ($m.Success) { $publicUrl = $m.Value; break }
    }
    if ($publicUrl) { break }
}

if (-not $publicUrl) {
    Write-Host ""
    Write-Host "  Не удалось получить ссылку." -ForegroundColor Red
    Write-Host "  Лог туннеля: $tunnelLog" -ForegroundColor Yellow
    Read-Host "  Нажмите Enter, чтобы закрыть"
    exit 1
}

$publicUrl | Out-File $linkFile -Encoding utf8
try { Set-Clipboard -Value $publicUrl } catch { }

Write-Host "      Ссылка создана" -ForegroundColor Green

# --- 4. Показываем результат ---------------------------------------------
Write-Host ""
Write-Host "==============================================================" -ForegroundColor Green
Write-Host "  ССЫЛКА ДЛЯ ПРЕПОДАВАТЕЛЯ" -ForegroundColor Green
Write-Host "  (уже скопирована в буфер обмена)" -ForegroundColor DarkGray
Write-Host ""
Write-Host "      $publicUrl" -ForegroundColor Yellow
Write-Host ""
Write-Host "==============================================================" -ForegroundColor Green
Write-Host "  На этом компьютере : http://127.0.0.1:$sitePort" -ForegroundColor Gray
Write-Host "  Администратор      : admin@cafe.ru  / admin12345" -ForegroundColor Gray
Write-Host "  Покупатель         : client@cafe.ru / client12345" -ForegroundColor Gray
Write-Host ""
Write-Host "  НЕ ЗАКРЫВАЙТЕ ЭТО ОКНО, пока ссылка нужна." -ForegroundColor Yellow
Write-Host "  Остановить: «2. Остановить ссылку.cmd» или закройте окно." -ForegroundColor Yellow
Write-Host "==============================================================" -ForegroundColor Green
Write-Host ""

# Ссылка живёт несколько секунд, пока Cloudflare её раздаёт по DNS.
if (-not $NoBrowser) {
    Write-Host "  Жду, пока ссылка станет доступна из интернета…" -ForegroundColor DarkGray
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Seconds 3
        try {
            $test = Invoke-WebRequest -Uri $publicUrl -UseBasicParsing -TimeoutSec 10
            if ($test.StatusCode -eq 200) { $ready = $true; break }
        } catch { }
    }
    if ($ready) {
        Write-Host "  Ссылка доступна. Открываю браузер…" -ForegroundColor Green
        Start-Process $publicUrl | Out-Null
    } else {
        Write-Host "  Ссылка ещё не ответила — откройте вручную через 10–20 секунд:" -ForegroundColor Yellow
        Write-Host "      $publicUrl" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "  Окно можно свернуть. Пока оно открыто — ссылка работает." -ForegroundColor DarkGray

# Держим окно живым; при закрытии гасим туннель
try {
    while ($true) { Start-Sleep -Seconds 20 }
} finally {
    Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
}
