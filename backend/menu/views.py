from django.db.models import Avg, Count, F, Q
from django.http import Http404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from config.pagination import DishPagination

from .models import Category, Dish, Favorite
from .serializers import CategorySerializer, DishSerializer, FavoriteCreateRequest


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


def favorites_queryset(user):
    """Избранные блюда пользователя — те же поля, что и в каталоге (М3).

    Возвращаем именно блюда, а не записи избранного: карточке на фронтенде
    нужны цена, фото, наличие и рейтинг, то есть всё то, что уже отдаёт
    `dish_queryset()`. Благодаря этому ответ /api/favorites/ и ответ /api/dishes/
    описываются одним сериализатором `Dish`, и фронтенду не нужен второй тип.

    Сортировка — по времени добавления в избранное (свежее сверху): это
    единственный осмысленный порядок для персонального списка.
    """
    return dish_queryset().filter(favorites__user=user).order_by("-favorites__created_at")


class FavoriteListCreateView(APIView):
    """`GET /api/favorites/` — список, `POST /api/favorites/` — добавить (М3).

    Одна вьюха на оба метода, потому что адрес в контракте один:
    `/api/favorites/`. У каждого метода своя схема OpenAPI.
    """

    permission_classes = [IsAuthenticated]

    @extend_schema(
        summary="Избранные блюда",
        responses={200: DishSerializer(many=True), 403: OpenApiTypes.OBJECT},
        description=(
            "Список блюд, добавленных текущим пользователем в избранное, "
            "от самого нового к самому старому. Чужое избранное недоступно: "
            "пользователь всегда определяется по токену."
        ),
    )
    def get(self, request):
        return Response(DishSerializer(favorites_queryset(request.user), many=True).data)

    @extend_schema(
        summary="Добавить блюдо в избранное",
        request=FavoriteCreateRequest,
        responses={201: DishSerializer, 200: DishSerializer, 400: OpenApiTypes.OBJECT},
        description=(
            'Тело запроса — `{"dish": <id>}`. Повторное добавление не создаёт '
            "дубль: первый раз отвечаем 201, повторно — 200. В обоих случаях "
            "возвращается само блюдо, как и в списке избранного."
        ),
    )
    def post(self, request):
        serializer = FavoriteCreateRequest(data=request.data)
        serializer.is_valid(raise_exception=True)
        dish = serializer.validated_data["dish"]

        # Уникальность пары (пользователь, блюдо) обеспечивает constraint в базе —
        # get_or_create лишь не даёт повторному нажатию «В избранное» упасть.
        _, created = Favorite.objects.get_or_create(user=request.user, dish=dish)
        payload = DishSerializer(dish_queryset().get(pk=dish.pk)).data
        return Response(payload, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


@extend_schema(
    summary="Убрать блюдо из избранного",
    responses={204: None, 404: OpenApiTypes.OBJECT},
    description=(
        "Удаляет блюдо из избранного текущего пользователя. Если блюда в "
        "избранном нет — 404. Чужая запись тоже даёт 404: выборка ограничена "
        "текущим пользователем, поэтому до чужой строки дойти невозможно."
    ),
)
class FavoriteDestroyView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, dish_id):
        # Фильтр по user — это и есть объектный уровень доступа: чужое
        # избранное недостижимо в принципе, а не «запрещено после проверки».
        deleted, _ = Favorite.objects.filter(user=request.user, dish_id=dish_id).delete()
        if not deleted:
            raise Http404("Блюдо не найдено в избранном.")
        return Response(status=status.HTTP_204_NO_CONTENT)
