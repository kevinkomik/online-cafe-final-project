from rest_framework import serializers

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
            "created_at",
        )

    def get_user_name(self, obj) -> str:
        name = obj.user.full_name or obj.user.email
        parts = name.split()
        if len(parts) >= 2:
            return f"{parts[0]} {parts[1][0]}."
        return name


class ReviewCreateSerializer(serializers.Serializer):
    order_id = serializers.IntegerField()
    dish_id = serializers.IntegerField()
    rating = serializers.IntegerField(min_value=1, max_value=5)
    text = serializers.CharField(max_length=1000, allow_blank=False)

    def validate(self, attrs):
        from orders.models import Order, OrderItem

        user = self.context["request"].user
        try:
            order = Order.objects.get(pk=attrs["order_id"], user=user)
        except Order.DoesNotExist:
            raise serializers.ValidationError({"order_id": "Заказ не найден."}) from None

        if order.status != Order.Status.COMPLETED:
            raise serializers.ValidationError(
                {"order_id": "Отзыв можно оставить только после получения заказа."}
            )

        if not OrderItem.objects.filter(order=order, dish_id=attrs["dish_id"]).exists():
            raise serializers.ValidationError({"dish_id": "Этого блюда нет в заказе."})

        if Review.objects.filter(user=user, dish_id=attrs["dish_id"], order=order).exists():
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
