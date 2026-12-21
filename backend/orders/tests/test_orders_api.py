"""Тесты API заказов: расчёт суммы, снимок цены, правила домена."""

from decimal import Decimal

from rest_framework import status
from rest_framework.test import APITestCase

from orders.models import Order, OrderItem
from testutils.factories import bearer, make_category, make_dish, make_user

ORDERS_URL = "/api/orders/"


class OrderApiTestCase(APITestCase):
    def setUp(self):
        self.user = make_user(email="buyer@test.ru")
        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")
        self.espresso = make_dish(category=self.category, name="Эспрессо", price="190.00")
        self.sold_out = make_dish(
            category=self.category, name="Тирамису", price="420.00", is_available=False
        )

    def post_order(self, payload):
        return self.client.post(ORDERS_URL, payload, format="json", **bearer(self.user))

    def payload(self, items, **overrides):
        data = {
            "delivery_type": "pickup",
            "phone": "+79990001122",
            "items": items,
        }
        data.update(overrides)
        return data


class OrderCreationTests(OrderApiTestCase):
    def test_create_pickup_order_recomputes_totals_server_side(self):
        response = self.post_order(self.payload([{"dish_id": self.latte.id, "quantity": 2}]))

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["status"], "new")
        self.assertEqual(response.data["delivery_type"], "pickup")
        self.assertEqual(response.data["delivery_price"], "0.00")
        self.assertEqual(response.data["total_price"], "560.00")
        self.assertEqual(response.data["items_price"], "560.00")

        self.assertEqual(len(response.data["items"]), 1)
        item = response.data["items"][0]
        self.assertEqual(item["dish"], self.latte.id)
        self.assertEqual(item["dish_name"], "Латте")
        self.assertEqual(item["quantity"], 2)
        self.assertEqual(item["price_at_order"], "280.00")
        self.assertEqual(item["sum"], "560.00")

    def test_create_order_sums_several_dishes(self):
        response = self.post_order(
            self.payload(
                [
                    {"dish_id": self.latte.id, "quantity": 2},  # 560
                    {"dish_id": self.espresso.id, "quantity": 1},  # 190
                ]
            )
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["total_price"], "750.00")
        self.assertEqual(response.data["items_price"], "750.00")
        self.assertEqual(len(response.data["items"]), 2)

    def test_delivery_adds_delivery_price_and_keeps_items_price(self):
        response = self.post_order(
            self.payload(
                [{"dish_id": self.latte.id, "quantity": 2}],
                delivery_type="delivery",
                address="ул. Ленина, 5, кв. 10",
            )
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["delivery_price"], "199.00")
        self.assertEqual(response.data["items_price"], "560.00")
        self.assertEqual(response.data["total_price"], "759.00")

    def test_order_is_bound_to_request_user(self):
        self.post_order(self.payload([{"dish_id": self.latte.id, "quantity": 1}]))

        order = Order.objects.get()
        self.assertEqual(order.user, self.user)

    def test_db_state_matches_response(self):
        self.post_order(self.payload([{"dish_id": self.latte.id, "quantity": 3}]))

        order = Order.objects.get()
        item = OrderItem.objects.get(order=order)
        self.assertEqual(order.total_price, Decimal("840.00"))
        self.assertEqual(item.price_at_order, Decimal("280.00"))
        self.assertEqual(item.quantity, 3)


class OrderPriceSnapshotTests(OrderApiTestCase):
    """`price_at_order` — снимок цены: изменение прайса не переписывает историю."""

    def setUp(self):
        super().setUp()
        response = self.post_order(self.payload([{"dish_id": self.latte.id, "quantity": 2}]))
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.order_id = response.data["id"]
        self.created_total = response.data["total_price"]

    def test_price_at_order_survives_dish_price_change(self):
        self.latte.price = Decimal("999.00")
        self.latte.save(update_fields=["price"])

        response = self.client.get(f"/api/orders/{self.order_id}/", **bearer(self.user))

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["items"][0]["price_at_order"], "280.00")
        self.assertEqual(response.data["total_price"], self.created_total)

        item = OrderItem.objects.get(order_id=self.order_id)
        self.assertEqual(item.price_at_order, Decimal("280.00"))
        self.assertEqual(item.sum, Decimal("560.00"))

    def test_new_order_after_price_change_uses_new_price(self):
        self.latte.price = Decimal("300.00")
        self.latte.save(update_fields=["price"])

        response = self.post_order(self.payload([{"dish_id": self.latte.id, "quantity": 1}]))

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["total_price"], "300.00")

        # Старый заказ не изменился
        old = Order.objects.get(pk=self.order_id)
        self.assertEqual(old.total_price, Decimal(self.created_total))

    def test_client_supplied_price_is_ignored(self):
        """Цену назначает сервер: поля цены из запроса не принимаются."""
        response = self.post_order(
            self.payload(
                [
                    {
                        "dish_id": self.latte.id,
                        "quantity": 1,
                        "price": "0.01",
                        "price_at_order": "0.01",
                        "sum": "0.01",
                    }
                ]
            )
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["total_price"], "280.00")
        self.assertEqual(response.data["items"][0]["price_at_order"], "280.00")


class OrderValidationTests(OrderApiTestCase):
    def test_empty_cart_is_rejected(self):
        response = self.post_order(self.payload([]))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("items", response.data)
        self.assertFalse(Order.objects.exists())

    def test_delivery_requires_address(self):
        response = self.post_order(
            self.payload(
                [{"dish_id": self.latte.id, "quantity": 1}],
                delivery_type="delivery",
                address="",
            )
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("address", response.data)
        self.assertFalse(Order.objects.exists())

    def test_delivery_with_blank_spaces_address_is_rejected(self):
        response = self.post_order(
            self.payload(
                [{"dish_id": self.latte.id, "quantity": 1}],
                delivery_type="delivery",
                address="    ",
            )
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("address", response.data)

    def test_pickup_does_not_require_address(self):
        response = self.post_order(self.payload([{"dish_id": self.latte.id, "quantity": 1}]))

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["address"], "")

    def test_phone_must_have_at_least_10_digits(self):
        response = self.post_order(
            self.payload([{"dish_id": self.latte.id, "quantity": 1}], phone="123")
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("phone", response.data)

    def test_invalid_delivery_type_is_rejected(self):
        response = self.post_order(
            self.payload([{"dish_id": self.latte.id, "quantity": 1}], delivery_type="teleport")
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("delivery_type", response.data)


class OrderDomainRulesTests(OrderApiTestCase):
    """Наличие блюда и количество проверяет сервер, а не клиент."""

    def test_unavailable_dish_is_rejected_by_server(self):
        response = self.post_order(self.payload([{"dish_id": self.sold_out.id, "quantity": 1}]))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("items", response.data)
        self.assertIn("Тирамису", str(response.data["items"]))
        self.assertFalse(Order.objects.exists())

    def test_client_flag_is_available_does_not_bypass_check(self):
        """Клиент не может «подтвердить» наличие блюда, прислав свой флаг."""
        response = self.post_order(
            self.payload(
                [
                    {
                        "dish_id": self.sold_out.id,
                        "quantity": 1,
                        "is_available": True,
                    }
                ]
            )
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(Order.objects.exists())

    def test_unknown_dish_is_rejected(self):
        response = self.post_order(self.payload([{"dish_id": 999999, "quantity": 1}]))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("items", response.data)

    def test_single_item_quantity_above_limit_is_rejected(self):
        response = self.post_order(self.payload([{"dish_id": self.latte.id, "quantity": 51}]))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("items", response.data)
        self.assertFalse(Order.objects.exists())

    def test_merged_quantity_above_limit_is_rejected(self):
        """Дубли одного блюда складываются до проверки лимита (30 + 30 = 60 > 50)."""
        response = self.post_order(
            self.payload(
                [
                    {"dish_id": self.latte.id, "quantity": 30},
                    {"dish_id": self.latte.id, "quantity": 30},
                ]
            )
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("items", response.data)
        self.assertFalse(Order.objects.exists())

    def test_duplicate_dishes_are_merged_into_single_position(self):
        response = self.post_order(
            self.payload(
                [
                    {"dish_id": self.latte.id, "quantity": 1},
                    {"dish_id": self.latte.id, "quantity": 2},
                ]
            )
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(len(response.data["items"]), 1)
        self.assertEqual(response.data["items"][0]["quantity"], 3)
        self.assertEqual(response.data["total_price"], "840.00")
        self.assertEqual(OrderItem.objects.count(), 1)

    def test_zero_quantity_is_rejected(self):
        response = self.post_order(self.payload([{"dish_id": self.latte.id, "quantity": 0}]))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_quantity_boundary_of_50_is_accepted(self):
        response = self.post_order(self.payload([{"dish_id": self.latte.id, "quantity": 50}]))

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["total_price"], "14000.00")


class OrderCancellationTests(OrderApiTestCase):
    def test_owner_can_cancel_new_order(self):
        created = self.post_order(self.payload([{"dish_id": self.latte.id, "quantity": 1}]))

        response = self.client.post(
            f"/api/orders/{created.data['id']}/cancel/", {}, format="json", **bearer(self.user)
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["status"], "cancelled")
        self.assertFalse(response.data["can_cancel"])

    def test_cannot_cancel_order_that_is_already_accepted(self):
        order = Order.objects.create(
            user=self.user,
            status=Order.Status.ACCEPTED,
            phone="+79990001122",
            delivery_type=Order.DeliveryType.PICKUP,
            total_price=Decimal("0"),
        )

        response = self.client.post(
            f"/api/orders/{order.id}/cancel/", {}, format="json", **bearer(self.user)
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.ACCEPTED)

    def test_cancel_missing_order_returns_404(self):
        response = self.client.post(
            "/api/orders/999999/cancel/", {}, format="json", **bearer(self.user)
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
