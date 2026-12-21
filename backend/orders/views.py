from django.db.models import Prefetch
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOwnerOrAdmin

from .models import Order, OrderItem
from .serializers import OrderCreateSerializer, OrderSerializer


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
