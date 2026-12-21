from datetime import date, datetime, timedelta
from decimal import Decimal

from django.db.models import Count, Sum
from django.db.models.functions import TruncDate
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from orders.models import Order, OrderItem


def _parse_date(value, default):
    if not value:
        return default
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except (ValueError, TypeError):
        return default


def _money(value):
    return str(Decimal(value or 0).quantize(Decimal("0.01")))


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
        today = date.today()
        start = _parse_date(request.query_params.get("from"), today - timedelta(days=29))
        end = _parse_date(request.query_params.get("to"), today)
        if start > end:
            start, end = end, start

        orders = Order.objects.filter(
            created_at__date__gte=start, created_at__date__lte=end
        ).exclude(status=Order.Status.CANCELLED)

        # --- заказы и выручка по дням (с заполнением нулевых дней) ---
        orders_raw = (
            orders.annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(count=Count("id"))
            .order_by("day")
        )
        revenue_raw = (
            orders.annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(revenue=Sum("total_price"))
            .order_by("day")
        )
        orders_map = {row["day"]: row["count"] for row in orders_raw}
        revenue_map = {row["day"]: row["revenue"] for row in revenue_raw}

        orders_by_day, revenue_by_day = [], []
        cursor = start
        while cursor <= end:
            orders_by_day.append({"date": cursor.isoformat(), "count": orders_map.get(cursor, 0)})
            revenue_by_day.append(
                {"date": cursor.isoformat(), "revenue": _money(revenue_map.get(cursor))}
            )
            cursor += timedelta(days=1)

        # --- топ-5 блюд ---
        top_rows = list(
            OrderItem.objects.filter(order__in=orders)
            .values("dish_id", "dish__name")
            .annotate(quantity=Sum("quantity"))
            .order_by("-quantity")[:5]
        )
        top_ids = [row["dish_id"] for row in top_rows]
        revenue_by_dish = {dish_id: Decimal("0") for dish_id in top_ids}
        for item in OrderItem.objects.filter(order__in=orders, dish_id__in=top_ids).only(
            "dish_id", "quantity", "price_at_order"
        ):
            revenue_by_dish[item.dish_id] += item.price_at_order * item.quantity

        top_dishes = [
            {
                "dish_id": row["dish_id"],
                "name": row["dish__name"],
                "quantity": row["quantity"],
                "revenue": _money(revenue_by_dish.get(row["dish_id"], 0)),
            }
            for row in top_rows
        ]

        # --- сводка ---
        summary_raw = orders.aggregate(
            orders_count=Count("id"), revenue=Sum("total_price")
        )
        orders_count = summary_raw["orders_count"] or 0
        revenue = summary_raw["revenue"] or Decimal("0")
        avg_check = (revenue / orders_count) if orders_count else Decimal("0")

        return Response(
            {
                "from": start.isoformat(),
                "to": end.isoformat(),
                "orders_by_day": orders_by_day,
                "revenue_by_day": revenue_by_day,
                "top_dishes": top_dishes,
                "summary": {
                    "orders_count": orders_count,
                    "revenue": _money(revenue),
                    "avg_check": _money(avg_check),
                    "clients_count": orders.values("user_id").distinct().count(),
                },
            }
        )
