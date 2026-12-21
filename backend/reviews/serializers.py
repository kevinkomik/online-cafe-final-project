from rest_framework import serializers

from .eligibility import reviewable_order
from .models import Review


class ReviewSerializer(serializers.ModelSerializer):
    user_name = serializers.SerializerMethodField()
    dish_name = serializers.CharField(source="dish.name", read_only=True)
    order_id = serializers.IntegerField(source="order.id", read_only=True)

    class Meta:
        model = Review
        fields = (
            "id",
            "user_name",
            "dish",
            "dish_name",
            "order_id",
            "rating",
            "text",
            "is_approved",
            # Флаг модерации нужен не только админке: очередь на модерацию
            # строится по паре флагов (см. AdminReviewSerializer, который
            # наследует это поле), а отзыв с is_rejected=True не должен
            # возвращаться в очередь «На модерации» после отклонения.
            "is_rejected",
            "created_at",
        )

    def get_user_name(self, obj) -> str:
        name = obj.user.full_name or obj.user.email
        parts = name.split()
        if len(parts) >= 2:
            return f"{parts[0]} {parts[1][0]}."
        return name


class ReviewCreateSerializer(serializers.Serializer):
    """Создание отзыва о блюде.

    `order_id` необязателен: на странице блюда гость не выбирает заказ, и
    подходящий (выполненный, с этим блюдом, ещё без отзыва) сервер находит сам
    по тому же правилу, что и `can_review`. Если заказ передан явно — например,
    из истории заказов, — проверяем именно его. Так форма не может предложить
    действие, которое сервер отклонит: и показ формы, и создание отзыва
    опираются на одну функцию (reviews.eligibility).
    """

    order_id = serializers.IntegerField(required=False)
    dish_id = serializers.IntegerField()
    rating = serializers.IntegerField(min_value=1, max_value=5)
    text = serializers.CharField(max_length=1000, allow_blank=False)

    def validate(self, attrs):
        from orders.models import Order, OrderItem

        user = self.context["request"].user
        dish_id = attrs["dish_id"]

        if attrs.get("order_id") is None:
            order = reviewable_order(user, dish_id)
            if order is None:
                # Причина для клиента: заказ не получен либо отзыв об этом
                # блюде по своему заказу уже оставлен. Подробности не
                # раскрываем — гостю достаточно знать, что делать дальше.
                raise serializers.ValidationError(
                    {
                        "detail": (
                            "Отзыв можно оставить по полученному заказу с этим блюдом, "
                            "и только один раз на заказ."
                        )
                    }
                )
        else:
            try:
                order = Order.objects.get(pk=attrs["order_id"], user=user)
            except Order.DoesNotExist:
                raise serializers.ValidationError({"order_id": "Заказ не найден."}) from None

            if order.status != Order.Status.COMPLETED:
                raise serializers.ValidationError(
                    {"order_id": "Отзыв можно оставить только после получения заказа."}
                )

            if not OrderItem.objects.filter(order=order, dish_id=dish_id).exists():
                raise serializers.ValidationError({"dish_id": "Этого блюда нет в заказе."})

        if Review.objects.filter(user=user, dish_id=dish_id, order=order).exists():
            raise serializers.ValidationError({"detail": "Вы уже оставили отзыв на это блюдо."})

        attrs["order"] = order
        return attrs

    def create(self, validated_data):
        return Review.objects.create(
            user=self.context["request"].user,
            dish_id=validated_data["dish_id"],
            order=validated_data["order"],
            rating=validated_data["rating"],
            text=validated_data["text"],
        )

    def to_representation(self, instance):
        return ReviewSerializer(instance).data


class ReviewModerationSerializer(serializers.Serializer):
    """Тело запроса на отклонение отзыва и возврат его в очередь.

    Поле то же самое и с тем же смыслом, что `is_approved` у одобрения
    (`PATCH /api/admin/reviews/{id}/approve/`): `True` — отклонить,
    `False` — вернуть в очередь «На модерации».
    """

    is_rejected = serializers.BooleanField()


__all__ = [
    "ReviewCreateSerializer",
    "ReviewModerationSerializer",
    "ReviewSerializer",
]
