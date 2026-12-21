from django.contrib import admin

from .models import Order, OrderItem, PromoCode


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = ("price_at_order",)


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "status", "delivery_type", "total_price", "created_at")
    list_filter = ("status", "delivery_type", "created_at")
    search_fields = ("id", "user__email", "user__full_name", "phone", "address")
    list_select_related = ("user",)
    inlines = [OrderItemInline]
    readonly_fields = ("created_at", "updated_at")


@admin.register(PromoCode)
class PromoCodeAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "code",
        "discount_percent",
        "valid_from",
        "valid_until",
        "used_count",
        "max_uses",
        "is_active",
    )
    list_filter = ("is_active", "valid_until")
    list_editable = ("is_active",)
    search_fields = ("code",)
    readonly_fields = ("used_count", "created_at")
    # used_count меняет сервис оформления заказа, руками править нельзя —
    # иначе легко разойтись с реальным числом применений
    fieldsets = (
        (None, {"fields": ("code", "discount_percent", "is_active")}),
        ("Срок действия", {"fields": ("valid_from", "valid_until")}),
        ("Ограничения", {"fields": ("max_uses", "used_count")}),
    )
