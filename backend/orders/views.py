from django.db.models import Prefetch
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOwnerOrAdmin

from .models import Order, OrderItem
from .promo import NOT_FOUND_REASON, find_promo, money
from .serializers import (
    OrderCreateSerializer,
    OrderSerializer,
    PromoCheckResultSerializer,
    PromoCheckSerializer,
)


def order_qs():
    return Order.objects.select_related("user").prefetch_related(
        Prefetch("items", queryset=OrderItem.objects.select_related("dish"))
    )


def schema_fake_view(view) -> bool:
    """True, когда вьюху вызывает генератор схемы, а не настоящий запрос.

    В этом режиме `request.user` — анонимный, и обращение к нему падает.
    Проверка позволяет отдать пустой queryset вместо исключения.
    """
    return bool(getattr(view, "swagger_fake_view", False))


class OrderListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        if schema_fake_view(self):
            return Order.objects.none()
        return order_qs().filter(user=self.request.user)

    def get_serializer_class(self):
        if self.request.method == "POST":
            return OrderCreateSerializer
        return OrderSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = serializer.save()
        order = order_qs().get(pk=order.pk)
        return Response(
            OrderSerializer(order, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class OrderDetailView(generics.RetrieveAPIView):
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated, IsOwnerOrAdmin]

    def get_queryset(self):
        return order_qs()

    def get_object(self):
        obj = super().get_object()
        self.check_object_permissions(self.request, obj)
        return obj


@extend_schema(
    summary="Проверить промокод",
    request=PromoCheckSerializer,
    responses={200: PromoCheckResultSerializer, 400: OpenApiTypes.OBJECT},
    description=(
        "Проверяет код промокода и считает скидку от переданной суммы товаров. "
        "Отказ возвращается кодом 200 с `valid: false` и понятной причиной "
        "в поле `reason` (не найден, отключён, срок не начался, просрочен, "
        "лимит исчерпан, сумма меньше минимальной). Доступно и гостям."
    ),
)
class PromoCheckView(APIView):
    """Публичная проверка промокода для корзины."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = PromoCheckSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        code = serializer.validated_data["code"]
        amount = serializer.validated_data["amount"]

        promo = find_promo(code)
        if promo is None:
            return Response(
                PromoCheckResultSerializer({"valid": False, "reason": NOT_FOUND_REASON}).data
            )

        reason = promo.invalid_reason(amount=amount)
        if reason:
            return Response(PromoCheckResultSerializer({"valid": False, "reason": reason}).data)

        discount = promo.discount_for(amount)
        return Response(
            PromoCheckResultSerializer(
                {
                    "valid": True,
                    "code": promo.code,
                    "discount_percent": promo.discount_percent,
                    "discount": discount,
                    "total_after": money(amount - discount),
                }
            ).data
        )


@extend_schema(
    request=None,
    responses={200: OrderSerializer, 400: None, 403: None, 404: None},
    description="Отменяет заказ покупателя. Доступно только для статуса «Новый».",
)
class OrderCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            order = order_qs().get(pk=pk)
        except Order.DoesNotExist:
            return Response({"detail": "Заказ не найден."}, status=status.HTTP_404_NOT_FOUND)

        if order.user_id != request.user.id and not request.user.is_admin_role:
            return Response({"detail": "Нет доступа к заказу."}, status=status.HTTP_403_FORBIDDEN)

        if order.status != Order.Status.NEW:
            return Response(
                {"detail": "Отменить можно только заказ в статусе «Новый»."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        order.status = Order.Status.CANCELLED
        order.save(update_fields=["status", "updated_at"])
        return Response(OrderSerializer(order, context={"request": request}).data)
