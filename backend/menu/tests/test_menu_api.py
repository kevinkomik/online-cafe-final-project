"""Тесты публичного API меню: категории, фильтры, поиск, сортировка."""

from rest_framework import status
from rest_framework.test import APITestCase

from menu.models import Dish
from testutils.factories import (
    make_category,
    make_dish,
    make_order,
    make_review,
    make_user,
)

DISHES_URL = "/api/dishes/"
CATEGORIES_URL = "/api/categories/"


class MenuApiTestCase(APITestCase):
    """Общий набор данных: две активные категории, одна скрытая."""

    @classmethod
    def setUpTestData(cls):
        cls.coffee = make_category(name="Кофе", is_active=True)
        cls.drinks = make_category(name="Напитки", is_active=True)
        cls.hidden = make_category(name="Архив", is_active=False)

        cls.latte = make_dish(
            category=cls.coffee,
            name="Латте",
            price="280.00",
            description="Мягкий кофе с молоком",
        )
        cls.espresso = make_dish(
            category=cls.coffee,
            name="Эспрессо",
            price="190.00",
            description="Классический двойной эспрессо",
        )
        cls.cappuccino = make_dish(
            category=cls.coffee,
            name="Капучино",
            price="320.00",
            description="Бархатная молочная пенка",
            is_available=False,
        )
        cls.sea_buckthorn = make_dish(
            category=cls.drinks,
            name="Облепиховый чай",
            price="260.00",
            description="Согревающий чай с облепихой",
        )
        cls.archived_dish = make_dish(category=cls.hidden, name="Старое блюдо", price="100.00")

    def dishes(self, response):
        """Список блюд из ответа. Понимает и пагинацию {count, results}, и плоский список."""
        data = response.data
        if isinstance(data, dict) and "results" in data:
            return data["results"]
        return data

    def names(self, response):
        return [dish["name"] for dish in self.dishes(response)]

    def prices(self, response):
        return [float(dish["price"]) for dish in self.dishes(response)]


class CategoryListTests(MenuApiTestCase):
    def test_categories_are_public_and_hide_inactive(self):
        response = self.client.get(CATEGORIES_URL)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        names = [category["name"] for category in response.data]
        self.assertIn("Кофе", names)
        self.assertIn("Напитки", names)
        self.assertNotIn("Архив", names, "Неактивная категория не должна отдаваться наружу")

    def test_category_dishes_count_counts_only_available_dishes(self):
        response = self.client.get(CATEGORIES_URL)

        counts = {row["name"]: row["dishes_count"] for row in response.data}
        # В «Кофе» три блюда, но «Капучино» снято с продажи
        self.assertEqual(counts["Кофе"], 2)
        self.assertEqual(counts["Напитки"], 1)


class DishFilterTests(MenuApiTestCase):
    def test_dishes_list_is_public(self):
        response = self.client.get(DISHES_URL)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(self.dishes(response)), 5)
        self.assertEqual(
            response.data["count"], 5, "все блюда каталога помещаются на одну страницу"
        )

    def test_filter_by_category(self):
        response = self.client.get(DISHES_URL, {"category": self.coffee.id})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(sorted(self.names(response)), sorted(["Латте", "Эспрессо", "Капучино"]))
        for dish in self.dishes(response):
            self.assertEqual(dish["category"], self.coffee.id)

    def test_filter_by_unknown_category_returns_empty_list(self):
        response = self.client.get(DISHES_URL, {"category": 999999})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self.dishes(response), [])

    def test_search_matches_name(self):
        response = self.client.get(DISHES_URL, {"search": "латт"})

        self.assertEqual(self.names(response), ["Латте"])

    def test_search_matches_description(self):
        """Поиск идёт и по описанию, а не только по названию."""
        response = self.client.get(DISHES_URL, {"search": "облепихой"})

        self.assertEqual(self.names(response), ["Облепиховый чай"])

    def test_search_is_case_insensitive(self):
        response = self.client.get(DISHES_URL, {"search": "КАПУЧИНО"})

        self.assertEqual(self.names(response), ["Капучино"])

    def test_search_without_matches_returns_empty_list(self):
        response = self.client.get(DISHES_URL, {"search": "пицца"})

        self.assertEqual(self.dishes(response), [])

    def test_filter_by_price_range(self):
        response = self.client.get(DISHES_URL, {"min_price": "200", "max_price": "300"})

        self.assertEqual(sorted(self.names(response)), sorted(["Латте", "Облепиховый чай"]))

    def test_filter_by_min_price_only(self):
        response = self.client.get(DISHES_URL, {"min_price": "300"})

        self.assertEqual(sorted(self.names(response)), sorted(["Капучино"]))

    def test_search_and_price_filter_are_combined(self):
        response = self.client.get(DISHES_URL, {"search": "кофе", "max_price": "200"})

        # «Мягкий кофе с молоком» — Латте, но его цена 280 > 200
        self.assertEqual(self.dishes(response), [])


class DishOrderingTests(MenuApiTestCase):
    def test_ordering_by_price_ascending(self):
        response = self.client.get(DISHES_URL, {"ordering": "price"})

        self.assertEqual(self.prices(response), sorted(self.prices(response)))

    def test_ordering_by_price_descending(self):
        response = self.client.get(DISHES_URL, {"ordering": "-price"})

        self.assertEqual(self.prices(response), sorted(self.prices(response), reverse=True))

    def test_ordering_by_name(self):
        response = self.client.get(DISHES_URL, {"ordering": "name"})

        self.assertEqual(self.names(response), sorted(self.names(response)))

    def test_unknown_ordering_falls_back_to_id(self):
        """Неизвестное поле сортировки не должно ломать запрос."""
        response = self.client.get(DISHES_URL, {"ordering": "price; DROP TABLE menu_dish"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = [dish["id"] for dish in self.dishes(response)]
        self.assertEqual(ids, sorted(ids))


class DishAvailabilityTests(MenuApiTestCase):
    def test_unavailable_dish_is_hidden_when_available_filter_is_set(self):
        response = self.client.get(DISHES_URL, {"available": "1"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertNotIn("Капучино", self.names(response))
        self.assertEqual(len(self.dishes(response)), 4)
        for dish in self.dishes(response):
            self.assertTrue(dish["is_available"])

    def test_available_filter_accepts_true_literal(self):
        response = self.client.get(DISHES_URL, {"available": "true"})

        self.assertNotIn("Капучино", self.names(response))

    def test_unavailable_dish_still_visible_in_full_catalogue(self):
        """Особенность контракта: без `available` блюдо «не в наличии» тоже отдаётся,
        фронтенд сам помечает его как недоступное (DishCard: is_available !== false).
        """
        response = self.client.get(DISHES_URL)

        self.assertIn("Капучино", self.names(response))

    def test_unavailable_dish_detail_is_still_readable(self):
        """Карточка блюда открывается, но помечена как недоступная — фронт покажет «Нет в наличии»."""
        response = self.client.get(f"/api/dishes/{self.cappuccino.id}/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_available"])


class DishRatingOrderingTests(MenuApiTestCase):
    """Сортировка «По рейтингу»: фронтенд шлёт `ordering=-rating`.

    Регрессия: в `menu.views` пара значений для `rating`/`-rating` была
    перепутана, поэтому «По рейтингу» отдавало худшие блюда первыми.
    """

    def setUp(self):
        rater_a = make_user(email="rater-a@test.ru")
        rater_b = make_user(email="rater-b@test.ru")
        # У «Эспрессо» рейтинг выше, чем у «Латте»; «Капучино» и «Облепиховый
        # чай» остаются вообще без одобренных отзывов (rating = NULL).
        make_review(rater_a, self.espresso, make_order(user=rater_a), rating=5, is_approved=True)
        make_review(rater_b, self.latte, make_order(user=rater_b), rating=2, is_approved=True)

    def test_best_rated_dish_comes_first(self):
        response = self.client.get(DISHES_URL, {"ordering": "-rating"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.names(response)[:2],
            ["Эспрессо", "Латте"],
            "«По рейтингу» должно начинаться с блюда 5.0, затем 2.0",
        )
        self.assertEqual(self.dishes(response)[0]["rating"], 5.0)
        self.assertEqual(self.dishes(response)[1]["rating"], 2.0)

    def test_rated_dishes_come_before_unrated_ones(self):
        """Блюда без одобренных отзывов (rating = NULL) уходят в конец выдачи."""
        response = self.client.get(DISHES_URL, {"ordering": "-rating"})

        tail = self.dishes(response)[2:]
        self.assertTrue(tail, "ожидались блюда без рейтинга")
        for dish in tail:
            self.assertIsNone(dish["rating"], f"{dish['name']} без отзыва должен быть в конце")

    def test_ascending_rating_puts_worst_rated_first(self):
        response = self.client.get(DISHES_URL, {"ordering": "rating"})

        self.assertEqual(
            self.names(response)[:2],
            ["Латте", "Эспрессо"],
            "сортировка по возрастанию рейтинга: 2.0 затем 5.0",
        )


class DishPaginationTests(MenuApiTestCase):
    """Постраничная выдача каталога (требование Б5).

    `DishListView` отдаёт блюда страницами по 12 блюд; параметр `page_size`
    поднимает размер страницы, но не выше 60. Раньше эндпоинт возвращал
    плоский список, поэтому здесь проверяется именно новый контракт.
    """

    PAGE_SIZE = 12
    EXTRA_DISHES = 20

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        # Пяти базовых блюд мало для нескольких страниц — добавляем ещё 20.
        cls.bulk = make_category(name="Пагинация", is_active=True)
        for number in range(1, cls.EXTRA_DISHES + 1):
            make_dish(
                category=cls.bulk,
                name=f"Блюдо {number:02d}",
                price="150.00",
                description="Блюдо для проверки постраничной выдачи",
            )

    def total_dishes(self):
        return Dish.objects.count()

    def test_response_contains_pagination_fields(self):
        response = self.client.get(DISHES_URL)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        for field in ("count", "results", "next", "previous"):
            self.assertIn(field, response.data, f"в постраничном ответе нет поля {field!r}")

    def test_count_is_total_and_page_holds_no_more_than_page_size(self):
        response = self.client.get(DISHES_URL)

        self.assertGreater(
            self.total_dishes(), self.PAGE_SIZE, "для нескольких страниц нужно больше блюд"
        )
        self.assertEqual(response.data["count"], self.total_dishes())
        self.assertLessEqual(len(self.dishes(response)), self.PAGE_SIZE)
        self.assertEqual(len(self.dishes(response)), self.PAGE_SIZE, "страница заполнена целиком")

    def test_second_page_gives_another_portion(self):
        """Вторая страница отдаёт другие блюда и не пересекается с первой."""
        first = self.client.get(DISHES_URL, {"page": 1})
        second = self.client.get(DISHES_URL, {"page": 2})

        self.assertEqual(second.status_code, status.HTTP_200_OK)
        first_ids = [dish["id"] for dish in self.dishes(first)]
        second_ids = [dish["id"] for dish in self.dishes(second)]
        self.assertEqual(len(second_ids), self.PAGE_SIZE)
        self.assertFalse(set(first_ids) & set(second_ids), "страницы не должны пересекаться")

    def test_neighbour_links_point_to_adjacent_pages(self):
        first = self.client.get(DISHES_URL, {"page": 1})
        second = self.client.get(DISHES_URL, {"page": 2})

        self.assertIsNone(first.data["previous"], "у первой страницы нет предыдущей")
        self.assertIn("page=2", first.data["next"])
        self.assertIn("page=3", second.data["next"])

        # Ссылка назад: DRF для перехода на первую страницу убирает параметр `page`,
        # поэтому адрес проверяем не строкой, а запросом по выданной ссылке.
        previous = self.client.get(second.data["previous"])
        self.assertEqual(
            [dish["id"] for dish in self.dishes(previous)],
            [dish["id"] for dish in self.dishes(first)],
            "ссылка `previous` должна отдавать первую страницу",
        )

    def test_last_page_returns_the_remainder(self):
        total = self.total_dishes()
        pages = (total + self.PAGE_SIZE - 1) // self.PAGE_SIZE
        response = self.client.get(DISHES_URL, {"page": pages})

        remainder = total - self.PAGE_SIZE * (pages - 1)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertGreater(remainder, 0, "последняя страница не должна быть пустой")
        self.assertLess(remainder, self.PAGE_SIZE)
        self.assertEqual(len(self.dishes(response)), remainder)
        self.assertIsNone(response.data["next"], "последняя страница — без ссылки вперёд")

    def test_page_out_of_range_returns_404(self):
        response = self.client.get(DISHES_URL, {"page": 999})

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_page_size_returns_the_whole_catalogue(self):
        """`?page_size=60` — этот режим фронтенд использует для блока «Блюдо дня»."""
        response = self.client.get(DISHES_URL, {"page_size": 60})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], self.total_dishes())
        self.assertEqual(len(self.dishes(response)), self.total_dishes())
        self.assertIsNone(response.data["next"], "вся выдача помещается на одну страницу")

    def test_category_filter_count_counts_matches_only(self):
        """`count` считает найденные блюда, а не весь каталог."""
        response = self.client.get(DISHES_URL, {"category": self.coffee.id})

        self.assertEqual(response.data["count"], 3)
        self.assertEqual(len(self.dishes(response)), 3)
        self.assertLess(response.data["count"], self.total_dishes())
        self.assertIsNone(response.data["next"])

    def test_search_filter_is_paginated_and_count_counts_matches_only(self):
        """Поиск работает вместе с пагинацией: найденных блюд больше одной страницы."""
        response = self.client.get(DISHES_URL, {"search": "постраничной"})

        self.assertEqual(response.data["count"], self.EXTRA_DISHES)
        self.assertLess(response.data["count"], self.total_dishes())
        self.assertEqual(len(self.dishes(response)), self.PAGE_SIZE)
        self.assertIsNotNone(response.data["next"])


class DishDetailTests(MenuApiTestCase):
    def test_dish_detail_matches_contract_fields(self):
        response = self.client.get(f"/api/dishes/{self.latte.id}/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Латте")
        self.assertEqual(response.data["price"], "280.00")
        self.assertEqual(response.data["category_name"], "Кофе")
        self.assertIn("rating", response.data)
        self.assertIn("reviews_count", response.data)
        self.assertEqual(response.data["reviews_count"], 0)

    def test_dish_detail_without_reviews_has_null_rating(self):
        response = self.client.get(f"/api/dishes/{self.latte.id}/")

        self.assertIsNone(response.data["rating"])

    def test_missing_dish_returns_404(self):
        response = self.client.get("/api/dishes/999999/")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
