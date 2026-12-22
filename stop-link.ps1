# Останавливает публичную ссылку «КафеОнлайн».
# Обычно запускается через «2. Остановить ссылку.cmd» — двойным щелчком.
#
#   .\stop-link.ps1          # закрыть туннель, сайт оставить работать
#   .\stop-link.ps1 -All     # закрыть туннель и остановить сайт целиком

param(
    [switch]$All
)

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$root = $PSScriptRoot
$linkFile = Join-Path $root "ПУБЛИЧНАЯ-ССЫЛКА.txt"

Clear-Host
Write-Host "==============================================================" -ForegroundColor DarkCyan
Write-Host "   КАФЕОНЛАЙН — остановка публичной ссылки" -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor DarkCyan
Write-Host ""

# 1. Гасим туннель
$tunnels = Get-Process cloudflared -ErrorAction SilentlyContinue
if ($tunnels) {
    $tunnels | Stop-Process -Force
    Write-Host "[1/2] Туннель закрыт — ссылка больше не работает." -ForegroundColor Green
} else {
    Write-Host "[1/2] Туннель не был запущен." -ForegroundColor DarkYellow
}

# 2. Убираем файл со ссылкой, чтобы не осталось нерабочей
if (Test-Path $linkFile) {
    Remove-Item $linkFile -Force -ErrorAction SilentlyContinue
    Write-Host "      Файл со ссылкой удалён." -ForegroundColor Gray
}

# 3. По желанию — останавливаем сам сайт
if ($All) {
    Write-Host ""
    Write-Host "[2/2] Останавливаю сайт (данные сохранятся)..." -ForegroundColor Cyan
    Push-Location $root
    docker compose down 2>&1 | Out-Null
    Pop-Location
    if ($LASTEXITCODE -eq 0) {
        Write-Host "      Сайт остановлен." -ForegroundColor Green
        Write-Host "      Запустить снова: «1. Запустить ссылку.cmd»" -ForegroundColor Gray
    } else {
        Write-Host "      Docker не ответил. Возможно, он уже не запущен." -ForegroundColor DarkYellow
    }
} else {
    Write-Host "[2/2] Сайт оставлен работать локально." -ForegroundColor Gray
    Write-Host "      Если нужно остановить и его, запустите этот файл" -ForegroundColor Gray
    Write-Host "      с ключом -All или закройте Docker Desktop." -ForegroundColor Gray
}

Write-Host ""
Write-Host "==============================================================" -ForegroundColor Green
Write-Host ""
Read-Host "  Нажмите Enter, чтобы закрыть"
