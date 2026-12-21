# Останавливает публичную ссылку (туннель Cloudflare).
#
#   .\stop-link.ps1          # только ссылка (сайт продолжит работать на этом ПК)
#   .\stop-link.ps1 -All     # ссылка + сам сайт
#
# После остановки старая ссылка перестаёт открываться навсегда.
# Чтобы снова показать сайт — запустите public-link.ps1 (будет новая ссылка).

param(
    [switch]$All
)

$ErrorActionPreference = "Continue"

$tunnels = Get-Process cloudflared -ErrorAction SilentlyContinue
if ($tunnels) {
    $tunnels | Stop-Process -Force
    Write-Host "Публичная ссылка остановлена (туннель закрыт)." -ForegroundColor Yellow
} else {
    Write-Host "Туннель уже не запущен — публичной ссылки сейчас нет." -ForegroundColor DarkGray
}

if ($All) {
    $site = Get-Process python -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -like "*\release\*" }
    if ($site) {
        $site | Stop-Process -Force
        Write-Host "Сайт тоже остановлен." -ForegroundColor Yellow
    } else {
        Write-Host "Процесс сайта не найден." -ForegroundColor DarkGray
    }
} else {
    Write-Host "Сайт на этом компьютере по-прежнему работает: http://127.0.0.1:8000/" -ForegroundColor DarkGray
}

Write-Host ""
Write-Host "Готово." -ForegroundColor Green
