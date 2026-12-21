from rest_framework import serializers

from .models import Category, Dish


class CategorySerializer(serializers.ModelSerializer):
    dishes_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ("id", "name", "is_active", "dishes_count")


class DishSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    image = serializers.SerializerMethodField()
    rating = serializers.FloatField(read_only=True, allow_null=True, default=None)
    reviews_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Dish
        fields = (
            "id",
            "name",
            "description",
            "price",
            "image",
            "is_available",
            "category",
            "category_name",
            "rating",
            "reviews_count",
        )

    def get_image(self, obj) -> str | None:
        if not obj.image:
            return None
        # Относительный URL: работает при любом хосте/порте, с которого открыт сайт
        return obj.image.url


class DishWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Dish
        fields = ("id", "name", "description", "price", "image", "is_available", "category")

    def to_representation(self, instance):
        return DishSerializer(instance, context=self.context).data
