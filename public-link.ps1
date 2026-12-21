# Запускает сайт «КафеОнлайн» и создаёт публичную ссылку (Cloudflare Quick Tunnel).
# Обычно запускается через «1. Запустить ссылку.cmd» — двойным щелчком.
#
#   .\public-link.ps1              # запустить, показать ссылку, открыть в браузере
#   .\public-link.ps1 -NoBrowser   # не открывать браузер

param(
    [switch]$NoBrowser
)

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
$siteDir = Join-Path $root "release\КафеОнлайн"
$siteCmd = Join-Path $siteDir "Запустить сайт.cmd"
$cloudflared = Join-Path $root "tools\cloudflared.exe"
$logsDir = Join-Path $root "tools\logs"
$tunnelLog = Join-Path $logsDir "tunnel.log"

New-Item -ItemType Directory -Force -Path $logsDir | Out-Null

function Test-Port([int]$port) {
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $client.Connect("127.0.0.1", $port)
        $client.Close()
        return $true
    } catch { return $false }
}

function Find-SitePort {
    foreach ($port in 8000..8010) {
        if (Test-Port $port) {
            try {
                $response = Invoke-WebRequest -Uri "http://127.0.0.1:$port/" -UseBasicParsing -TimeoutSec 3
                if ($response.StatusCode -eq 200) { return $port }
            } catch { }
        }
    }
    return $null
}

Clear-Host
Write-Host "==============================================================" -ForegroundColor DarkCyan
Write-Host "   КАФЕОНЛАЙН — запуск сайта и публичной ссылки" -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor DarkCyan
Write-Host ""

# Если туннель уже был запущен — закрываем его, чтобы не плодить ссылки
$oldTunnels = Get-Process cloudflared -ErrorAction SilentlyContinue
if ($oldTunnels) {
    $oldTunnels | Stop-Process -Force
    Write-Host "Старый туннель закрыт (его ссылка больше не работает)." -ForegroundColor DarkYellow
    Start-Sleep -Seconds 1
}

Write-Host "[1/2] Запускаю сайт..." -ForegroundColor Cyan
$port = Find-SitePort
if (-not $port) {
    if (-not (Test-Path $siteCmd)) {
        Write-Host "НЕ НАЙДЕН файл: $siteCmd" -ForegroundColor Red
        exit 1
    }
    Start-Process -FilePath $siteCmd -ArgumentList "--no-browser" -WindowStyle Minimized | Out-Null
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Milliseconds 700
        $port = Find-SitePort
        if ($port) { break }
    }
}

if (-not $port) {
    Write-Host "Сайт не запустился. Попробуйте вручную: $siteCmd" -ForegroundColor Red
    exit 1
}
Write-Host "      Сайт работает: http://127.0.0.1:$port" -ForegroundColor Green

if (-not (Test-Path $cloudflared)) {
    Write-Host ""
    Write-Host "НЕ НАЙДЕН tools\cloudflared.exe" -ForegroundColor Red
    exit 1
}

Write-Host "[2/2] Создаю публичную ссылку..." -ForegroundColor Cyan
Remove-Item $tunnelLog -Force -ErrorAction SilentlyContinue

Start-Process -FilePath $cloudflared `
    -ArgumentList @("tunnel", "--url", "http://127.0.0.1:$port", "--no-autoupdate", "--protocol", "http2") `
    -RedirectStandardError $tunnelLog `
    -RedirectStandardOutput (Join-Path $logsDir "tunnel.out.log") `
    -WindowStyle Hidden | Out-Null

$publicUrl = $null
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 1000
    if (Test-Path $tunnelLog) {
        $content = Get-Content $tunnelLog -Raw -ErrorAction SilentlyContinue
        $match = [regex]::Match($content, "https://[a-z0-9\-]+\.trycloudflare\.com")
        if ($match.Success) { $publicUrl = $match.Value; break }
    }
}

if (-not $publicUrl) {
    Write-Host "Не удалось получить ссылку. Лог: $tunnelLog" -ForegroundColor Red
    exit 1
}

ipconfig /flushdns | Out-Null
$publicUrl | Out-File (Join-Path $root "ПУБЛИЧНАЯ-ССЫЛКА.txt") -Encoding utf8
try { Set-Clipboard -Value $publicUrl } catch { }

Write-Host ""
Write-Host "==============================================================" -ForegroundColor Green
Write-Host "  ССЫЛКА ДЛЯ ПРЕПОДАВАТЕЛЯ (уже скопирована в буфер):" -ForegroundColor Green
Write-Host ""
Write-Host "      $publicUrl" -ForegroundColor Yellow
Write-Host ""
Write-Host "==============================================================" -ForegroundColor Green
Write-Host "  Локально на этом ПК : http://127.0.0.1:$port" -ForegroundColor Gray
Write-Host "  Администратор       : admin@cafe.ru  / admin12345" -ForegroundColor Gray
Write-Host "  Клиент              : client@cafe.ru / client12345" -ForegroundColor Gray
Write-Host ""
Write-Host "  НЕ ЗАКРЫВАЙТЕ ЭТО ОКНО, пока ссылка нужна." -ForegroundColor Yellow
Write-Host "  Остановить ссылку: закройте окно или запустите «2. Остановить ссылку.cmd»" -ForegroundColor Yellow
Write-Host "==============================================================" -ForegroundColor Green

# Дожидаемся, пока имя появится в DNS и сайт станет доступен снаружи,
# и только потом открываем браузер (иначе он может закешировать NXDOMAIN).
if (-not $NoBrowser) {
    Write-Host ""
    Write-Host "  Жду, пока ссылка станет доступна…" -ForegroundColor DarkGray
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Seconds 3
        ipconfig /flushdns | Out-Null
        try {
            $test = Invoke-WebRequest -Uri $publicUrl -UseBasicParsing -TimeoutSec 10
            if ($test.StatusCode -eq 200) { $ready = $true; break }
        } catch { }
    }
    if ($ready) {
        Write-Host "  Ссылка доступна. Открываю браузер…" -ForegroundColor Green
        Start-Process $publicUrl | Out-Null
    } else {
        Write-Host "  Браузер не открываю автоматически — ссылка ещё не ответила." -ForegroundColor Yellow
        Write-Host "  Откройте её вручную через 10–20 секунд: $publicUrl" -ForegroundColor Yellow
    }
}

try {
    while ($true) { Start-Sleep -Seconds 20 }
} finally {
    Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
}
