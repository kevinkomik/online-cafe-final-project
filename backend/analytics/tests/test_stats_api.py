"""Тесты аналитики: админский доступ и корректность агрегатов."""
from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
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

STATS_URL = "/api/admin/stats/"


class StatsAccessTests(APITestCase):
    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru")

    def test_stats_require_authentication(self):
        response = self.client.get(STATS_URL)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_stats_are_forbidden_for_regular_client(self):
        """Главное требование: статистика закрыта от обычного клиента."""
        response = self.client.get(STATS_URL, **bearer(self.user))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_stats_are_available_for_admin(self):
        response = self.client.get(STATS_URL, **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        for key in ("orders_by_day", "revenue_by_day", "top_dishes", "summary"):
            self.assertIn(key, response.data)


class StatsContentTests(APITestCase):
    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru")
        self.other = make_user(email="other@test.ru")

        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")
        self.espresso = make_dish(category=self.category, name="Эспрессо", price="190.00")

        self.today = timezone.localdate().isoformat()

    def stats(self, date_from=None, date_to=None):
        params = {
            "from": date_from or self.today,
            "to": date_to or self.today,
        }
        response = self.client.get(STATS_URL, params, **bearer(self.admin))
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        return response.data

    def test_summary_counts_orders_revenue_and_clients(self):
        make_order(user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED)
        make_order(user=self.other, items=[(self.espresso, 1)], status=Order.Status.COMPLETED)

        data = self.stats()

        self.assertEqual(data["summary"]["orders_count"], 2)
        self.assertEqual(data["summary"]["revenue"], "750.00")
        self.assertEqual(data["summary"]["avg_check"], "375.00")
        self.assertEqual(data["summary"]["clients_count"], 2)

    def test_cancelled_orders_are_excluded(self):
        make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        make_order(
            user=self.other, items=[(self.latte, 5)], status=Order.Status.CANCELLED
        )

        data = self.stats()

        self.assertEqual(data["summary"]["orders_count"], 1)
        self.assertEqual(data["summary"]["revenue"], "280.00")

    def test_delivery_price_is_included_in_revenue(self):
        make_order(
            user=self.user, items=[(self.latte, 1)],
            delivery_type=Order.DeliveryType.DELIVERY,
            address="ул. Ленина, 5",
            status=Order.Status.COMPLETED,
        )

        data = self.stats()

        # 280 за блюдо + 199 за доставку
        self.assertEqual(data["summary"]["revenue"], "479.00")
        self.assertEqual(data["summary"]["avg_check"], "479.00")

    def test_top_dishes_use_snapshot_price(self):
        """Выручка в топе считается по `price_at_order`, а не по текущему прайсу."""
        order = make_order(
            user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED
        )
        # цена блюда меняется уже после заказа
        self.latte.price = Decimal("999.00")
        self.latte.save(update_fields=["price"])

        data = self.stats()
        top = {row["dish_id"]: row for row in data["top_dishes"]}

        self.assertIn(self.latte.id, top)
        self.assertEqual(top[self.latte.id]["quantity"], 2)
        self.assertEqual(top[self.latte.id]["revenue"], "560.00")
        self.assertEqual(data["summary"]["revenue"], "560.00")
        self.assertIsNotNone(order.pk)

    def test_orders_by_day_has_no_gaps(self):
        """Даже без заказов период отдаётся по дням, без «дыр» в графике."""
        make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        start = (timezone.localdate() - timedelta(days=2)).isoformat()

        data = self.stats(date_from=start)

        self.assertEqual(len(data["orders_by_day"]), 3)
        self.assertEqual(len(data["revenue_by_day"]), 3)
        dates = [row["date"] for row in data["orders_by_day"]]
        self.assertEqual(dates, sorted(dates))
        self.assertEqual(data["orders_by_day"][-1]["count"], 1)
        self.assertEqual(data["orders_by_day"][0]["count"], 0)
        self.assertEqual(data["revenue_by_day"][0]["revenue"], "0.00")

    def test_reversed_period_is_normalised(self):
        make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        start = (timezone.localdate() - timedelta(days=2)).isoformat()

        reversed_data = self.stats(date_from=self.today, date_to=start)

        self.assertEqual(reversed_data["from"], start)
        self.assertEqual(reversed_data["to"], self.today)
        self.assertEqual(reversed_data["summary"]["orders_count"], 1)

    def test_orders_of_other_days_are_not_counted(self):
        old = make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        Order.objects.filter(pk=old.pk).update(
            created_at=timezone.now() - timedelta(days=10)
        )

        data = self.stats()

        self.assertEqual(data["summary"]["orders_count"], 0)
        self.assertEqual(data["summary"]["revenue"], "0.00")
        self.assertEqual(data["summary"]["avg_check"], "0.00")
