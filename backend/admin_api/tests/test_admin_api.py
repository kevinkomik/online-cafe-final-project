"""Тесты админского API: CRUD меню, статусы заказов, модерация отзывов."""

from decimal import Decimal

from rest_framework import status
from rest_framework.test import APITestCase

from menu.models import Category, Dish
from orders.models import Order
from testutils.factories import (
    bearer,
    make_admin,
    make_category,
    make_dish,
    make_order,
    make_review,
    make_user,
)


class AdminApiTestCase(APITestCase):
    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru")

        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")
        self.espresso = make_dish(category=self.category, name="Эспрессо", price="190.00")


class AdminCategoryTests(AdminApiTestCase):
    def test_admin_sees_all_categories_including_inactive(self):
        make_category(name="Архив", is_active=False)

        response = self.client.get("/api/admin/categories/", **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        names = [row["name"] for row in response.data]
        self.assertIn("Архив", names, "Админ должен видеть и выключенные категории")

    def test_admin_can_create_category(self):
        response = self.client.post(
            "/api/admin/categories/",
            {"name": "Десерты"},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["name"], "Десерты")
        self.assertTrue(Category.objects.filter(name="Десерты").exists())

    def test_category_name_must_be_unique(self):
        response = self.client.post(
            "/api/admin/categories/",
            {"name": "кофе"},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("name", response.data)
        self.assertEqual(Category.objects.filter(name__iexact="кофе").count(), 1)

    def test_blank_category_name_is_rejected(self):
        response = self.client.post(
            "/api/admin/categories/",
            {"name": "   "},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("name", response.data)

    def test_cannot_delete_category_containing_dishes(self):
        response = self.client.delete(
            f"/api/admin/categories/{self.category.id}/", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("detail", response.data)
        self.assertTrue(Category.objects.filter(pk=self.category.id).exists())

    def test_empty_category_can_be_deleted(self):
        empty = make_category(name="Пустая")

        response = self.client.delete(f"/api/admin/categories/{empty.id}/", **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Category.objects.filter(pk=empty.id).exists())


class AdminDishTests(AdminApiTestCase):
    def test_admin_can_create_dish(self):
        response = self.client.post(
            "/api/admin/dishes/",
            {
                "name": "Флэт уайт",
                "description": "Покрепче",
                "price": "320.00",
                "category": self.category.id,
                "is_available": True,
            },
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["name"], "Флэт уайт")
        self.assertEqual(response.data["price"], "320.00")
        self.assertIn("rating", response.data)

        dish = Dish.objects.get(name="Флэт уайт")
        self.assertEqual(dish.category, self.category)

    def test_admin_can_toggle_availability(self):
        response = self.client.patch(
            f"/api/admin/dishes/{self.espresso.id}/",
            {"is_available": False},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertFalse(response.data["is_available"])

        self.espresso.refresh_from_db()
        self.assertFalse(self.espresso.is_available)

    def test_admin_can_change_price(self):
        response = self.client.patch(
            f"/api/admin/dishes/{self.espresso.id}/",
            {"price": "210.00"},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.espresso.refresh_from_db()
        self.assertEqual(self.espresso.price, Decimal("210.00"))

    def test_cannot_delete_dish_that_is_in_order_history(self):
        make_order(user=self.user, items=[(self.latte, 1)])

        response = self.client.delete(f"/api/admin/dishes/{self.latte.id}/", **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("detail", response.data)
        self.assertTrue(Dish.objects.filter(pk=self.latte.id).exists())

    def test_dish_without_orders_can_be_deleted(self):
        response = self.client.delete(
            f"/api/admin/dishes/{self.espresso.id}/", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Dish.objects.filter(pk=self.espresso.id).exists())

    def test_admin_dish_list_supports_search(self):
        response = self.client.get("/api/admin/dishes/", {"search": "латт"}, **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([row["name"] for row in response.data], ["Латте"])

    def test_admin_dish_list_supports_category_filter(self):
        other = make_category(name="Напитки")
        make_dish(category=other, name="Чай", price="100.00")

        response = self.client.get(
            "/api/admin/dishes/", {"category": other.id}, **bearer(self.admin)
        )

        self.assertEqual([row["name"] for row in response.data], ["Чай"])


class AdminOrderTests(AdminApiTestCase):
    def setUp(self):
        super().setUp()
        self.order = make_order(user=self.user, items=[(self.latte, 1)])

    def test_admin_order_list_includes_client_contacts(self):
        response = self.client.get("/api/admin/orders/", **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        row = next(r for r in response.data if r["id"] == self.order.id)
        self.assertEqual(row["user_email"], "client@test.ru")
        self.assertIn("user_name", row)

    def test_admin_order_list_filters_by_status(self):
        accepted = make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.ACCEPTED)

        response = self.client.get(
            "/api/admin/orders/", {"status": "accepted"}, **bearer(self.admin)
        )

        ids = [row["id"] for row in response.data]
        self.assertIn(accepted.id, ids)
        self.assertNotIn(self.order.id, ids)

    def test_admin_order_list_filters_by_delivery_type(self):
        delivery = make_order(
            user=self.user,
            items=[(self.latte, 1)],
            delivery_type=Order.DeliveryType.DELIVERY,
            address="ул. Ленина, 5",
        )

        response = self.client.get(
            "/api/admin/orders/", {"delivery_type": "delivery"}, **bearer(self.admin)
        )

        ids = [row["id"] for row in response.data]
        self.assertEqual(ids, [delivery.id])

    def test_admin_order_search_by_phone(self):
        response = self.client.get(
            "/api/admin/orders/", {"search": "9990001122"}, **bearer(self.admin)
        )

        self.assertEqual([row["id"] for row in response.data], [self.order.id])

    def test_valid_status_transition_is_applied(self):
        response = self.client.patch(
            f"/api/admin/orders/{self.order.id}/status/",
            {"status": "accepted"},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["status"], "accepted")
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.ACCEPTED)

    def test_full_happy_path_transitions(self):
        for new_status in ("accepted", "cooking", "ready", "completed"):
            with self.subTest(status=new_status):
                response = self.client.patch(
                    f"/api/admin/orders/{self.order.id}/status/",
                    {"status": new_status},
                    format="json",
                    **bearer(self.admin),
                )
                self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)

        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.COMPLETED)

    def test_skipping_status_is_rejected(self):
        response = self.client.patch(
            f"/api/admin/orders/{self.order.id}/status/",
            {"status": "completed"},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("status", response.data)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.NEW)

    def test_terminal_status_cannot_be_changed(self):
        self.order.status = Order.Status.COMPLETED
        self.order.save(update_fields=["status"])

        response = self.client.patch(
            f"/api/admin/orders/{self.order.id}/status/",
            {"status": "cancelled"},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_repeating_current_status_is_idempotent(self):
        response = self.client.patch(
            f"/api/admin/orders/{self.order.id}/status/",
            {"status": "new"},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)

    def test_unknown_status_is_rejected(self):
        response = self.client.patch(
            f"/api/admin/orders/{self.order.id}/status/",
            {"status": "потерян"},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_status_change_on_missing_order_returns_404(self):
        response = self.client.patch(
            "/api/admin/orders/999999/status/",
            {"status": "accepted"},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class AdminReviewModerationTests(AdminApiTestCase):
    def setUp(self):
        super().setUp()
        self.order = make_order(
            user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED
        )
        self.review = make_review(
            self.user, self.latte, self.order, rating=4, text="Неплохо", is_approved=False
        )

    def test_admin_sees_pending_reviews(self):
        response = self.client.get(
            "/api/admin/reviews/", {"approved": "false"}, **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([row["id"] for row in response.data], [self.review.id])

    def test_admin_can_approve_review(self):
        response = self.client.patch(
            f"/api/admin/reviews/{self.review.id}/approve/",
            {"is_approved": True},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertTrue(response.data["is_approved"])

        self.review.refresh_from_db()
        self.assertTrue(self.review.is_approved)

    def test_approve_requires_boolean(self):
        response = self.client.patch(
            f"/api/admin/reviews/{self.review.id}/approve/",
            {"is_approved": "yes"},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("is_approved", response.data)

        self.review.refresh_from_db()
        self.assertFalse(self.review.is_approved)

    def test_admin_review_list_supports_search(self):
        response = self.client.get(
            "/api/admin/reviews/", {"search": "неплохо"}, **bearer(self.admin)
        )

        self.assertEqual([row["id"] for row in response.data], [self.review.id])

    def test_approved_review_disappears_from_pending_filter(self):
        self.review.is_approved = True
        self.review.save(update_fields=["is_approved"])

        response = self.client.get(
            "/api/admin/reviews/", {"approved": "false"}, **bearer(self.admin)
        )

        self.assertEqual(response.data, [])
