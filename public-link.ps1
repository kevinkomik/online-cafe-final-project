# Запускает сайт «КафеОнлайн» и создаёт публичную ссылку.
# Обычно запускается через «1. Запустить ссылку.cmd» — двойным щелчком.
#
#   .\public-link.ps1              # поднять сайт, создать ссылку, открыть браузер
#   .\public-link.ps1 -NoBrowser   # не открывать браузер
#
# Два способа создания ссылки, по очереди:
#   1) Cloudflare Quick Tunnel — короткий адрес вида https://имя.trycloudflare.com;
#   2) serveo.net по SSH — если Cloudflare не выдал имя (бывает, когда туннелей
#      создано слишком много подряд, и служба временно не публикует адреса).

param(
    [switch]$NoBrowser
)

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$root = $PSScriptRoot
$cloudflared = Join-Path $root "tools\cloudflared.exe"
$logsDir = Join-Path $root "tools\logs"
$linkFile = Join-Path $root "ПУБЛИЧНАЯ-ССЫЛКА.txt"
$sitePort = 5173

New-Item -ItemType Directory -Force -Path $logsDir | Out-Null

function Test-Port([int]$port) {
    try {
        $c = New-Object System.Net.Sockets.TcpClient
        $c.Connect("127.0.0.1", $port)
        $c.Close()
        return $true
    } catch { return $false }
}

function Test-Url([string]$url, [int]$timeoutSec = 15) {
    try {
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec $timeoutSec
        return ($r.StatusCode -eq 200)
    } catch { return $false }
}

function Stop-All {
    Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
    Get-Process ssh -ErrorAction SilentlyContinue | Stop-Process -Force
}

Clear-Host
Write-Host "==============================================================" -ForegroundColor DarkCyan
Write-Host "   КАФЕОНЛАЙН — запуск сайта и публичной ссылки" -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor DarkCyan
Write-Host ""

# --- 1. Docker ------------------------------------------------------------
Write-Host "[1/5] Проверяю Docker..." -ForegroundColor Cyan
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

# --- 2. Сайт --------------------------------------------------------------
Write-Host "[2/5] Запускаю сайт (может занять до минуты)..." -ForegroundColor Cyan
Push-Location $root
$up = docker compose up -d 2>&1 | Out-String
Pop-Location
if ($LASTEXITCODE -ne 0) {
    Write-Host "      Docker ответил ошибкой:" -ForegroundColor Red
    Write-Host $up -ForegroundColor DarkRed
    Read-Host "  Нажмите Enter, чтобы закрыть"
    exit 1
}

$siteReady = $false
for ($i = 0; $i -lt 90; $i++) {
    if ((Test-Port $sitePort) -and (Test-Url "http://127.0.0.1:$sitePort/" 3)) {
        $siteReady = $true
        break
    }
    Start-Sleep -Milliseconds 1000
}

if (-not $siteReady) {
    Write-Host ""
    Write-Host "  Сайт не поднялся за 90 секунд." -ForegroundColor Red
    Write-Host "  Проверьте: docker compose ps" -ForegroundColor Yellow
    Read-Host "  Нажмите Enter, чтобы закрыть"
    exit 1
}
Write-Host "      Сайт работает: http://127.0.0.1:$sitePort" -ForegroundColor Green

# Закрываем прошлые туннели, чтобы не путаться в ссылках
Stop-All
Start-Sleep -Seconds 1

$publicUrl = $null
$provider = $null

# --- 3. Пробуем Cloudflare ------------------------------------------------
Write-Host "[3/5] Создаю ссылку через Cloudflare..." -ForegroundColor Cyan
if (Test-Path $cloudflared) {
    $cfLog = Join-Path $logsDir "tunnel.log"
    Remove-Item $cfLog -Force -ErrorAction SilentlyContinue
    Start-Process -FilePath $cloudflared `
        -ArgumentList @("tunnel", "--url", "http://127.0.0.1:$sitePort", "--no-autoupdate") `
        -RedirectStandardError $cfLog `
        -RedirectStandardOutput (Join-Path $logsDir "tunnel.out.log") `
        -WindowStyle Hidden | Out-Null

    $cfUrl = $null
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 1000
        if (Test-Path $cfLog) {
            $raw = Get-Content $cfLog -Raw -ErrorAction SilentlyContinue
            if ($raw) {
                $m = [regex]::Match($raw, "https://[a-z0-9\-]+\.trycloudflare\.com")
                if ($m.Success) { $cfUrl = $m.Value; break }
            }
        }
    }

    if ($cfUrl) {
        # Адрес создан, но имя должно ещё появиться в DNS — проверяем
        for ($i = 0; $i -lt 8; $i++) {
            Start-Sleep -Seconds 5
            if (Test-Url $cfUrl 10) { $publicUrl = $cfUrl; $provider = "Cloudflare"; break }
        }
        if (-not $publicUrl) {
            Write-Host "      Адрес создан, но не появился в DNS." -ForegroundColor DarkYellow
        }
    } else {
        Write-Host "      Ссылка не создана." -ForegroundColor DarkYellow
    }
} else {
    Write-Host "      tools\cloudflared.exe не найден." -ForegroundColor DarkYellow
}

if (-not $publicUrl) {
    Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
}

# --- 4. Если Cloudflare не сработал — serveo.net --------------------------
if (-not $publicUrl) {
    Write-Host "[4/5] Пробую serveo.net (запасной способ)..." -ForegroundColor Cyan

    $svOut = Join-Path $logsDir "serveo.log"
    $svErr = Join-Path $logsDir "serveo.err"
    Remove-Item $svOut, $svErr -Force -ErrorAction SilentlyContinue

    Start-Process ssh -ArgumentList @(
        "-o", "StrictHostKeyChecking=no",
        "-o", "UserKnownHostsFile=NUL",
        "-R", "80:localhost:$sitePort",
        "serveo.net"
    ) -RedirectStandardOutput $svOut -RedirectStandardError $svErr -WindowStyle Hidden | Out-Null

    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 2
        foreach ($f in @($svOut, $svErr)) {
            if (-not (Test-Path $f)) { continue }
            $raw = Get-Content $f -Raw -ErrorAction SilentlyContinue
            if (-not $raw) { continue }
            # Ссылка вида https://<хэш>.serveousercontent.com — берём именно её,
            # а не адрес справочной страницы console.serveo.net
            $m = [regex]::Match($raw, "https://[a-z0-9\-]+\.serveousercontent\.com")
            if ($m.Success) { $publicUrl = $m.Value; $provider = "serveo.net"; break }
        }
        if ($publicUrl) { break }
    }

    if ($publicUrl) {
        for ($i = 0; $i -lt 6; $i++) {
            if (Test-Url $publicUrl 10) { break }
            Start-Sleep -Seconds 3
        }
    }
} else {
    Write-Host "[4/5] Запасной способ не нужен." -ForegroundColor DarkGray
}

if (-not $publicUrl) {
    Write-Host ""
    Write-Host "  Не удалось создать публичную ссылку ни одним способом." -ForegroundColor Red
    Write-Host "  Сайт работает локально: http://127.0.0.1:$sitePort" -ForegroundColor Yellow
    Write-Host "  Попробуйте запустить файл снова через 10–15 минут." -ForegroundColor Yellow
    Write-Host ""
    Read-Host "  Нажмите Enter, чтобы закрыть"
    exit 1
}

$publicUrl | Out-File $linkFile -Encoding utf8
try { Set-Clipboard -Value $publicUrl } catch { }

Write-Host "[5/5] Ссылка создана ($provider)" -ForegroundColor Green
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
Write-Host "  Остановить: «2. Остановить ссылку.cmd»" -ForegroundColor Yellow
Write-Host "==============================================================" -ForegroundColor Green
Write-Host ""

if (-not $NoBrowser) {
    Start-Process $publicUrl | Out-Null
}

try {
    while ($true) { Start-Sleep -Seconds 20 }
} finally {
    Stop-All
}
