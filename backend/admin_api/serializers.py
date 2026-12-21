from rest_framework import serializers

from menu.models import Category, Dish
from menu.serializers import DishSerializer, DishWriteSerializer
from orders.models import Order
from orders.serializers import OrderSerializer
from reviews.models import Review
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


__all__ = [
    "AdminCategorySerializer",
    "AdminReviewSerializer",
    "DishSerializer",
    "DishWriteSerializer",
    "OrderSerializer",
    "Order",
]
