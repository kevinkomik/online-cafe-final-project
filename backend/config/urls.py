from pathlib import Path

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import FileResponse, Http404
from django.urls import include, path, re_path
from django.views.static import serve
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from config.health import healthz

admin.site.site_header = "КафеОнлайн — администрирование"
admin.site.site_title = "КафеОнлайн"
admin.site.index_title = "Панель управления"


def spa_index(request):
    """Отдаёт собранное React-приложение (frontend/dist/index.html)."""
    index = Path(settings.FRONTEND_DIST) / "index.html"
    if not index.exists():
        raise Http404("Фронтенд не собран. Выполните: cd frontend && pnpm install && pnpm build")
    # FileResponse сам закрывает переданный файл, поэтому open() без with —
    # это не утечка дескриптора (ruff: SIM115)
    response = FileResponse(open(index, "rb"), content_type="text/html")  # noqa: SIM115
    # index.html нельзя кешировать: после пересборки меняются имена ассетов
    response["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response["Pragma"] = "no-cache"
    return response


def dist_assets(request, path):
    """Hashed-ассеты Vite (assets/index-abc123.js) — кешируем навсегда."""
    response = serve(request, path, document_root=Path(settings.FRONTEND_DIST) / "assets")
    response["Cache-Control"] = "public, max-age=31536000, immutable"
    return response


def static_with_cache(request, path, document_root=None):
    """Остальная статика из dist (favicon, фото, fonts) — умеренное кеширование."""
    response = serve(request, path, document_root=document_root)
    response["Cache-Control"] = "public, max-age=3600"
    return response


urlpatterns = [
    path("django-admin/", admin.site.urls),
    # Проверка живости: приложение и база. Используется docker healthcheck.
    path("healthz/", healthz, name="healthz"),
    # Схема OpenAPI и Swagger UI. Схема — источник типов для фронтенда:
    #   cd frontend && npm run api:types
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path(
        "api/docs/",
        SpectacularSwaggerView.as_view(url_name="schema"),
        name="api-docs",
    ),
    path("api/auth/", include("accounts.urls")),
    path("api/", include("menu.urls")),
    path("api/", include("orders.urls")),
    path("api/", include("reviews.urls")),
    # Уведомления покупателя (М3): /api/notifications/…
    path("api/", include("notifications.urls")),
    path("api/admin/", include("admin_api.urls")),
]

# Собранные ассеты Vite (dist/assets) и статика из корня dist
urlpatterns += [
    re_path(
        r"^assets/(?P<path>.*)$",
        dist_assets,
    ),
    re_path(
        r"^(?P<path>[\w.\-]+\.(?:svg|png|jpe?g|webp|gif|ico|txt|json|xml|woff2?))$",
        static_with_cache,
        {"document_root": settings.FRONTEND_DIST},
    ),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
else:
    # Загруженные фото (MEDIA) отдаём и в «боевом» режиме демо-сборки
    urlpatterns += [
        re_path(
            r"^media/(?P<path>.*)$",
            serve,
            {"document_root": settings.MEDIA_ROOT},
        )
    ]

# SPA fallback: любой не-API маршрут отдаёт index.html
urlpatterns += [re_path(r"^(?!api/|django-admin/|assets/|media/|static/).*$", spa_index)]
