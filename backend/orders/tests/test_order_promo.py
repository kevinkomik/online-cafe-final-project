"""Тесты применения промокода при оформлении заказа (М2).

Главные проверки здесь — про доверие: скидку считает сервер, клиент присылает
только код; лимит применений списывается при успешном заказе и не расходуется
на отказе; процент, зафиксированный в заказе, не меняется задним числом.
"""

from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from orders.models import Order
from orders.tests.helpers import make_promo
from testutils.factories import bearer, make_category, make_dish, make_user

ORDERS_URL = "/api/orders/"


class OrderPromoTestCase(APITestCase):
    def setUp(self):
        self.user = make_user(email="buyer@test.ru")
        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")

    def post_order(self, items=None, **overrides):
        payload = {
            "delivery_type": "pickup",
            "phone": "+79990001122",
            "items": items or [{"dish_id": self.latte.id, "quantity": 1}],
        }
        payload.update(overrides)
        return self.client.post(ORDERS_URL, payload, format="json", **bearer(self.user))


class OrderPromoApplicationTests(OrderPromoTestCase):
    def test_promo_discount_is_applied_to_order(self):
        promo = make_promo(code="SALE10", discount_percent=10)

        response = self.post_order(
            [{"dish_id": self.latte.id, "quantity": 2}],  # 560.00
            promo_code="SALE10",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["discount"], "56.00")
        self.assertEqual(response.data["total_price"], "504.00")
        self.assertEqual(response.data["promo_code"], promo.id)
        self.assertEqual(response.data["promo_code_value"], "SALE10")
        # Сумма товаров в ответе — до скидки: скидка показывается отдельной строкой
        self.assertEqual(response.data["items_price"], "560.00")

    def test_discount_is_applied_to_goods_only_not_to_delivery(self):
        make_promo(code="SALE10", discount_percent=10)

        response = self.post_order(
            [{"dish_id": self.latte.id, "quantity": 2}],  # 560 + 199 доставка
            delivery_type="delivery",
            address="ул. Ленина, 5, кв. 10",
            promo_code="SALE10",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["delivery_price"], "199.00")
        self.assertEqual(response.data["discount"], "56.00")
        self.assertEqual(response.data["total_price"], "703.00")

    def test_promo_code_is_saved_on_order(self):
        promo = make_promo(code="SALE10")

        self.post_order([{"dish_id": self.latte.id, "quantity": 1}], promo_code="SALE10")

        order = Order.objects.get()
        self.assertEqual(order.promo_code, promo)

    def test_order_without_promo_has_zero_discount(self):
        response = self.post_order()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["discount"], "0.00")
        self.assertIsNone(response.data["promo_code"])
        self.assertEqual(response.data["total_price"], "280.00")

    def test_blank_promo_code_is_ignored(self):
        response = self.post_order(promo_code="")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["discount"], "0.00")

    def test_promo_code_is_case_insensitive(self):
        make_promo(code="SALE10")

        response = self.post_order(promo_code="sale10")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["discount"], "28.00")


class OrderPromoUsageCounterTests(OrderPromoTestCase):
    def test_successful_order_increments_used_count(self):
        promo = make_promo(code="SALE10", max_uses=5)

        self.post_order(promo_code="SALE10")

        promo.refresh_from_db()
        self.assertEqual(promo.used_count, 1)

    def test_used_count_grows_with_each_order(self):
        promo = make_promo(code="SALE10", max_uses=5)

        self.post_order(promo_code="SALE10")
        self.post_order(promo_code="SALE10")

        promo.refresh_from_db()
        self.assertEqual(promo.used_count, 2)

    def test_last_use_is_allowed_and_next_order_is_rejected(self):
        promo = make_promo(code="SALE10", max_uses=1)

        first = self.post_order(promo_code="SALE10")
        second = self.post_order(promo_code="SALE10")

        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)
        self.assertEqual(second.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("promo_code", second.data)
        self.assertIn("исчерпан", str(second.data["promo_code"]))

        promo.refresh_from_db()
        self.assertEqual(promo.used_count, 1)
        self.assertEqual(Order.objects.count(), 1)

    def test_expired_promo_does_not_reserve_a_use(self):
        now = timezone.now()
        promo = make_promo(
            code="OLD",
            valid_from=now - timedelta(days=10),
            valid_until=now - timedelta(days=1),
        )

        response = self.post_order(promo_code="OLD")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        promo.refresh_from_db()
        self.assertEqual(promo.used_count, 0)

    def test_disabled_promo_does_not_reserve_a_use(self):
        promo = make_promo(code="OFF", is_active=False)

        response = self.post_order(promo_code="OFF")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        promo.refresh_from_db()
        self.assertEqual(promo.used_count, 0)


class OrderPromoRejectionTests(OrderPromoTestCase):
    def test_unknown_promo_code_is_rejected_with_reason(self):
        response = self.post_order(promo_code="ЖДУНЕТ")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("promo_code", response.data)
        self.assertIn("не найден", str(response.data["promo_code"]))
        self.assertFalse(Order.objects.exists())

    def test_order_below_minimum_amount_is_rejected(self):
        make_promo(code="BIG", min_amount=Decimal("1000.00"))

        response = self.post_order(
            [{"dish_id": self.latte.id, "quantity": 1}],  # 280.00 < 1000.00
            promo_code="BIG",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("1000", str(response.data["promo_code"]))
        self.assertFalse(Order.objects.exists())

    def test_order_at_minimum_amount_is_accepted(self):
        make_promo(code="BIG", min_amount=Decimal("560.00"), discount_percent=10)

        response = self.post_order(
            [{"dish_id": self.latte.id, "quantity": 2}],  # ровно 560.00
            promo_code="BIG",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["discount"], "56.00")


class OrderDiscountCannotBeForgedTests(OrderPromoTestCase):
    """Скидку и итог назначает сервер: присланные клиентом числа игнорируются."""

    def test_client_supplied_discount_is_ignored(self):
        make_promo(code="SALE10", discount_percent=10)

        response = self.post_order(
            [{"dish_id": self.latte.id, "quantity": 2}],
            promo_code="SALE10",
            discount="500.00",
            total_price="1.00",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["discount"], "56.00")
        self.assertEqual(response.data["total_price"], "504.00")

        order = Order.objects.get()
        self.assertEqual(order.discount, Decimal("56.00"))
        self.assertEqual(order.total_price, Decimal("504.00"))

    def test_client_cannot_attach_promo_by_id(self):
        """Присланный `promo_code` — это код, а не идентификатор записи."""
        promo = make_promo(code="SALE10", discount_percent=10)

        response = self.post_order(promo_code=str(promo.id))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("promo_code", response.data)

    def test_discount_snapshot_survives_percent_change(self):
        promo = make_promo(code="SALE10", discount_percent=10)
        created = self.post_order([{"dish_id": self.latte.id, "quantity": 2}], promo_code="SALE10")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)

        promo.discount_percent = 50
        promo.save(update_fields=["discount_percent"])

        order = Order.objects.get(pk=created.data["id"])
        self.assertEqual(order.discount, Decimal("56.00"))
        self.assertEqual(order.total_price, Decimal("504.00"))

        response = self.client.get(f"/api/orders/{order.id}/", **bearer(self.user))
        self.assertEqual(response.data["discount"], "56.00")
        self.assertEqual(response.data["total_price"], "504.00")

    def test_deleted_promo_keeps_order_discount(self):
        """Промокод удаляют — заказ обязан сохранить свою скидку."""
        promo = make_promo(code="SALE10", discount_percent=10)
        created = self.post_order([{"dish_id": self.latte.id, "quantity": 2}], promo_code="SALE10")

        promo.delete()

        order = Order.objects.get(pk=created.data["id"])
        self.assertIsNone(order.promo_code)
        self.assertEqual(order.discount, Decimal("56.00"))
        self.assertEqual(order.total_price, Decimal("504.00"))


class OrderPromoInListTests(OrderPromoTestCase):
    def test_my_orders_show_discount_and_promo(self):
        make_promo(code="SALE10", discount_percent=10)
        self.post_order([{"dish_id": self.latte.id, "quantity": 2}], promo_code="SALE10")

        response = self.client.get("/api/orders/my/", **bearer(self.user))

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        row = response.data[0]
        self.assertEqual(row["discount"], "56.00")
        self.assertEqual(row["promo_code_value"], "SALE10")
