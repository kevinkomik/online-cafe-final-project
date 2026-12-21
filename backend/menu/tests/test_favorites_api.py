"""Тесты избранного (М3).

Проверяем и «счастливый путь», и главное ограничение модуля: чужое избранное
недоступно на уровне объекта, а не «спрятано» в интерфейсе.
"""

from django.db import IntegrityError, transaction
from rest_framework import status
from rest_framework.test import APITestCase

from menu.models import Favorite
from testutils.factories import bearer, make_category, make_dish, make_user

FAVORITES_URL = "/api/favorites/"


def favorite_url(dish_id: int) -> str:
    return f"/api/favorites/{dish_id}/"


class FavoritesApiTestCase(APITestCase):
    """Общая подготовка: два покупателя и два блюда."""

    def setUp(self):
        self.user = make_user(email="fan@test.ru", full_name="Иван Петров")
        self.other = make_user(email="other@test.ru", full_name="Пётр Сидоров")
        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")
        self.espresso = make_dish(category=self.category, name="Эспрессо", price="190.00")

    def add(self, dish, user=None):
        return self.client.post(
            FAVORITES_URL, {"dish": dish.id}, format="json", **bearer(user or self.user)
        )

    def remove(self, dish, user=None):
        return self.client.delete(favorite_url(dish.id), **bearer(user or self.user))

    def list_favorites(self, user=None):
        return self.client.get(FAVORITES_URL, **bearer(user or self.user))


class FavoriteCreateTests(FavoritesApiTestCase):
    def test_add_creates_record_and_returns_dish(self):
        response = self.add(self.latte)

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["id"], self.latte.id)
        self.assertEqual(response.data["name"], "Латте")
        self.assertTrue(Favorite.objects.filter(user=self.user, dish=self.latte).exists())

    def test_repeat_add_does_not_duplicate(self):
        """Повторное нажатие «В избранное» не создаёт вторую запись."""
        first = self.add(self.latte)
        second = self.add(self.latte)

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        # 200, а не 201: новой записи не появилось, и клиент это видит.
        self.assertEqual(second.status_code, status.HTTP_200_OK, second.data)
        self.assertEqual(Favorite.objects.filter(user=self.user, dish=self.latte).count(), 1)

    def test_add_requires_existing_dish(self):
        response = self.client.post(
            FAVORITES_URL, {"dish": 999999}, format="json", **bearer(self.user)
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("dish", response.data)
        self.assertFalse(Favorite.objects.exists())

    def test_add_requires_dish_field(self):
        response = self.client.post(FAVORITES_URL, {}, format="json", **bearer(self.user))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("dish", response.data)

    def test_add_requires_authentication(self):
        response = self.client.post(FAVORITES_URL, {"dish": self.latte.id}, format="json")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(Favorite.objects.exists())

    def test_user_cannot_add_favorite_for_someone_else(self):
        """Пользователь берётся из токена: подставить чужой идентификатор нельзя."""
        response = self.client.post(
            FAVORITES_URL,
            {"dish": self.latte.id, "user": self.other.id},
            format="json",
            **bearer(self.user),
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertTrue(Favorite.objects.filter(user=self.user, dish=self.latte).exists())
        self.assertFalse(Favorite.objects.filter(user=self.other).exists())


class FavoriteListTests(FavoritesApiTestCase):
    def test_list_shows_only_own_favorites(self):
        self.add(self.latte, user=self.user)
        self.add(self.espresso, user=self.other)

        response = self.list_favorites(user=self.user)

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual([dish["id"] for dish in response.data], [self.latte.id])

    def test_list_is_empty_for_new_user(self):
        response = self.list_favorites()

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_list_returns_newest_first(self):
        self.add(self.latte)
        self.add(self.espresso)

        response = self.list_favorites()

        self.assertEqual([dish["id"] for dish in response.data], [self.espresso.id, self.latte.id])

    def test_list_has_catalog_fields(self):
        """Ответ совпадает по форме с каталогом: карточке нужны цена и наличие."""
        self.add(self.latte)

        dish = self.list_favorites().data[0]

        for field in ("id", "name", "description", "price", "image", "is_available", "rating"):
            self.assertIn(field, dish)

    def test_list_requires_authentication(self):
        response = self.client.get(FAVORITES_URL)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class FavoriteDeleteTests(FavoritesApiTestCase):
    def test_remove_deletes_record(self):
        self.add(self.latte)

        response = self.remove(self.latte)

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Favorite.objects.filter(user=self.user, dish=self.latte).exists())

    def test_remove_foreign_favorite_returns_404(self):
        """Чужое избранное недоступно: удалить его нельзя и узнать о нём тоже."""
        self.add(self.latte, user=self.other)

        response = self.remove(self.latte, user=self.user)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Favorite.objects.filter(user=self.other, dish=self.latte).exists())

    def test_remove_missing_favorite_returns_404(self):
        response = self.remove(self.latte)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_remove_missing_dish_returns_404(self):
        response = self.client.delete(favorite_url(999999), **bearer(self.user))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_remove_requires_authentication(self):
        self.add(self.latte)

        response = self.client.delete(favorite_url(self.latte.id))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(Favorite.objects.filter(user=self.user, dish=self.latte).exists())


class FavoriteDatabaseConstraintTests(FavoritesApiTestCase):
    def test_unique_constraint_holds_on_direct_insert(self):
        """Уникальность пары обеспечивает база, а не только проверка во вьюхе."""

        Favorite.objects.create(user=self.user, dish=self.latte)

        with self.assertRaises(IntegrityError), transaction.atomic():
            Favorite.objects.create(user=self.user, dish=self.latte)
