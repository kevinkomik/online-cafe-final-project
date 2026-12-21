from rest_framework import serializers

from reviews.eligibility import ReviewEligibility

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
    can_review = serializers.SerializerMethodField()
    review_block_reason = serializers.SerializerMethodField()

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
            "can_review",
            "review_block_reason",
        )

    def get_image(self, obj) -> str | None:
        if not obj.image:
            return None
        # Относительный URL: работает при любом хосте/порте, с которого открыт сайт
        return obj.image.url

    def _eligibility(self) -> ReviewEligibility:
        """Право текущего гостя на отзыв — один объект на весь ответ (М1).

        Результат кладём в контекст сериализатора: его DRF создаёт на один
        запрос и передаёт всем карточкам списка. Без этого проверка «есть ли
        выполненный заказ с этим блюдом» уходила бы в базу отдельным запросом
        на каждое блюдо каталога (N+1).

        Гость (нет запроса или анонимный пользователь) не порождает ни одного
        запроса к базе: право на отзыв у него заведомо False.
        """
        eligibility = self.context.get("review_eligibility")
        if eligibility is None:
            eligibility = ReviewEligibility.for_request(self.context.get("request"))
            self.context["review_eligibility"] = eligibility
        return eligibility

    def get_can_review(self, obj) -> bool:
        """Может ли текущий пользователь оставить отзыв об этом блюде."""
        return self._eligibility().can_review(obj.pk)

    def get_review_block_reason(self, obj) -> str | None:
        """Почему формы отзыва нет: guest / no_completed_order / already_reviewed.

        None — отзыв оставить можно (тогда клиент показывает форму). Причина
        нужна, чтобы интерфейс объяснил гостю, что именно мешает, а не просто
        спрятал форму.
        """
        return self._eligibility().block_reason(obj.pk)


class DishWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Dish
        fields = ("id", "name", "description", "price", "image", "is_available", "category")

    def to_representation(self, instance):
        return DishSerializer(instance, context=self.context).data


class FavoriteCreateRequest(serializers.Serializer):
    """Тело запроса POST /api/favorites/ — идентификатор блюда (М3).

    Отдельный сериализатор, а не ModelSerializer модели Favorite: клиент
    присылает только блюдо, а пользователь берётся из токена. Так подставить
    в запрос чужой идентификатор пользователя невозможно.
    """

    dish = serializers.PrimaryKeyRelatedField(
        queryset=Dish.objects.all(),
        error_messages={
            "required": "Не указано блюдо.",
            "null": "Не указано блюдо.",
            "does_not_exist": "Блюдо не найдено.",
            "incorrect_type": "Идентификатор блюда должен быть числом.",
        },
    )
