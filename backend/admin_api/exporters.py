"""Сборка файлов выгрузки (Р4): CSV и XLSX формируются на сервере.

Здесь нет представлений и нет обращений к базе — только превращение уже
выбранных данных в байты файла. Благодаря этому одна и та же таблица отчёта
отдаётся и в CSV, и в XLSX, без дублирования правил.
"""

import csv
import io
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from django.utils import timezone
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter

# CSV для Excel в русской локали: разделитель «;» и BOM — см. пояснение
# в csv_bytes().
CSV_DELIMITER = ";"
CSV_ENCODING = "utf-8-sig"

CSV_MIME = "text/csv"
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

MONEY_FORMAT = "#,##0.00"
RATING_FORMAT = "0.0"
INTEGER_FORMAT = "0"
DATETIME_FORMAT = "DD.MM.YYYY HH:MM"
DATE_FORMAT = "DD.MM.YYYY"

# Ширина колонки в Excel подбирается по содержимому, но в разумных пределах:
# слишком узкая колонка нечитаема, слишком широкая уводит таблицу за экран.
MIN_COLUMN_WIDTH = 10
MAX_COLUMN_WIDTH = 60

ORDER_HEADERS = (
    "№ заказа",
    "Дата",
    "Клиент",
    "Email",
    "Телефон",
    "Тип получения",
    "Адрес",
    "Статус",
    "Состав заказа",
    "Блюда, ₽",
    "Доставка, ₽",
    "Итого, ₽",
)

ORDER_NUMBER_FORMATS = (
    None,
    DATETIME_FORMAT,
    None,
    None,
    None,
    None,
    None,
    None,
    None,
    MONEY_FORMAT,
    MONEY_FORMAT,
    MONEY_FORMAT,
)

DISH_HEADERS = (
    "ID",
    "Название",
    "Категория",
    "Цена, ₽",
    "В наличии",
    "Рейтинг",
    "Отзывов",
    "Добавлено",
)

DISH_NUMBER_FORMATS = (
    None,
    None,
    None,
    MONEY_FORMAT,
    None,
    RATING_FORMAT,
    INTEGER_FORMAT,
    DATE_FORMAT,
)

STATS_DAY_HEADERS = ("Дата", "Заказов", "Выручка, ₽")
STATS_DAY_NUMBER_FORMATS = (DATE_FORMAT, INTEGER_FORMAT, MONEY_FORMAT)

STATS_TOP_HEADERS = ("№", "Блюдо", "Продано, шт", "Выручка, ₽")
STATS_TOP_NUMBER_FORMATS = (INTEGER_FORMAT, None, INTEGER_FORMAT, MONEY_FORMAT)

STATS_SUMMARY_NUMBER_FORMATS = (None, None)


@dataclass
class Sheet:
    """Лист книги Excel: название, строки и, если нужно, заголовки с форматами."""

    title: str
    rows: Sequence[Sequence[Any]]
    headers: Sequence[str] | None = None
    number_formats: Sequence[str | None] = ()


def _boolean_text(value: bool) -> str:
    """Булево в отчёте — человекочитаемое «да»/«нет», а не TRUE/FALSE."""
    return "да" if value else "нет"


def _csv_value(value) -> str:
    """Приводит значение ячейки к строке, которую правильно поймёт Excel."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return _boolean_text(value)
    if isinstance(value, datetime):
        moment = timezone.localtime(value) if timezone.is_aware(value) else value
        return moment.strftime("%d.%m.%Y %H:%M")
    if isinstance(value, date):
        return value.strftime("%d.%m.%Y")
    if isinstance(value, Decimal):
        return str(value.quantize(Decimal("0.01")))
    return str(value)


def csv_bytes(headers: Sequence[str], rows: Sequence[Sequence[Any]]) -> bytes:
    """Собирает CSV-файл и возвращает его байты.

    Два решения, без которых Excel открывает выгрузку неправильно:

    * разделитель — точка с запятой, а не запятая: Excel в русской локали
      считает запятую десятичным разделителем и без «;» свалил бы всю строку
      в одну колонку;
    * кодировка — `utf-8-sig` (UTF-8 с BOM): без метки в начале файла Excel
      определяет кодировку как ANSI и показывает кириллицу кракозябрами.

    Переводы строк — CRLF: так файл одинаково выглядит в Excel и в блокноте.
    """
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=CSV_DELIMITER, lineterminator="\r\n")
    writer.writerow(headers)
    writer.writerows([_csv_value(cell) for cell in row] for row in rows)
    return buffer.getvalue().encode(CSV_ENCODING)


def _xlsx_value(value):
    """Приводит значение ячейки к типу, который понимает Excel.

    Числа должны попасть в книгу числами, а не строками: иначе в Excel не
    работают суммы, сортировка и формат ячеек, а выгрузка превращается
    в картинку с цифрами.

    Даты Excel хранит без часового пояса, поэтому переводим их в местное время
    проекта и снимаем tzinfo — иначе openpyxl отказывается сохранять книгу.
    """
    if isinstance(value, bool):
        return _boolean_text(value)
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, datetime):
        moment = timezone.localtime(value) if timezone.is_aware(value) else value
        return moment.replace(tzinfo=None)
    return value


def _apply_number_formats(worksheet, number_formats: Sequence[str | None]) -> None:
    """Проставляет формат числовым колонкам (деньги, даты, целые)."""
    for column_index, number_format in enumerate(number_formats, start=1):
        if not number_format:
            continue
        for row in worksheet.iter_rows(min_col=column_index, max_col=column_index):
            for cell in row:
                cell.number_format = number_format


def _autosize_columns(worksheet) -> None:
    """Ширина колонок по содержимому — выгрузку не нужно растягивать руками."""
    for column_index, cells in enumerate(worksheet.iter_cols(), start=1):
        width = MIN_COLUMN_WIDTH
        for cell in cells:
            if cell.value is not None:
                width = max(width, len(str(cell.value)))
        letter = get_column_letter(column_index)
        worksheet.column_dimensions[letter].width = min(width + 2, MAX_COLUMN_WIDTH)


def _write_sheet(workbook: Workbook, sheet: Sheet, is_first: bool) -> None:
    worksheet = workbook.active if is_first else workbook.create_sheet()
    worksheet.title = sheet.title

    if sheet.headers:
        worksheet.append(list(sheet.headers))
        for cell in worksheet[1]:
            cell.font = Font(bold=True)
            cell.alignment = Alignment(vertical="center")
        # Строка заголовков остаётся на экране при прокрутке длинного отчёта
        worksheet.freeze_panes = "A2"

    for row in sheet.rows:
        worksheet.append([_xlsx_value(cell) for cell in row])

    _apply_number_formats(worksheet, sheet.number_formats)
    _autosize_columns(worksheet)

    if sheet.headers and worksheet.max_row > 1:
        worksheet.auto_filter.ref = worksheet.dimensions


def xlsx_bytes(sheets: Sequence[Sheet]) -> bytes:
    """Собирает книгу Excel: жирные заголовки, ширины, числовые форматы."""
    workbook = Workbook()
    for index, sheet in enumerate(sheets):
        _write_sheet(workbook, sheet, is_first=index == 0)

    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def orders_table(orders) -> tuple[tuple[str, ...], list[tuple], tuple]:
    """Таблица заказов: одни и те же колонки для CSV и XLSX.

    `orders` — queryset с `select_related('user')` и `prefetch_related('items__dish')`:
    состав заказа берётся из предзагруженных позиций, без запроса на строку.
    """
    rows = [
        (
            order.id,
            order.created_at,
            order.user.full_name,
            order.user.email,
            order.phone,
            order.get_delivery_type_display(),
            order.address,
            order.get_status_display(),
            ", ".join(f"{item.dish.name} × {item.quantity}" for item in order.items.all()),
            order.items_price,
            order.delivery_price,
            order.total_price,
        )
        for order in orders
    ]
    return ORDER_HEADERS, rows, ORDER_NUMBER_FORMATS


def dishes_table(dishes) -> tuple[tuple[str, ...], list[tuple], tuple]:
    """Таблица блюд с ценой, наличием, рейтингом и числом отзывов."""
    rows = [
        (
            dish.id,
            dish.name,
            dish.category.name,
            dish.price,
            dish.is_available,
            round(dish.rating, 1) if dish.rating is not None else None,
            dish.reviews_count or 0,
            dish.created_at,
        )
        for dish in dishes
    ]
    return DISH_HEADERS, rows, DISH_NUMBER_FORMATS


def stats_sheets(data: dict, start: date, end: date) -> list[Sheet]:
    """Листы отчёта-сводки: итоги за период, выручка по дням, топ блюд."""
    summary = data["summary"]
    summary_rows = (
        ("Период", f"{start:%d.%m.%Y} — {end:%d.%m.%Y}"),
        ("Заказов", summary["orders_count"]),
        ("Выручка, ₽", Decimal(summary["revenue"])),
        ("Средний чек, ₽", Decimal(summary["avg_check"])),
        ("Клиентов", summary["clients_count"]),
    )

    orders_by_day = {row["date"]: row["count"] for row in data["orders_by_day"]}
    revenue_by_day = {row["date"]: row["revenue"] for row in data["revenue_by_day"]}
    day_rows = [
        (date.fromisoformat(day), orders_by_day.get(day, 0), Decimal(revenue_by_day.get(day, "0")))
        for day in sorted(set(orders_by_day) | set(revenue_by_day))
    ]

    top_rows = [
        (position, row["name"], row["quantity"], Decimal(row["revenue"]))
        for position, row in enumerate(data["top_dishes"], start=1)
    ]

    return [
        Sheet(title="Сводка", rows=summary_rows, number_formats=STATS_SUMMARY_NUMBER_FORMATS),
        Sheet(
            title="Выручка по дням",
            headers=STATS_DAY_HEADERS,
            rows=day_rows,
            number_formats=STATS_DAY_NUMBER_FORMATS,
        ),
        Sheet(
            title="Топ блюд",
            headers=STATS_TOP_HEADERS,
            rows=top_rows,
            number_formats=STATS_TOP_NUMBER_FORMATS,
        ),
    ]
