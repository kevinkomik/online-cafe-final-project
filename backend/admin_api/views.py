from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from menu.models import Category, Dish
from menu.serializers import DishSerializer, DishWriteSerializer
from orders.models import Order
from orders.serializers import OrderSerializer
from reviews.models import Review

from .serializers import AdminCategorySerializer, AdminReviewSerializer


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


class AdminDishViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminRole]
    pagination_class = None

    def get_queryset(self):
        qs = (
            Dish.objects.select_related("category")
            .annotate(reviews_count=Count("reviews", filter=Q(reviews__is_approved=True)))
            .order_by("id")
        )

        category = self.request.query_params.get("category")
        if category:
            qs = qs.filter(category_id=category)
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(description__icontains=search))
        return qs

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
    responses={200: OpenApiTypes.OBJECT, 403: OpenApiTypes.OBJECT},
    description="Список заказов с фильтром по статусу и поиском по номеру и покупателю.",
)
class AdminOrderListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        qs = (
            Order.objects.select_related("user")
            .prefetch_related("items__dish")
            .order_by("-created_at")
        )
        status_param = request.query_params.get("status")
        if status_param:
            qs = qs.filter(status=status_param)
        delivery = request.query_params.get("delivery_type")
        if delivery:
            qs = qs.filter(delivery_type=delivery)
        search = request.query_params.get("search")
        if search:
            qs = qs.filter(
                Q(id__icontains=search)
                | Q(phone__icontains=search)
                | Q(user__email__icontains=search)
                | Q(user__full_name__icontains=search)
                | Q(address__icontains=search)
            )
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
