"""Агрегаты по заказам для статистики и выгрузок.

Логика вынесена из представления: одни и те же цифры нужны и в JSON-ответе
`/api/admin/stats/`, и в файле `stats.xlsx` (Р4). Общая реализация гарантирует,
что в отчёте и в интерфейсе не разойдутся числа.
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

from django.db.models import Count, Sum
from django.db.models.functions import TruncDate

from orders.models import Order, OrderItem

# Период по умолчанию — последние 30 дней, включая сегодняшний.
DEFAULT_PERIOD_DAYS = 30


def parse_date(value, default):
    """Разбирает дату вида ГГГГ-ММ-ДД; при ошибке возвращает default."""
    if not value:
        return default
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except (ValueError, TypeError):
        return default


def money(value):
    """Сумма строкой с двумя знаками после запятой — как в остальном API."""
    return str(Decimal(value or 0).quantize(Decimal("0.01")))


def resolve_period(query_params, today=None):
    """Период отчёта из параметров `from`/`to` (обе границы включительно)."""
    today = today or date.today()
    start = parse_date(query_params.get("from"), today - timedelta(days=DEFAULT_PERIOD_DAYS - 1))
    end = parse_date(query_params.get("to"), today)
    if start > end:
        start, end = end, start
    return start, end


def collect_stats(start, end):
    """Считает агрегаты за период: заказы и выручку по дням, топ блюд, сводку.

    Отменённые заказы в расчёт не входят — они не приносят выручки.
    """
    orders = Order.objects.filter(created_at__date__gte=start, created_at__date__lte=end).exclude(
        status=Order.Status.CANCELLED
    )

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
            {"date": cursor.isoformat(), "revenue": money(revenue_map.get(cursor))}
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
            "revenue": money(revenue_by_dish.get(row["dish_id"], 0)),
        }
        for row in top_rows
    ]

    # --- разбивка по статусам (модуль М4) ---
    #
    # Считается по ВСЕМ заказам периода, включая отменённые: сводка выше
    # отменённые исключает (они не выручка), а здесь нужно видеть, сколько
    # заказов до какого статуса дошло. Поэтому отдельный запрос, а не
    # производная от `orders`.
    status_rows = (
        Order.objects.filter(created_at__date__gte=start, created_at__date__lte=end)
        .values("status")
        .annotate(count=Count("id"))
    )
    counts_by_status = {row["status"]: row["count"] for row in status_rows}
    # Порядок — как в жизненном цикле заказа, а не как придётся:
    # так диаграмма читается слева направо, от новых к завершённым.
    orders_by_status = [
        {
            "status": value,
            "label": label,
            "count": counts_by_status.get(value, 0),
        }
        for value, label in Order.Status.choices
    ]

    # --- сводка ---
    summary_raw = orders.aggregate(orders_count=Count("id"), revenue=Sum("total_price"))
    orders_count = summary_raw["orders_count"] or 0
    revenue = summary_raw["revenue"] or Decimal("0")
    avg_check = (revenue / orders_count) if orders_count else Decimal("0")

    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "orders_by_day": orders_by_day,
        "revenue_by_day": revenue_by_day,
        "top_dishes": top_dishes,
        "orders_by_status": orders_by_status,
        "summary": {
            "orders_count": orders_count,
            "revenue": money(revenue),
            "avg_check": money(avg_check),
            "clients_count": orders.values("user_id").distinct().count(),
        },
    }
