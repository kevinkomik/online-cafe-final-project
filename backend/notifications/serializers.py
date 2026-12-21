from rest_framework import serializers

from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    """Уведомление для списка и для отметки о прочтении."""

    class Meta:
        model = Notification
        fields = ("id", "text", "link", "is_read", "created_at")


class UnreadCount(serializers.Serializer):
    """Ответ счётчика непрочитанных: только число.

    Отдельный тип нужен, чтобы адрес /api/notifications/unread-count/ не тянул
    весь список уведомлений: он опрашивается каждые 30 секунд из шапки сайта.
    """

    count = serializers.IntegerField()


class MarkAllRead(serializers.Serializer):
    """Результат «прочитать всё»: сколько записей реально изменилось."""

    updated = serializers.IntegerField()
