# Запуск «КафеОнлайн» в режиме разработки одной командой.
#
# Поднимает контейнеры (PostgreSQL, бэкенд, фронтенд), применяет миграции
# и при первом запуске наполняет базу демо-данными.
#
#   .\start.ps1              обычный запуск
#   .\start.ps1 -Reset       пересоздать базу с нуля (демо-данные заново)
#
# Адреса после запуска:
#   сайт  — http://localhost:5173
#   API   — http://localhost:8000/api/
#   Swagger — http://localhost:8000/api/docs/
#
# Вход: client@cafe.ru / client12345  (покупатель)
#       admin@cafe.ru  / admin12345  (администратор)
# Логин — адрес почты: отдельного поля username в модели нет.

param(
    [switch]$Reset
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Test-Docker {
    try {
        docker info 2>&1 | Out-Null
        return $true
    } catch {
        return $false
    }
}

if (-not (Test-Docker)) {
    Write-Host "Docker не запущен." -ForegroundColor Red
    Write-Host "Запустите Docker Desktop и повторите." -ForegroundColor Yellow
    exit 1
}

if ($Reset) {
    Write-Host "Пересоздаю базу данных..." -ForegroundColor Yellow
    docker compose down -v
}

Write-Host "Поднимаю контейнеры..." -ForegroundColor Cyan
docker compose up -d --build
if ($LASTEXITCODE -ne 0) {
    Write-Host "Не удалось поднять контейнеры." -ForegroundColor Red
    exit 1
}

Write-Host "Жду готовности базы данных..." -ForegroundColor Cyan
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    $health = docker compose ps db --format "{{.Health}}" 2>$null
    if ($health -eq "healthy") { $ready = $true; break }
    Start-Sleep -Seconds 2
}
if (-not $ready) {
    Write-Host "База данных не поднялась за минуту. Смотрите: docker compose logs db" -ForegroundColor Red
    exit 1
}

Write-Host "Применяю миграции..." -ForegroundColor Cyan
docker compose exec -T web python manage.py migrate --noinput

# Демо-данные нужны только при пустой базе: иначе повторный запуск
# плодил бы дубли блюд и заказов.
$dishCount = docker compose exec -T web python -c "import os,django;os.environ.setdefault('DJANGO_SETTINGS_MODULE','config.settings');django.setup();from menu.models import Dish;print(Dish.objects.count())"
$dishCount = ($dishCount | Select-Object -Last 1).Trim()

if ($dishCount -eq "0") {
    Write-Host "Наполняю базу демо-данными (это займёт около минуты)..." -ForegroundColor Cyan
    docker compose exec -T web python manage.py seed_demo
} else {
    Write-Host "Демо-данные уже загружены (блюд: $dishCount)." -ForegroundColor DarkGray
}

Write-Host ""
Write-Host "Готово. Открывайте http://localhost:5173" -ForegroundColor Green
Write-Host ""
Write-Host "  покупатель   client@cafe.ru / client12345"
Write-Host "  администратор admin@cafe.ru / admin12345"
Write-Host ""
Write-Host "Остановить: docker compose down" -ForegroundColor DarkGray
