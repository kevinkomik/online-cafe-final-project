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

# Туннель создаёт либо cloudflared, либо ssh (serveo.net) — гасим оба
$closed = 0
$cf = Get-Process cloudflared -ErrorAction SilentlyContinue
if ($cf) { $cf | Stop-Process -Force; $closed += $cf.Count }

$ssh = Get-Process ssh -ErrorAction SilentlyContinue
if ($ssh) { $ssh | Stop-Process -Force; $closed += $ssh.Count }

if ($closed -gt 0) {
    Write-Host "[1/2] Туннель закрыт — ссылка больше не работает." -ForegroundColor Green
} else {
    Write-Host "[1/2] Туннель не был запущен." -ForegroundColor DarkYellow
}

if (Test-Path $linkFile) {
    Remove-Item $linkFile -Force -ErrorAction SilentlyContinue
    Write-Host "      Файл со ссылкой удалён." -ForegroundColor Gray
}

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
    Write-Host "      Чтобы остановить и его, запустите файл с ключом -All" -ForegroundColor Gray
}

Write-Host ""
Write-Host "==============================================================" -ForegroundColor Green
Write-Host ""
Read-Host "  Нажмите Enter, чтобы закрыть"
