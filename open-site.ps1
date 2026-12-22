# Открывает сайт «КафеОнлайн» в браузере.
# Обычно запускается через «Открыть сайт.cmd» — двойным щелчком.
#
# Если сайт ещё не поднят, скрипт сам запускает контейнеры и ждёт,
# пока витрина начнёт отвечать. Публичную ссылку он не создаёт —
# для неё есть «1. Запустить ссылку.cmd».

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$root = $PSScriptRoot
$sitePort = 5173
$siteUrl = "http://127.0.0.1:$sitePort/"

function Test-Site {
    try {
        $r = Invoke-WebRequest -Uri $siteUrl -UseBasicParsing -TimeoutSec 3
        return ($r.StatusCode -eq 200)
    } catch { return $false }
}

Write-Host ""
Write-Host "  КАФЕОНЛАЙН — открываю сайт" -ForegroundColor Cyan
Write-Host ""

if (Test-Site) {
    Write-Host "  Сайт уже работает. Открываю браузер..." -ForegroundColor Green
    Start-Process $siteUrl | Out-Null
    exit 0
}

# Проверяем Docker: без него поднимать нечего
$dockerOk = $false
try {
    $null = docker version --format "{{.Server.Version}}" 2>$null
    if ($LASTEXITCODE -eq 0) { $dockerOk = $true }
} catch { }

if (-not $dockerOk) {
    Write-Host "  Docker не запущен." -ForegroundColor Red
    Write-Host "  Откройте «Docker Desktop» из меню «Пуск», дождитесь," -ForegroundColor Yellow
    Write-Host "  пока значок кита внизу справа перестанет мигать," -ForegroundColor Yellow
    Write-Host "  и запустите этот файл снова." -ForegroundColor Yellow
    Write-Host ""
    Read-Host "  Нажмите Enter, чтобы закрыть"
    exit 1
}

Write-Host "  Сайт не запущен. Поднимаю контейнеры (до минуты)..." -ForegroundColor Cyan
Push-Location $root
docker compose up -d 2>&1 | Out-Null
$code = $LASTEXITCODE
Pop-Location

if ($code -ne 0) {
    Write-Host "  Docker ответил ошибкой. Проверьте: docker compose ps" -ForegroundColor Red
    Read-Host "  Нажмите Enter, чтобы закрыть"
    exit 1
}

Write-Host "  Жду, пока сайт начнёт отвечать..." -ForegroundColor Cyan
for ($i = 0; $i -lt 60; $i++) {
    if (Test-Site) {
        Write-Host "  Готово. Открываю браузер..." -ForegroundColor Green
        Start-Process $siteUrl | Out-Null
        Write-Host ""
        Write-Host "  Администратор : admin@cafe.ru  / admin12345" -ForegroundColor Gray
        Write-Host "  Покупатель    : client@cafe.ru / client12345" -ForegroundColor Gray
        exit 0
    }
    Start-Sleep -Seconds 1
}

Write-Host "  Сайт не ответил за минуту." -ForegroundColor Red
Write-Host "  Проверьте состояние командой: docker compose ps" -ForegroundColor Yellow
Write-Host ""
Read-Host "  Нажмите Enter, чтобы закрыть"
exit 1
