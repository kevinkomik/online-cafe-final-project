"""Представления уведомлений (М3).

Все адреса требуют авторизации и всегда работают только с уведомлениями
текущего пользователя: выборка начинается с `filter(user=request.user)`,
поэтому до чужой записи нельзя дойти даже зная её идентификатор — вместо 403
приходит 404 (не раскрываем само существование чужого уведомления).
"""

from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification
from .serializers import MarkAllRead, NotificationSerializer, UnreadCount


class NotificationListView(generics.ListAPIView):
    """GET /api/notifications/ — лента текущего пользователя."""

    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    # Пагинация не нужна: список ограничен личными уведомлениями, а страница
    # уведомлений показывает их целиком — как «Мои заказы».
    pagination_class = None

    def get_queryset(self):
        # Генератор схемы OpenAPI вызывает вьюху без пользователя, поэтому
        # self.request.user здесь анонимный — отдаём пустой список.
        if getattr(self, "swagger_fake_view", False):
            return Notification.objects.none()
        return Notification.objects.filter(user=self.request.user)


@extend_schema(
    summary="Сколько уведомлений не прочитано",
    responses={200: UnreadCount, 403: OpenApiTypes.OBJECT},
    description=(
        'Возвращает только число `{"count": N}` — без списка уведомлений. '
        "Адрес опрашивается шапкой сайта каждые 30 секунд, поэтому выполняет "
        "один запрос COUNT и не сериализует записи."
    ),
)
class NotificationUnreadCountView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        count = Notification.objects.filter(user=request.user, is_read=False).count()
        return Response({"count": count})


@extend_schema(
    summary="Прочитать все уведомления",
    request=None,
    responses={200: MarkAllRead, 403: OpenApiTypes.OBJECT},
    description=(
        "Помечает прочитанными все непрочитанные уведомления текущего "
        "пользователя. Возвращает число изменённых записей."
    ),
)
class NotificationReadAllView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        # Один UPDATE вместо обхода списка в Python: уведомлений может быть
        # много, а тело запроса здесь не нужно.
        updated = Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({"updated": updated})


@extend_schema(
    summary="Прочитать одно уведомление",
    request=None,
    responses={200: NotificationSerializer, 404: OpenApiTypes.OBJECT},
    description=(
        "Помечает прочитанным одно уведомление и возвращает его. Чужое "
        "уведомление недоступно — ответ 404, как и для несуществующего."
    ),
)
class NotificationReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        notification = get_object_or_404(Notification, pk=pk, user=request.user)
        if not notification.is_read:
            notification.is_read = True
            notification.save(update_fields=["is_read"])
        return Response(NotificationSerializer(notification).data)
