from django.conf import settings
from django.db import models


class Notification(models.Model):
    """Персональное уведомление пользователя (М3).

    Текст и ссылка хранятся готовыми строками, а не собираются на лету из
    связанных объектов. Так сделано по двум причинам:
    во-первых, уведомление — это событие на момент времени («блюдо вернулось в
    наличие»), и оно обязано остаться читаемым, даже если блюдо потом
    переименуют или удалят; во-вторых, ленту можно отдавать одним запросом, без
    соединений с другими таблицами.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="Пользователь",
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    text = models.CharField("Текст", max_length=255)
    link = models.CharField(
        "Ссылка",
        max_length=255,
        blank=True,
        help_text="Внутренний адрес сайта, например /dish/12/",
    )
    is_read = models.BooleanField("Прочитано", default=False)
    created_at = models.DateTimeField("Создано", auto_now_add=True)

    class Meta:
        verbose_name = "Уведомление"
        verbose_name_plural = "Уведомления"
        # Свежие сверху. Вторичный ключ `-id` нужен, чтобы порядок был
        # однозначным у уведомлений, созданных одной секундой.
        ordering = ["-created_at", "-id"]
        indexes = [
            # Основной запрос счётчика — «непрочитанные текущего пользователя»,
            # он выполняется каждые 30 секунд, поэтому индекс обязателен.
            models.Index(fields=["user", "is_read"], name="notification_user_unread_idx"),
        ]

    def __str__(self):
        return f"{self.user}: {self.text}"
