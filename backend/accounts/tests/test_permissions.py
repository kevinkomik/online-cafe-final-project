"""Тесты прав доступа: 401 для анонима, 403 для клиента на админских адресах."""

from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

from testutils.factories import (
    bearer,
    make_admin,
    make_category,
    make_dish,
    make_order,
    make_user,
)

# Адреса, требующие входа в систему.
PROTECTED_GET_URLS = [
    "/api/auth/me/",
    "/api/orders/",
    "/api/orders/my/",
]

# Адреса админского API: только role='admin'.
ADMIN_URLS = [
    "/api/admin/categories/",
    "/api/admin/dishes/",
    "/api/admin/orders/",
    "/api/admin/reviews/",
    "/api/admin/stats/",
]


class AnonymousAccessTests(APITestCase):
    def test_anonymous_gets_401_on_protected_endpoints(self):
        for url in PROTECTED_GET_URLS:
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(
                    response.status_code,
                    status.HTTP_401_UNAUTHORIZED,
                    f"{url} должен требовать вход, получено {response.status_code}",
                )

    def test_anonymous_cannot_create_order(self):
        response = self.client.post(
            "/api/orders/",
            {
                "delivery_type": "pickup",
                "phone": "+79990001122",
                "items": [{"dish_id": 1, "quantity": 1}],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_anonymous_cannot_post_review(self):
        response = self.client.post(
            "/api/reviews/",
            {"order_id": 1, "dish_id": 1, "rating": 5, "text": "Вкусно"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_public_endpoints_stay_open_for_anonymous(self):
        """Меню и отзывы о блюде — публичные, их ломать нельзя."""
        category = make_category(name="Публичная")
        dish = make_dish(category=category, name="Публичное блюдо")

        for url in [
            "/api/categories/",
            "/api/dishes/",
            f"/api/dishes/{dish.id}/",
            f"/api/dishes/{dish.id}/reviews/",
        ]:
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)


class AdminOnlyAccessTests(APITestCase):
    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru")

    def test_client_gets_403_on_admin_endpoints(self):
        for url in ADMIN_URLS:
            with self.subTest(url=url):
                response = self.client.get(url, **bearer(self.user))
                self.assertEqual(
                    response.status_code,
                    status.HTTP_403_FORBIDDEN,
                    f"{url} должен быть закрыт для клиента, получено {response.status_code}",
                )

    def test_anonymous_gets_401_on_admin_endpoints(self):
        for url in ADMIN_URLS:
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_admin_passes_admin_endpoints(self):
        for url in ADMIN_URLS:
            with self.subTest(url=url):
                response = self.client.get(url, **bearer(self.admin))
                self.assertEqual(
                    response.status_code,
                    status.HTTP_200_OK,
                    f"{url} должен быть доступен админу, получено "
                    f"{response.status_code}: {response.data}",
                )

    def test_client_cannot_write_to_admin_endpoints(self):
        """Не только чтение: запись в админское API тоже закрыта."""
        category = make_category(name="Существующая")

        response = self.client.post(
            "/api/admin/categories/",
            {"name": "Новая"},
            format="json",
            **bearer(self.user),
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        response = self.client.post(
            "/api/admin/dishes/",
            {"name": "Хакнутое блюдо", "price": "1.00", "category": category.id},
            format="json",
            **bearer(self.user),
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_role_admin_without_superuser_passes(self):
        """Роль admin в модели достаточно — is_superuser не обязателен."""
        admin = make_admin(email="plain-admin@test.ru", is_staff=False, is_superuser=False)

        self.assertEqual(admin.role, get_user_model().Role.ADMIN)
        response = self.client.get("/api/admin/stats/", **bearer(admin))
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)


class OrderOwnershipAccessTests(APITestCase):
    """Владение объектом: чужой заказ недоступен клиенту, но виден админу."""

    def setUp(self):
        self.owner = make_user(email="owner@test.ru")
        self.other = make_user(email="other@test.ru")
        self.admin = make_admin(email="admin@test.ru")
        category = make_category(name="Кофе")
        dish = make_dish(category=category, name="Латте")
        self.order = make_order(user=self.owner, items=[(dish, 1)])

    def test_owner_can_read_own_order(self):
        response = self.client.get(f"/api/orders/{self.order.id}/", **bearer(self.owner))

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)

    def test_other_client_cannot_read_someone_else_order(self):
        response = self.client.get(f"/api/orders/{self.order.id}/", **bearer(self.other))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_can_read_any_order(self):
        response = self.client.get(f"/api/orders/{self.order.id}/", **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)

    def test_order_list_shows_only_own_orders(self):
        other_order = make_order(user=self.other)

        response = self.client.get("/api/orders/", **bearer(self.owner))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = [row["id"] for row in response.data]
        self.assertIn(self.order.id, ids)
        self.assertNotIn(other_order.id, ids)

    def test_other_client_cannot_cancel_someone_else_order(self):
        response = self.client.post(
            f"/api/orders/{self.order.id}/cancel/", {}, format="json", **bearer(self.other)
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, "new")

    def test_admin_can_cancel_any_order(self):
        response = self.client.post(
            f"/api/orders/{self.order.id}/cancel/", {}, format="json", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, "cancelled")
