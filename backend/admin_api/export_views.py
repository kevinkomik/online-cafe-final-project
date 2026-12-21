"""Выгрузка отчётов (Р4): файлы собираются на сервере.

Скачивание идёт «с токеном»: эндпоинты требуют JWT и роль администратора,
а фронтенд забирает файл обычным запросом с заголовком
`Authorization: Bearer <токен>` и отдаёт пользователю уже готовый blob.
Токен в query-параметре не используется намеренно — он попал бы в логи
сервера и в историю браузера, а файл перестал бы быть защищённым.
"""

from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from analytics.stats import collect_stats, resolve_period
from menu.views import dish_queryset

from .exporters import (
    CSV_MIME,
    XLSX_MIME,
    Sheet,
    csv_bytes,
    dishes_table,
    orders_table,
    stats_sheets,
    xlsx_bytes,
)
from .pdf import PDF_MIME, build_orders_pdf, build_stats_pdf
from .views import (
    DISH_FILTER_PARAMETERS,
    ORDER_FILTER_PARAMETERS,
    filter_dishes,
    filter_orders,
    orders_queryset,
)

# Период нужен и сводке: у неё нет других фильтров.
PERIOD_PARAMETERS = ORDER_FILTER_PARAMETERS[:2]

# Ошибки одинаковы у всех выгрузок: 401 — нет токена, 403 — не администратор.
ERROR_RESPONSES = {
    401: OpenApiTypes.OBJECT,
    403: OpenApiTypes.OBJECT,
}


def _file_response(content: bytes, content_type: str, filename: str) -> HttpResponse:
    """Отдаёт файл вложением.

    `no-store` обязателен: в выгрузке персональные данные клиентов, кешировать
    её в браузере или на прокси нельзя.
    """
    response = HttpResponse(content, content_type=content_type)
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    response["Cache-Control"] = "no-store"
    return response


def _filename(prefix: str, extension: str, start=None, end=None) -> str:
    """Имя файла: префикс отчёта и, если он за период, даты начала и конца."""
    if start is None or end is None:
        return f"{prefix}.{extension}"
    return f"{prefix}_{start:%Y-%m-%d}_{end:%Y-%m-%d}.{extension}"


def dishes_queryset():
    """Блюда с рейтингом и числом отзывов — в устойчивом порядке.

    Явная сортировка обязательна: `dish_queryset()` добавляет агрегаты
    (GROUP BY), а Django не применяет `Meta.ordering` к группирующим запросам —
    без `order_by` строки в отчёте шли бы в произвольном порядке, и две
    выгрузки одного и того же списка отличались бы друг от друга.
    """
    return dish_queryset().order_by("id")


class BaseExportView(APIView):
    """Общее для всех выгрузок: только администратор, файл собирает `build`."""

    permission_classes = [IsAdminRole]

    def build(self, request) -> tuple[bytes, str, str]:
        """Возвращает (содержимое файла, content-type, имя файла)."""
        raise NotImplementedError

    def get(self, request):
        content, content_type, filename = self.build(request)
        return _file_response(content, content_type, filename)


@extend_schema(
    summary="Выгрузка заказов в CSV",
    parameters=ORDER_FILTER_PARAMETERS,
    responses={(200, CSV_MIME): OpenApiTypes.BINARY, **ERROR_RESPONSES},
    description=(
        "Заказы за период в CSV: разделитель «;», кодировка UTF-8 с BOM — "
        "файл корректно открывается в Excel с русской локалью. "
        "Фильтры те же, что у списка заказов: from, to, status, delivery_type, search."
    ),
)
class ExportOrdersCsvView(BaseExportView):
    def build(self, request):
        start, end = resolve_period(request.query_params)
        orders = filter_orders(orders_queryset(), request.query_params)
        headers, rows, _ = orders_table(orders)
        return csv_bytes(headers, rows), CSV_MIME, _filename("orders", "csv", start, end)


@extend_schema(
    summary="Выгрузка заказов в XLSX",
    parameters=ORDER_FILTER_PARAMETERS,
    responses={(200, XLSX_MIME): OpenApiTypes.BINARY, **ERROR_RESPONSES},
    description=(
        "Заказы за период книгой Excel: жирные заголовки, ширины колонок, "
        "даты и суммы — настоящими числами и датами, а не строками. "
        "Фильтры те же, что у списка заказов: from, to, status, delivery_type, search."
    ),
)
class ExportOrdersXlsxView(BaseExportView):
    def build(self, request):
        start, end = resolve_period(request.query_params)
        orders = filter_orders(orders_queryset(), request.query_params)
        headers, rows, number_formats = orders_table(orders)
        sheet = Sheet(title="Заказы", headers=headers, rows=rows, number_formats=number_formats)
        return xlsx_bytes([sheet]), XLSX_MIME, _filename("orders", "xlsx", start, end)


@extend_schema(
    summary="Выгрузка блюд в CSV",
    parameters=DISH_FILTER_PARAMETERS,
    responses={(200, CSV_MIME): OpenApiTypes.BINARY, **ERROR_RESPONSES},
    description=(
        "Список блюд с ценой, наличием, рейтингом и числом отзывов. "
        "Фильтры те же, что у списка блюд: category, search, available."
    ),
)
class ExportDishesCsvView(BaseExportView):
    def build(self, request):
        dishes = filter_dishes(dishes_queryset(), request.query_params)
        headers, rows, _ = dishes_table(dishes)
        return csv_bytes(headers, rows), CSV_MIME, _filename("dishes", "csv")


@extend_schema(
    summary="Выгрузка блюд в XLSX",
    parameters=DISH_FILTER_PARAMETERS,
    responses={(200, XLSX_MIME): OpenApiTypes.BINARY, **ERROR_RESPONSES},
    description=(
        "Список блюд книгой Excel: цена — числом с денежным форматом, "
        "рейтинг и число отзывов — отдельными колонками. "
        "Фильтры те же, что у списка блюд: category, search, available."
    ),
)
class ExportDishesXlsxView(BaseExportView):
    def build(self, request):
        dishes = filter_dishes(dishes_queryset(), request.query_params)
        headers, rows, number_formats = dishes_table(dishes)
        sheet = Sheet(title="Блюда", headers=headers, rows=rows, number_formats=number_formats)
        return xlsx_bytes([sheet]), XLSX_MIME, _filename("dishes", "xlsx")


@extend_schema(
    summary="Выгрузка сводки по продажам в XLSX",
    parameters=PERIOD_PARAMETERS,
    responses={(200, XLSX_MIME): OpenApiTypes.BINARY, **ERROR_RESPONSES},
    description=(
        "Отчёт за период книгой Excel из трёх листов: «Сводка» (заказы, "
        "выручка, средний чек, клиенты), «Выручка по дням» и «Топ блюд». "
        "Цифры совпадают с /api/admin/stats/ — считается по тем же правилам. "
        "Отменённые заказы в расчёт не входят."
    ),
)
class ExportStatsXlsxView(BaseExportView):
    def build(self, request):
        start, end = resolve_period(request.query_params)
        data = collect_stats(start, end)
        sheets = stats_sheets(data, start, end)
        return xlsx_bytes(sheets), XLSX_MIME, _filename("stats", "xlsx", start, end)


@extend_schema(
    summary="Выгрузка сводки по продажам в CSV",
    parameters=PERIOD_PARAMETERS,
    responses={(200, CSV_MIME): OpenApiTypes.BINARY, **ERROR_RESPONSES},
    description=(
        "Отчёт за период таблицей с разделителем «;» — открывается в Excel. "
        "Три раздела в одном файле: итоги, выручка по дням и топ блюд. "
        "Цифры совпадают с /api/admin/stats/. Отменённые заказы в расчёт "
        "не входят, как и в остальных отчётах."
    ),
)
class ExportStatsCsvView(BaseExportView):
    def build(self, request):
        start, end = resolve_period(request.query_params)
        data = collect_stats(start, end)

        # Один файл на три раздела: сводка, выручка по дням, топ блюд.
        # Первая колонка — раздел, чтобы таблицу можно было отфильтровать
        # в Excel, не разбирая пустые строки между блоками.
        headers = ["Раздел", "Показатель", "Значение"]
        rows = []

        summary = data["summary"]
        rows.append(["Сводка", "Заказов", summary["orders_count"]])
        rows.append(["Сводка", "Выручка, ₽", summary["revenue"]])
        rows.append(["Сводка", "Средний чек, ₽", summary["avg_check"]])
        rows.append(["Сводка", "Клиентов", summary["clients_count"]])

        for row in data["revenue_by_day"]:
            rows.append(["Выручка по дням", row["date"], row["revenue"]])

        for row in data["top_dishes"]:
            rows.append(["Топ блюд", row["name"], f'{row["quantity"]} шт. на {row["revenue"]} ₽'])

        for row in data.get("orders_by_status", []):
            rows.append(["Заказы по статусам", row["label"], row["count"]])

        return csv_bytes(headers, rows), CSV_MIME, _filename("stats", "csv", start, end)


@extend_schema(
    summary="Печатная форма заказов в PDF",
    parameters=ORDER_FILTER_PARAMETERS,
    responses={(200, PDF_MIME): OpenApiTypes.BINARY, **ERROR_RESPONSES},
    description=(
        "Готовая к печати форма списка заказов за период: таблица с клиентом, "
        "телефоном, статусом и суммой. Длинная таблица переносится на следующие "
        "страницы с повтором заголовков, внизу — номер страницы. "
        "Фильтры те же, что у списка заказов: from, to, status, delivery_type, search."
    ),
)
class ExportOrdersPdfView(BaseExportView):
    def build(self, request):
        start, end = resolve_period(request.query_params)
        orders = list(filter_orders(orders_queryset(), request.query_params))
        return (
            build_orders_pdf(orders, start, end),
            PDF_MIME,
            _filename("orders", "pdf", start, end),
        )


@extend_schema(
    summary="Печатная форма сводки по продажам в PDF",
    parameters=PERIOD_PARAMETERS,
    responses={(200, PDF_MIME): OpenApiTypes.BINARY, **ERROR_RESPONSES},
    description=(
        "Готовая к печати сводка за период: итоги (заказы, выручка, средний чек, "
        "клиенты), выручка по дням и топ блюд. Цифры совпадают с /api/admin/stats/. "
        "Отменённые заказы в расчёт не входят."
    ),
)
class ExportStatsPdfView(BaseExportView):
    def build(self, request):
        start, end = resolve_period(request.query_params)
        data = collect_stats(start, end)
        return build_stats_pdf(data, start, end), PDF_MIME, _filename("stats", "pdf", start, end)
