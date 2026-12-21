from decimal import Decimal

from rest_framework import serializers

from menu.models import Category
from menu.serializers import DishSerializer, DishWriteSerializer
from orders.models import Order, PromoCode
from orders.promo import normalize_code
from orders.serializers import OrderSerializer
from reviews.serializers import ReviewSerializer


class AdminCategorySerializer(serializers.ModelSerializer):
    dishes_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ("id", "name", "is_active", "dishes_count", "created_at")

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Название не может быть пустым.")
        qs = Category.objects.filter(name__iexact=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Категория с таким названием уже существует.")
        return value


class AdminReviewSerializer(ReviewSerializer):
    class Meta(ReviewSerializer.Meta):
        fields = ReviewSerializer.Meta.fields + ("user", "order")


class AdminPromoCodeSerializer(serializers.ModelSerializer):
    """Промокод для рабочего места персонала.

    `used_count` — только для чтения: счётчик ведёт сервис оформления заказа,
    ручная правка разошлась бы с реальным числом применений.
    """

    used_count = serializers.IntegerField(read_only=True)
    uses_left = serializers.IntegerField(read_only=True, allow_null=True)
    status_reason = serializers.SerializerMethodField()

    class Meta:
        model = PromoCode
        fields = (
            "id",
            "code",
            "discount_percent",
            "valid_from",
            "valid_until",
            "max_uses",
            "min_amount",
            "used_count",
            "uses_left",
            "is_active",
            "status_reason",
            "created_at",
        )

    def get_status_reason(self, obj) -> str | None:
        """Почему промокод сейчас не действует (None — действует)."""
        return obj.invalid_reason()

    def validate_code(self, value: str) -> str:
        # Коды храним в верхнем регистре: покупатель вводит «sale10», а искать
        # его должно одинаково — иначе уникальность кода ничего не гарантирует.
        code = normalize_code(value)
        if not code:
            raise serializers.ValidationError("Укажите код промокода.")
        queryset = PromoCode.objects.filter(code__iexact=code)
        if self.instance is not None:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError("Промокод с таким кодом уже существует.")
        return code

    def validate_discount_percent(self, value: int) -> int:
        # Те же границы, что у CheckConstraint в модели, но здесь — понятным
        # текстом: иначе клиент получил бы 500 на IntegrityError.
        if not 1 <= value <= 90:
            raise serializers.ValidationError("Скидка должна быть от 1 до 90 процентов.")
        return value

    def validate_max_uses(self, value):
        if value is not None and value < 1:
            raise serializers.ValidationError("Лимит применений должен быть больше нуля.")
        return value

    def validate_min_amount(self, value: Decimal) -> Decimal:
        if value is not None and value < 0:
            raise serializers.ValidationError("Минимальная сумма не может быть отрицательной.")
        return value

    def validate(self, attrs):
        instance = self.instance
        valid_from = attrs.get("valid_from") or getattr(instance, "valid_from", None)
        valid_until = attrs.get("valid_until") or getattr(instance, "valid_until", None)
        if valid_from and valid_until and valid_until <= valid_from:
            raise serializers.ValidationError(
                {"valid_until": "Дата окончания должна быть позже даты начала."}
            )
        return attrs


__all__ = [
    "AdminCategorySerializer",
    "AdminPromoCodeSerializer",
    "AdminReviewSerializer",
    "DishSerializer",
    "DishWriteSerializer",
    "OrderSerializer",
    "Order",
]
