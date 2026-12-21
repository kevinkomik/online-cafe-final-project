from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from analytics.stats import parse_date
from menu.models import Category, Dish
from menu.serializers import DishSerializer, DishWriteSerializer
from orders.models import Order, PromoCode
from orders.serializers import OrderSerializer
from reviews.models import Review

from .serializers import AdminCategorySerializer, AdminPromoCodeSerializer, AdminReviewSerializer

# Параметры фильтрации заказов: одни и те же у списка и у выгрузки (Р4).
ORDER_FILTER_PARAMETERS = [
    OpenApiParameter("from", OpenApiTypes.DATE, description="Начало периода (включительно)"),
    OpenApiParameter("to", OpenApiTypes.DATE, description="Конец периода (включительно)"),
    OpenApiParameter(
        "status",
        OpenApiTypes.STR,
        description="Статус заказа: new, accepted, cooking, ready, completed, cancelled",
    ),
    OpenApiParameter(
        "delivery_type",
        OpenApiTypes.STR,
        description="Способ получения: pickup или delivery",
    ),
    OpenApiParameter(
        "search",
        OpenApiTypes.STR,
        description="Поиск по номеру, клиенту, телефону и адресу",
    ),
]

# Параметры фильтрации блюд: тоже общие для списка и выгрузки.
DISH_FILTER_PARAMETERS = [
    OpenApiParameter("category", OpenApiTypes.INT, description="Идентификатор категории"),
    OpenApiParameter("search", OpenApiTypes.STR, description="Поиск по названию и описанию"),
    OpenApiParameter(
        "available",
        OpenApiTypes.STR,
        description="Наличие: true — только в наличии, false — только снятые с продажи",
    ),
]


def orders_queryset():
    """Заказы с жадно загруженными связями.

    `select_related`/`prefetch_related` здесь принципиальны: список и выгрузка
    показывают клиента и состав заказа, а без предзагрузки на каждую строку
    уходил бы отдельный запрос к базе (N+1).
    """
    return (
        Order.objects.select_related("user").prefetch_related("items__dish").order_by("-created_at")
    )


def filter_orders(queryset, params):
    """Фильтры заказов: период, статус, способ получения, поиск.

    Вынесено из представления, чтобы список `/api/admin/orders/` и выгрузка
    `/api/admin/export/orders.*` фильтровали одинаково: в отчёте должно быть
    ровно то, что менеджер видит на экране.
    """
    date_from = parse_date(params.get("from"), None)
    if date_from:
        queryset = queryset.filter(created_at__date__gte=date_from)

    date_to = parse_date(params.get("to"), None)
    if date_to:
        queryset = queryset.filter(created_at__date__lte=date_to)

    status_param = params.get("status")
    if status_param:
        queryset = queryset.filter(status=status_param)

    delivery = params.get("delivery_type")
    if delivery:
        queryset = queryset.filter(delivery_type=delivery)

    search = params.get("search")
    if search:
        queryset = queryset.filter(
            Q(id__icontains=search)
            | Q(phone__icontains=search)
            | Q(user__email__icontains=search)
            | Q(user__full_name__icontains=search)
            | Q(address__icontains=search)
        )
    return queryset


def filter_dishes(queryset, params):
    """Фильтры блюд: категория, поиск по названию и описанию, наличие."""
    category = params.get("category")
    if category:
        queryset = queryset.filter(category_id=category)

    search = params.get("search")
    if search:
        queryset = queryset.filter(Q(name__icontains=search) | Q(description__icontains=search))

    available = params.get("available")
    if available in ("true", "True", "1"):
        queryset = queryset.filter(is_available=True)
    elif available in ("false", "False", "0"):
        queryset = queryset.filter(is_available=False)
    return queryset


class AdminCategoryViewSet(viewsets.ModelViewSet):
    serializer_class = AdminCategorySerializer
    permission_classes = [IsAdminRole]
    pagination_class = None

    def get_queryset(self):
        return Category.objects.annotate(dishes_count=Count("dishes")).order_by("id")

    def destroy(self, request, *args, **kwargs):
        category = self.get_object()
        if category.dishes.exists():
            return Response(
                {
                    "detail": "Нельзя удалить категорию, в которой есть блюда. Сначала перенесите или удалите их."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)


@extend_schema_view(
    list=extend_schema(
        summary="Промокоды",
        description=(
            "Все промокоды с числом применений. Список без пагинации: "
            "менеджеру нужен весь набор сразу, чтобы видеть остатки лимитов."
        ),
    ),
    create=extend_schema(
        summary="Создать промокод",
        description="Код хранится в верхнем регистре; скидка — от 1 до 90 процентов.",
    ),
    partial_update=extend_schema(
        summary="Изменить промокод",
        description="Правка любых полей, включая деактивацию (`is_active: false`).",
    ),
    destroy=extend_schema(
        summary="Удалить промокод",
        description=(
            "Удаление доступно только для промокода без применений. "
            "Использованный промокод отключают, а не удаляют — история заказов "
            "хранит на него ссылку."
        ),
    ),
)
class AdminPromoCodeViewSet(viewsets.ModelViewSet):
    serializer_class = AdminPromoCodeSerializer
    permission_classes = [IsAdminRole]
    pagination_class = None

    def get_queryset(self):
        return PromoCode.objects.all().order_by("-created_at")

    def destroy(self, request, *args, **kwargs):
        promo = self.get_object()
        if promo.used_count > 0:
            return Response(
                {
                    "detail": (
                        "Промокод уже применялся в заказах — удалять его нельзя. "
                        "Отключите его (is_active = false), чтобы он перестал действовать."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)


@extend_schema_view(
    list=extend_schema(
        summary="Блюда для менеджера",
        parameters=DISH_FILTER_PARAMETERS,
        description=(
            "Полный список блюд (без пагинации) с фильтром по категории, "
            "поиску и наличию. Те же фильтры понимает выгрузка "
            "/api/admin/export/dishes.*"
        ),
    ),
)
class AdminDishViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminRole]
    pagination_class = None

    def get_queryset(self):
        qs = (
            Dish.objects.select_related("category")
            .annotate(reviews_count=Count("reviews", filter=Q(reviews__is_approved=True)))
            .order_by("id")
        )
        return filter_dishes(qs, self.request.query_params)

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return DishWriteSerializer
        return DishSerializer

    def destroy(self, request, *args, **kwargs):
        dish = self.get_object()
        if dish.order_items.exists():
            return Response(
                {
                    "detail": "Блюдо есть в истории заказов — удаление запрещено. Снимите его с продажи (is_available)."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)


@extend_schema(
    summary="Заказы для менеджера",
    parameters=ORDER_FILTER_PARAMETERS,
    responses={200: OpenApiTypes.OBJECT, 403: OpenApiTypes.OBJECT},
    description=(
        "Список заказов с фильтром по периоду, статусу и способу получения "
        "и поиском по номеру и покупателю. Те же фильтры понимает выгрузка "
        "/api/admin/export/orders.*"
    ),
)
class AdminOrderListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        qs = filter_orders(orders_queryset(), request.query_params)
        return Response(OrderSerializer(qs, many=True, context={"request": request}).data)


@extend_schema(
    summary="Сменить статус заказа",
    request=OpenApiTypes.OBJECT,
    responses={200: OrderSerializer, 400: OpenApiTypes.OBJECT, 403: OpenApiTypes.OBJECT},
    description="Переводит заказ в новый статус. Разрешены только допустимые переходы.",
)
class AdminOrderStatusView(APIView):
    permission_classes = [IsAdminRole]

    def patch(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        new_status = request.data.get("status")
        valid = dict(Order.Status.choices)
        if new_status not in valid:
            return Response(
                {"status": ["Недопустимый статус."]}, status=status.HTTP_400_BAD_REQUEST
            )

        if new_status == order.status:
            return Response(OrderSerializer(order, context={"request": request}).data)

        if new_status not in order.allowed_next_statuses():
            return Response(
                {
                    "status": [
                        f"Недопустимый переход «{order.get_status_display()}» → "
                        f"«{valid[new_status]}»."
                    ]
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        order.status = new_status
        order.save(update_fields=["status", "updated_at"])
        return Response(OrderSerializer(order, context={"request": request}).data)


@extend_schema(
    summary="Отзывы на модерации",
    responses={200: OpenApiTypes.OBJECT, 403: OpenApiTypes.OBJECT},
    description="Список отзывов с фильтром по состоянию модерации.",
)
class AdminReviewListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        qs = Review.objects.select_related("user", "dish", "order").order_by("-created_at")
        approved = request.query_params.get("approved")
        if approved in ("true", "1", "True"):
            qs = qs.filter(is_approved=True)
        elif approved in ("false", "0", "False"):
            qs = qs.filter(is_approved=False)
        search = request.query_params.get("search")
        if search:
            qs = qs.filter(Q(text__icontains=search) | Q(dish__name__icontains=search))
        return Response(AdminReviewSerializer(qs, many=True).data)


@extend_schema(
    summary="Одобрить или отклонить отзыв",
    request=OpenApiTypes.OBJECT,
    responses={200: AdminReviewSerializer, 403: OpenApiTypes.OBJECT, 404: OpenApiTypes.OBJECT},
    description="Меняет состояние модерации. В рейтинг блюда идут только одобренные отзывы.",
)
class AdminReviewApproveView(APIView):
    permission_classes = [IsAdminRole]

    def patch(self, request, pk):
        review = get_object_or_404(Review, pk=pk)
        value = request.data.get("is_approved")
        if not isinstance(value, bool):
            return Response(
                {"is_approved": ["Ожидается true или false."]}, status=status.HTTP_400_BAD_REQUEST
            )
        review.is_approved = value
        review.save(update_fields=["is_approved"])
        return Response(AdminReviewSerializer(review).data)
