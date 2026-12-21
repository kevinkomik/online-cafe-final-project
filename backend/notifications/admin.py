from django.contrib import admin

from .models import Notification


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "text", "is_read", "created_at")
    list_filter = ("is_read",)
    search_fields = ("text", "user__email")
    # Уведомления создаёт система, поэтому в админке их не добавляют вручную.
    readonly_fields = ("created_at",)
