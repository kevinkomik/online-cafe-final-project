from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from config.pagination import ReviewPagination

from .models import Review
from .serializers import ReviewCreateSerializer, ReviewModerationSerializer, ReviewSerializer


@extend_schema(
    summary="Создать отзыв о блюде",
    request=ReviewCreateSerializer,
    responses={201: ReviewSerializer, 400: OpenApiTypes.OBJECT, 401: OpenApiTypes.OBJECT},
    description=(
        "Отзыв можно оставить только по выполненному заказу, в котором было это "
        "блюдо, и один раз на пару (заказ, блюдо). `order_id` можно не передавать: "
        "сервер сам найдёт подходящий заказ — это тот же заказ, по которому "
        "на странице блюда показана форма отзыва (`can_review`). "
        "Новый отзыв попадает в модерацию (`is_approved=false`)."
    ),
)
class ReviewCreateView(generics.CreateAPIView):
    serializer_class = ReviewCreateSerializer
    permission_classes = [IsAuthenticated]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        review = serializer.save()
        return Response(ReviewSerializer(review).data, status=status.HTTP_201_CREATED)


@extend_schema(
    summary="Одобренные отзывы о блюде",
    responses={200: ReviewSerializer(many=True)},
    description=(
        "Публичный список: видны только одобренные отзывы, самые свежие первыми. "
        "Отдаётся постранично (требование М1, кнопка «Показать ещё»): "
        "размер страницы — 6, номер страницы задаётся параметром `page`, "
        "размер — `page_size` (не больше 50). Общее число отзывов приходит "
        "в поле `count`."
    ),
)
class DishReviewListView(generics.ListAPIView):
    serializer_class = ReviewSerializer
    permission_classes = [AllowAny]
    pagination_class = ReviewPagination

    def get_queryset(self):
        # Генератор схемы вызывает вьюху без параметров адреса, поэтому
        # self.kwargs["pk"] там отсутствует — отдаём пустой queryset.
        if getattr(self, "swagger_fake_view", False):
            return Review.objects.none()
        return Review.objects.filter(dish_id=self.kwargs["pk"], is_approved=True).select_related(
            "user", "dish", "order"
        )


@extend_schema(
    summary="Отклонить отзыв или вернуть его в очередь",
    request=ReviewModerationSerializer,
    responses={200: ReviewSerializer, 400: OpenApiTypes.OBJECT, 404: OpenApiTypes.OBJECT},
    description=(
        '`{"is_rejected": true}` — отклонить отзыв: он снимается с публикации и '
        "уходит из очереди «На модерации», но остаётся в базе (в отличие от "
        "удаления, решение модератора можно пересмотреть). "
        '`{"is_rejected": false}` — вернуть отзыв в очередь на модерацию.'
    ),
)
class AdminReviewRejectView(APIView):
    """`PATCH /api/admin/reviews/{id}/reject/` — отклонение отзыва (М1).

    Парный адрес к `/api/admin/reviews/{id}/approve/`: там решение «опубликовать»
    (`is_approved`), здесь — «отклонить» (`is_rejected`). Вынесен в приложение
    reviews, потому что здесь же живёт флаг `is_rejected` и правило модерации.
    """

    permission_classes = [IsAdminRole]

    def patch(self, request, pk):
        review = get_object_or_404(Review, pk=pk)
        value = request.data.get("is_rejected")
        if not isinstance(value, bool):
            return Response(
                {"is_rejected": ["Ожидается true или false."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        review.is_rejected = value
        if value:
            # Отклонённый отзыв не может остаться опубликованным: иначе он
            # висел бы в рейтинге блюда, хотя модератор его отклонил.
            review.is_approved = False
        review.save(update_fields=["is_rejected", "is_approved"])
        return Response(ReviewSerializer(review).data)
