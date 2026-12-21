from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole

from .stats import collect_stats, resolve_period


@extend_schema(
    summary="Статистика по заказам",
    parameters=[
        OpenApiParameter("from", OpenApiTypes.DATE, description="Начало периода (включительно)"),
        OpenApiParameter("to", OpenApiTypes.DATE, description="Конец периода (включительно)"),
    ],
    responses={
        200: OpenApiTypes.OBJECT,
        403: OpenApiTypes.OBJECT,
    },
    description=(
        "Агрегации по заказам за период: число заказов и выручка по дням, "
        "топ-5 блюд по количеству, сводка (заказы, выручка, средний чек, "
        "число клиентов). Отменённые заказы в расчёт не входят."
    ),
)
class StatsView(APIView):
    """/api/admin/stats/?from=&to= — агрегации по заказам."""

    permission_classes = [IsAdminRole]

    def get(self, request):
        start, end = resolve_period(request.query_params)
        return Response(collect_stats(start, end))
