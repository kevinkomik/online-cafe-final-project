"""Тесты выгрузок (Р4): доступ, форматы файлов, фильтры и отсутствие N+1.

Выгрузка — администраторская операция: файлы содержат персональные данные
клиентов и выручку, поэтому проверяем не только содержимое, но и то, что гостя
и покупателя к ней не пускает.
"""

import codecs
import csv
import io
import re
from datetime import datetime, timedelta
from decimal import Decimal

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from openpyxl import load_workbook
from rest_framework import status
from rest_framework.test import APITestCase

from orders.models import Order
from testutils.factories import (
    bearer,
    make_admin,
    make_category,
    make_dish,
    make_order,
    make_user,
)

ORDERS_CSV_URL = "/api/admin/export/orders.csv"
ORDERS_XLSX_URL = "/api/admin/export/orders.xlsx"
ORDERS_PDF_URL = "/api/admin/export/orders.pdf"
DISHES_CSV_URL = "/api/admin/export/dishes.csv"
DISHES_XLSX_URL = "/api/admin/export/dishes.xlsx"
STATS_XLSX_URL = "/api/admin/export/stats.xlsx"
STATS_PDF_URL = "/api/admin/export/stats.pdf"

EXPORT_URLS = (
    ORDERS_CSV_URL,
    ORDERS_XLSX_URL,
    ORDERS_PDF_URL,
    DISHES_CSV_URL,
    DISHES_XLSX_URL,
    STATS_XLSX_URL,
    STATS_PDF_URL,
)

XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
PDF_MIME = "application/pdf"


def csv_rows(response):
    """Разбирает ответ выгрузки как CSV: BOM снимаем, разделитель — «;»."""
    text = response.content.decode("utf-8-sig")
    return list(csv.reader(io.StringIO(text), delimiter=";"))


def open_workbook(response):
    return load_workbook(io.BytesIO(response.content))


def headers_of(sheet):
    return [cell.value for cell in sheet[1]]


def pdf_page_count(content: bytes) -> int:
    """Число страниц PDF. `/Type /Page\\b` не задевает `/Type /Pages`."""
    return len(re.findall(rb"/Type /Page\b", content))


def pdf_text(content: bytes) -> str:
    """Достаёт текст из PDF: номера глифов → символы по таблице /ToUnicode.

    В потоке страницы лежат не буквы, а номера глифов шрифта, поэтому читаем
    две вещи: таблицу `/ToUnicode` (bfchar) и hex-строки операторов `Tj`.
    Проверка честная — разбирается готовый файл, а не промежуточные данные.
    """
    mapping: dict[str, str] = {}
    for block in re.findall(rb"beginbfchar\n(.*?)endbfchar", content, re.S):
        for glyph, unicode_hex in re.findall(rb"<([0-9A-F]{4})> <([0-9A-F]+)>", block):
            raw = bytes.fromhex(unicode_hex.decode("ascii"))
            mapping[glyph.decode("ascii")] = raw.decode("utf-16-be")

    chunks = []
    for payload in re.findall(rb"<([0-9A-F]+)> Tj", content):
        codes = payload.decode("ascii")
        chunks.append(
            "".join(mapping.get(codes[index : index + 4], "") for index in range(0, len(codes), 4))
        )
    return "\n".join(chunks)


class ExportAccessTests(APITestCase):
    """Доступ: только администратор, и только с JWT в заголовке."""

    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.customer = make_user(email="client@test.ru")

    def test_export_requires_authentication(self):
        for url in EXPORT_URLS:
            with self.subTest(url=url):
                response = self.client.get(url)

                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_export_is_forbidden_for_customer(self):
        """Главное требование: покупатель файлы выгрузки не получает."""
        for url in EXPORT_URLS:
            with self.subTest(url=url):
                response = self.client.get(url, **bearer(self.customer))

                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_export_is_available_for_admin(self):
        for url in EXPORT_URLS:
            with self.subTest(url=url):
                response = self.client.get(url, **bearer(self.admin))

                self.assertEqual(response.status_code, status.HTTP_200_OK, url)

    def test_token_is_not_accepted_in_query_string(self):
        """Токен передаётся только заголовком: ?token= не должен работать."""
        response = self.client.get(ORDERS_CSV_URL, {"token": "любой"})

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class ExportHeadersTests(APITestCase):
    """Content-Type, имя файла и запрет кеширования."""

    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru")
        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")
        make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)

    def get_file(self, url, **params):
        response = self.client.get(url, params, **bearer(self.admin))
        self.assertEqual(response.status_code, status.HTTP_200_OK, url)
        return response

    def test_orders_csv_has_csv_content_type_and_filename(self):
        response = self.get_file(ORDERS_CSV_URL)

        self.assertTrue(response["Content-Type"].startswith("text/csv"))
        disposition = response["Content-Disposition"]
        self.assertIn("attachment", disposition)
        self.assertIn("orders_", disposition)
        self.assertTrue(disposition.endswith('.csv"'), disposition)

    def test_orders_xlsx_has_spreadsheet_content_type_and_filename(self):
        response = self.get_file(ORDERS_XLSX_URL)

        self.assertEqual(response["Content-Type"], XLSX_MIME)
        disposition = response["Content-Disposition"]
        self.assertIn("attachment", disposition)
        self.assertIn("orders_", disposition)
        self.assertTrue(disposition.endswith('.xlsx"'), disposition)

    def test_dishes_and_stats_exports_have_expected_names(self):
        # У блюд нет периода, поэтому имя файла без дат.
        self.assertEqual(
            self.get_file(DISHES_CSV_URL)["Content-Disposition"],
            'attachment; filename="dishes.csv"',
        )
        self.assertEqual(
            self.get_file(DISHES_XLSX_URL)["Content-Disposition"],
            'attachment; filename="dishes.xlsx"',
        )
        self.assertTrue(
            self.get_file(STATS_XLSX_URL)["Content-Disposition"].startswith(
                'attachment; filename="stats_'
            )
        )

    def test_pdf_exports_have_pdf_content_type(self):
        for url in (ORDERS_PDF_URL, STATS_PDF_URL):
            with self.subTest(url=url):
                response = self.get_file(url)

                self.assertEqual(response["Content-Type"], PDF_MIME)
                self.assertTrue(
                    response["Content-Disposition"].endswith('.pdf"'),
                    response["Content-Disposition"],
                )

    def test_export_is_not_cached(self):
        response = self.get_file(ORDERS_CSV_URL)

        self.assertEqual(response["Cache-Control"], "no-store")


class OrdersCsvTests(APITestCase):
    """CSV: BOM, разделитель «;» и содержимое строк."""

    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru", full_name="Иван Петров")
        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")
        self.espresso = make_dish(category=self.category, name="Эспрессо", price="190.00")

    def export(self, **params):
        response = self.client.get(ORDERS_CSV_URL, params, **bearer(self.admin))
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content[:200])
        return response

    def test_csv_starts_with_bom_and_uses_semicolon(self):
        make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)

        response = self.export()

        self.assertTrue(
            response.content.startswith(codecs.BOM_UTF8),
            "Без BOM Excel показывает кириллицу кракозябрами",
        )
        header_line = response.content.decode("utf-8-sig").splitlines()[0]
        self.assertIn(";", header_line)
        self.assertTrue(header_line.startswith("№ заказа;"), header_line)

    def test_csv_contains_one_row_per_order(self):
        make_order(user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED)
        make_order(user=self.user, items=[(self.espresso, 1)], status=Order.Status.NEW)

        rows = csv_rows(self.export())

        self.assertEqual(len(rows), 3, "заголовок и два заказа")
        self.assertEqual(
            len({len(row) for row in rows}), 1, "у всех строк одинаковое число колонок"
        )
        by_items = {row[8]: row for row in rows[1:]}
        self.assertEqual(set(by_items), {"Латте × 2", "Эспрессо × 1"})
        latte = by_items["Латте × 2"]
        self.assertEqual(latte[2], "Иван Петров")
        self.assertEqual(latte[9], "560.00")
        self.assertEqual(latte[11], "560.00")

    def test_csv_is_empty_but_valid_without_orders(self):
        rows = csv_rows(self.export())

        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0][0], "№ заказа")


class OrdersXlsxTests(APITestCase):
    """XLSX: книга открывается openpyxl, числа и даты — настоящие."""

    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru", full_name="Иван Петров")
        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")

    def export(self, url=ORDERS_XLSX_URL, **params):
        response = self.client.get(url, params, **bearer(self.admin))
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content[:200])
        return response

    def test_orders_xlsx_has_headers_bold_and_expected_row_count(self):
        make_order(user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED)
        make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.NEW)

        sheet = open_workbook(self.export()).active

        self.assertEqual(sheet.title, "Заказы")
        headers = headers_of(sheet)
        self.assertEqual(headers[0], "№ заказа")
        self.assertIn("Итого, ₽", headers)
        self.assertEqual(sheet.max_row, 3, "заголовок и две строки данных")
        self.assertTrue(sheet.cell(row=1, column=1).font.bold, "заголовки должны быть жирными")
        self.assertEqual(sheet.freeze_panes, "A2")

    def test_orders_xlsx_writes_numbers_as_numbers_and_dates_as_dates(self):
        order = make_order(user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED)

        sheet = open_workbook(self.export()).active
        headers = headers_of(sheet)
        total_cell = sheet.cell(row=2, column=headers.index("Итого, ₽") + 1)
        date_cell = sheet.cell(row=2, column=headers.index("Дата") + 1)

        self.assertIsInstance(total_cell.value, (int, float))
        self.assertEqual(Decimal(str(total_cell.value)), order.total_price)
        self.assertIsInstance(date_cell.value, datetime)

    def test_orders_xlsx_columns_have_width(self):
        make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)

        sheet = open_workbook(self.export()).active

        widths = [sheet.column_dimensions[letter].width for letter in ("A", "B", "C", "J")]
        self.assertTrue(all(width and width >= 10 for width in widths), widths)

    def test_dishes_xlsx_contains_price_and_availability(self):
        make_dish(category=self.category, name="Эспрессо", price="190.00", is_available=False)

        sheet = open_workbook(self.export(DISHES_XLSX_URL)).active

        self.assertEqual(sheet.title, "Блюда")
        headers = headers_of(sheet)
        self.assertEqual(headers[:5], ["ID", "Название", "Категория", "Цена, ₽", "В наличии"])
        self.assertEqual(sheet.max_row, 3)
        price_column = headers.index("Цена, ₽") + 1
        self.assertIsInstance(sheet.cell(row=2, column=price_column).value, (int, float))
        self.assertEqual(sheet.cell(row=2, column=headers.index("В наличии") + 1).value, "да")
        self.assertEqual(sheet.cell(row=3, column=headers.index("В наличии") + 1).value, "нет")

    def test_stats_xlsx_has_three_sheets_and_matches_stats_api(self):
        make_order(user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED)
        make_order(user=self.user, items=[(self.latte, 9)], status=Order.Status.CANCELLED)
        today = timezone.localdate().isoformat()

        stats_api = self.client.get(
            "/api/admin/stats/", {"from": today, "to": today}, **bearer(self.admin)
        ).data
        workbook = open_workbook(self.export(STATS_XLSX_URL, **{"from": today, "to": today}))

        self.assertEqual(workbook.sheetnames, ["Сводка", "Выручка по дням", "Топ блюд"])
        summary = workbook["Сводка"]
        values = {
            summary.cell(row=row, column=1).value: summary.cell(row=row, column=2).value
            for row in range(1, summary.max_row + 1)
        }
        self.assertEqual(values["Заказов"], stats_api["summary"]["orders_count"])
        self.assertEqual(values["Клиентов"], stats_api["summary"]["clients_count"])
        self.assertEqual(
            Decimal(str(values["Выручка, ₽"])), Decimal(stats_api["summary"]["revenue"])
        )
        # отменённый заказ в выручку не попадает: 2 × 280
        self.assertEqual(values["Выручка, ₽"], 560.0)

    def test_stats_xlsx_top_dishes_uses_snapshot_price(self):
        make_order(user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED)
        today = timezone.localdate().isoformat()

        workbook = open_workbook(self.export(STATS_XLSX_URL, **{"from": today, "to": today}))
        top = workbook["Топ блюд"]

        self.assertEqual(headers_of(top), ["№", "Блюдо", "Продано, шт", "Выручка, ₽"])
        self.assertEqual(top.cell(row=2, column=2).value, "Латте")
        self.assertEqual(top.cell(row=2, column=3).value, 2)
        self.assertEqual(Decimal(str(top.cell(row=2, column=4).value)), Decimal("560.00"))


class PdfExportTests(APITestCase):
    """PDF: файл валиден, шрифт встроен, текст извлекается, таблица переносится."""

    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru", full_name="Иван Петров")
        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")

    def export(self, url, **params):
        response = self.client.get(url, params, **bearer(self.admin))
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content[:200])
        return response

    def test_orders_pdf_is_a_valid_document(self):
        make_order(user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED)

        content = self.export(ORDERS_PDF_URL).content

        self.assertTrue(content.startswith(b"%PDF-1.4"))
        self.assertTrue(content.rstrip().endswith(b"%%EOF"))
        self.assertEqual(pdf_page_count(content), 1)
        # Шрифт встроен целиком, иначе кириллица не отобразится
        self.assertIn(b"/FontFile2", content)
        self.assertIn(b"/Subtype /Type0", content)
        self.assertIn(b"/ToUnicode", content)

    def test_orders_pdf_contains_readable_russian_text(self):
        make_order(user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED)
        today = timezone.localdate().isoformat()

        text = pdf_text(self.export(ORDERS_PDF_URL, **{"from": today, "to": today}).content)

        self.assertIn("КафеОнлайн — заказы", text)
        self.assertIn("Иван Петров", text)
        self.assertIn("560,00 ₽", text)
        self.assertIn("Выдан / Доставлен", text)

    def test_orders_pdf_breaks_long_tables_into_pages_with_header(self):
        for _ in range(40):
            make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        today = timezone.localdate().isoformat()

        content = self.export(ORDERS_PDF_URL, **{"from": today, "to": today}).content
        pages = pdf_page_count(content)

        self.assertGreaterEqual(pages, 2, "40 заказов не помещаются на одну страницу")
        # Заголовок таблицы повторяется на каждой странице — по нему и считаем
        self.assertEqual(pdf_text(content).count("Получение"), pages)

    def test_stats_pdf_contains_summary_and_top_dishes(self):
        make_order(user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED)
        make_order(user=self.user, items=[(self.latte, 5)], status=Order.Status.CANCELLED)
        today = timezone.localdate().isoformat()

        text = pdf_text(self.export(STATS_PDF_URL, **{"from": today, "to": today}).content)

        self.assertIn("КафеОнлайн — сводка по продажам", text)
        self.assertIn("Выручка по дням", text)
        self.assertIn("Топ блюд", text)
        self.assertIn("Латте", text)
        # Отменённый заказ в выручку не входит: 2 × 280
        self.assertIn("560,00 ₽", text)

    def test_orders_pdf_respects_status_filter(self):
        make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        make_order(user=self.user, items=[(self.latte, 9)], status=Order.Status.CANCELLED)
        today = timezone.localdate().isoformat()

        text = pdf_text(
            self.export(
                ORDERS_PDF_URL,
                status=Order.Status.CANCELLED,
                **{"from": today, "to": today},
            ).content
        )

        self.assertIn("Отменён", text)
        self.assertNotIn("Выдан / Доставлен", text)


class ExportFilterTests(APITestCase):
    """Фильтры выгрузки повторяют фильтры списков."""

    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru", full_name="Иван Петров")
        self.category = make_category(name="Кофе")
        self.desserts = make_category(name="Десерты")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")
        self.cake = make_dish(category=self.desserts, name="Чизкейк", price="320.00")
        self.today = timezone.localdate()

    def orders_export(self, **params):
        response = self.client.get(ORDERS_CSV_URL, params, **bearer(self.admin))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return csv_rows(response)

    def test_status_filter_leaves_only_matching_orders(self):
        make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        make_order(user=self.user, items=[(self.cake, 1)], status=Order.Status.CANCELLED)

        rows = self.orders_export(status=Order.Status.COMPLETED)

        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1][7], "Выдан / Доставлен")

    def test_period_filter_excludes_orders_outside_the_range(self):
        old = make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        Order.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=40))
        make_order(user=self.user, items=[(self.cake, 1)], status=Order.Status.COMPLETED)

        today = self.today.isoformat()
        rows = self.orders_export(**{"from": today, "to": today})

        self.assertEqual(len(rows), 2, "заказ сорокадневной давности в период не входит")
        self.assertEqual(rows[1][8], "Чизкейк × 1")

    def test_search_filter_matches_client_and_address(self):
        make_order(
            user=self.user,
            items=[(self.latte, 1)],
            delivery_type=Order.DeliveryType.DELIVERY,
            address="ул. Ленина, 5",
            status=Order.Status.COMPLETED,
        )
        make_order(user=self.user, items=[(self.cake, 1)], status=Order.Status.COMPLETED)

        by_address = self.orders_export(search="Ленина")
        by_client = self.orders_export(search="Петров")

        self.assertEqual(len(by_address), 2)
        self.assertEqual(by_address[1][8], "Латте × 1")
        self.assertEqual(len(by_client), 3)

    def test_delivery_type_filter_leaves_only_matching_orders(self):
        make_order(
            user=self.user,
            items=[(self.latte, 1)],
            delivery_type=Order.DeliveryType.DELIVERY,
            address="ул. Ленина, 5",
            status=Order.Status.COMPLETED,
        )
        make_order(user=self.user, items=[(self.cake, 1)], status=Order.Status.COMPLETED)

        rows = self.orders_export(delivery_type=Order.DeliveryType.DELIVERY)

        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1][8], "Латте × 1")

    def test_dishes_export_respects_category_and_search(self):
        make_dish(category=self.category, name="Эспрессо", price="190.00")

        by_category = self.client.get(
            DISHES_CSV_URL, {"category": self.desserts.id}, **bearer(self.admin)
        )
        by_search = self.client.get(DISHES_CSV_URL, {"search": "Эспрессо"}, **bearer(self.admin))

        self.assertEqual(len(csv_rows(by_category)), 2)
        self.assertEqual(csv_rows(by_category)[1][1], "Чизкейк")
        self.assertEqual(len(csv_rows(by_search)), 2)
        self.assertEqual(csv_rows(by_search)[1][1], "Эспрессо")

    def test_dishes_export_respects_availability(self):
        make_dish(category=self.category, name="Эспрессо", price="190.00", is_available=False)

        response = self.client.get(DISHES_CSV_URL, {"available": "false"}, **bearer(self.admin))

        rows = csv_rows(response)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1][1], "Эспрессо")


class ExportQueryCountTests(APITestCase):
    """Выгрузка не должна делать запрос на каждую строку (N+1)."""

    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru")
        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")
        self.espresso = make_dish(category=self.category, name="Эспрессо", price="190.00")

    def export_query_count(self):
        with CaptureQueriesContext(connection) as captured:
            response = self.client.get(ORDERS_XLSX_URL, **bearer(self.admin))
            self.assertEqual(response.status_code, status.HTTP_200_OK)
        return len(captured.captured_queries)

    def test_query_count_does_not_grow_with_number_of_orders(self):
        make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        one_order = self.export_query_count()

        for _ in range(5):
            make_order(
                user=self.user,
                items=[(self.latte, 1), (self.espresso, 2)],
                status=Order.Status.COMPLETED,
            )
        six_orders = self.export_query_count()

        self.assertEqual(
            one_order, six_orders, "число запросов не должно зависеть от числа заказов"
        )
