from django.contrib import admin

from .models import Order, OrderItem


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
