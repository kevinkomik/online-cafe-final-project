from django.db.models import Avg, Count, F, Q
from rest_framework import generics
from rest_framework.permissions import AllowAny

from config.pagination import DishPagination

from .models import Category, Dish
from .serializers import CategorySerializer, DishSerializer


def dish_queryset():
    return Dish.objects.select_related("category").annotate(
        rating=Avg("reviews__rating", filter=Q(reviews__is_approved=True)),
        reviews_count=Count("reviews", filter=Q(reviews__is_approved=True)),
    )


class CategoryListView(generics.ListAPIView):
    serializer_class = CategorySerializer
    permission_classes = [AllowAny]
    pagination_class = None

    def get_queryset(self):
        return (
            Category.objects.filter(is_active=True)
            .annotate(dishes_count=Count("dishes", filter=Q(dishes__is_available=True)))
            .order_by("id")
        )


class DishListView(generics.ListAPIView):
    serializer_class = DishSerializer
    permission_classes = [AllowAny]
    # Каталог отдаётся постранично (Б5). Размер страницы — 12, как и на
    # фронтенде. Раньше здесь стояло pagination_class = None, и сервер
    # возвращал все блюда сразу: «страницы» на клиенте были только видимостью,
    # а подпись «1–12 из 29» не совпадала с числом карточек на экране.
    pagination_class = DishPagination

    def get_queryset(self):
        qs = dish_queryset()
        params = self.request.query_params

        category = params.get("category")
        if category:
            qs = qs.filter(category_id=category)

        search = params.get("search")
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(description__icontains=search))

        min_price = params.get("min_price")
        if min_price:
            qs = qs.filter(price__gte=min_price)

        max_price = params.get("max_price")
        if max_price:
            qs = qs.filter(price__lte=max_price)

        if params.get("available") in ("1", "true", "True"):
            qs = qs.filter(is_available=True)

        ordering = params.get("ordering")
        # Блюда без одобренных отзывов (rating = NULL) должны идти в конец списка:
        # в PostgreSQL NULL по умолчанию «больше» любого значения, поэтому для
        # DESC он оказался бы в начале. Раньше здесь была перепутана пара
        # значений: `ordering=-rating` (это значение шлёт фронтенд для пункта
        # «По рейтингу») отдавал блюда с худшим рейтингом первыми.
        allowed = {
            "price": "price",
            "-price": "-price",
            "name": "name",
            "-name": "-name",
            "rating": F("rating").asc(nulls_last=True),
            "-rating": F("rating").desc(nulls_last=True),
        }
        qs = qs.order_by(allowed.get(ordering, "id"))
        return qs


class DishDetailView(generics.RetrieveAPIView):
    serializer_class = DishSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        return dish_queryset()
