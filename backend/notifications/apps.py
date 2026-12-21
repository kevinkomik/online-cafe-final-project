from django.apps import AppConfig


class NotificationsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "notifications"
    verbose_name = "Уведомления"

    def ready(self):
        # Регистрация приёмников сигналов: правило «блюдо вернулось в наличие →
        # уведомить тех, у кого оно в избранном» навешено на сохранение блюда.
        # Импорт внутри ready() обязателен: на момент загрузки конфигурации
        # модели ещё не готовы (см. notifications/signals.py).
        from . import signals  # noqa: F401  (нужен побочный эффект — регистрация)
