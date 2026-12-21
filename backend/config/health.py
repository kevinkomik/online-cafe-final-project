"""Проверка живости приложения для docker healthcheck и балансировщика.

Отдаёт не просто «сервер жив», а подтверждение, что приложение работает и база
данных отвечает. Заодно сообщает версию релиза — по ней видно, какая сборка
сейчас развёрнута.
"""

import os

from django.db import connection
from django.http import JsonResponse


def _app_version():
    """Версия приложения из окружения.

    Задаётся переменной APP_VERSION при сборке образа или запуске контейнера.
    Если не задана — считаем сборку локальной разработкой.
    """
    return os.getenv("APP_VERSION", "dev")


def healthz(request):
    """Отдаёт 200, если приложение и база отвечают, иначе 503."""
    checks = {"database": "ok"}

    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception as error:  # noqa: BLE001 — сообщаем коротко, без деталей
        checks["database"] = f"error: {type(error).__name__}"

    healthy = all(value == "ok" for value in checks.values())

    return JsonResponse(
        {
            "status": "ok" if healthy else "unavailable",
            "version": _app_version(),
            "checks": checks,
        },
        status=200 if healthy else 503,
    )
