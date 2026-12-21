"""Тесты отзывов: правила создания и влияние на рейтинг блюда."""

from rest_framework import status
from rest_framework.test import APITestCase

from orders.models import Order
from reviews.models import Review
from testutils.factories import (
    bearer,
    make_admin,
    make_category,
    make_dish,
    make_order,
    make_review,
    make_user,
)

REVIEWS_URL = "/api/reviews/"


class ReviewApiTestCase(APITestCase):
    def setUp(self):
        self.user = make_user(email="reviewer@test.ru", full_name="Иван Петров")
        self.other = make_user(email="other@test.ru", full_name="Пётр Сидоров")
        self.admin = make_admin(email="admin@test.ru")

        self.category = make_category(name="Кофе")
        self.latte = make_dish(category=self.category, name="Латте", price="280.00")
        self.espresso = make_dish(category=self.category, name="Эспрессо", price="190.00")

        self.order = make_order(
            user=self.user, items=[(self.latte, 1)], status=Order.Status.COMPLETED
        )

    def post_review(self, **overrides):
        payload = {
            "order_id": self.order.id,
            "dish_id": self.latte.id,
            "rating": 5,
            "text": "Очень вкусно, вернусь ещё!",
        }
        payload.update(overrides)
        return self.client.post(REVIEWS_URL, payload, format="json", **bearer(self.user))

    def dish_rating(self, dish):
        response = self.client.get(f"/api/dishes/{dish.id}/")
        return response.data["rating"], response.data["reviews_count"]


class ReviewCreationTests(ReviewApiTestCase):
    def test_review_is_created_unapproved(self):
        """Модерация включена: новый отзыв не попадает в публичную выдачу сразу."""
        response = self.post_review()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertFalse(response.data["is_approved"])
        self.assertEqual(response.data["rating"], 5)
        self.assertEqual(response.data["dish"], self.latte.id)
        self.assertEqual(response.data["order_id"], self.order.id)

        review = Review.objects.get()
        self.assertEqual(review.user, self.user)
        self.assertFalse(review.is_approved)

    def test_user_name_is_shortened_in_payload(self):
        """Персональные данные не раскрываются полностью: «Иван П.»."""
        response = self.post_review()

        self.assertEqual(response.data["user_name"], "Иван П.")

    def test_review_requires_completed_order(self):
        pending = make_order(user=self.user, items=[(self.latte, 1)], status=Order.Status.NEW)

        response = self.post_review(order_id=pending.id)

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("order_id", response.data)
        self.assertFalse(Review.objects.exists())

    def test_review_requires_dish_from_the_order(self):
        response = self.post_review(dish_id=self.espresso.id)

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("dish_id", response.data)
        self.assertFalse(Review.objects.exists())

    def test_review_requires_own_order(self):
        foreign = make_order(
            user=self.other, items=[(self.latte, 1)], status=Order.Status.COMPLETED
        )

        response = self.post_review(order_id=foreign.id)

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("order_id", response.data)

    def test_duplicate_review_is_rejected(self):
        self.post_review()

        response = self.post_review(text="И ещё раз вкусно")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Review.objects.count(), 1)

    def test_same_dish_from_another_order_is_allowed(self):
        """Уникальность — по тройке (пользователь, блюдо, заказ)."""
        self.post_review()
        second = make_order(user=self.user, items=[(self.latte, 2)], status=Order.Status.COMPLETED)

        response = self.post_review(order_id=second.id)

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(Review.objects.count(), 2)

    def test_rating_out_of_range_is_rejected(self):
        for rating in (0, 6):
            with self.subTest(rating=rating):
                response = self.post_review(rating=rating)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("rating", response.data)

    def test_empty_text_is_rejected(self):
        response = self.post_review(text="")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("text", response.data)


class ReviewRatingTests(ReviewApiTestCase):
    """Рейтинг блюда считают только одобренные отзывы."""

    def test_unapproved_review_does_not_affect_rating(self):
        self.post_review(rating=1)

        rating, count = self.dish_rating(self.latte)

        self.assertIsNone(rating, "Рейтинг должен остаться пустым: отзыв на модерации")
        self.assertEqual(count, 0)

    def test_rating_appears_after_moderation(self):
        created = self.post_review(rating=4)
        review_id = created.data["id"]

        # до одобрения — пусто
        self.assertEqual(self.dish_rating(self.latte), (None, 0))

        approve = self.client.patch(
            f"/api/admin/reviews/{review_id}/approve/",
            {"is_approved": True},
            format="json",
            **bearer(self.admin),
        )
        self.assertEqual(approve.status_code, status.HTTP_200_OK, approve.data)

        rating, count = self.dish_rating(self.latte)
        self.assertEqual(rating, 4.0)
        self.assertEqual(count, 1)

    def test_rating_averages_only_approved_reviews(self):
        order2 = make_order(user=self.other, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        make_review(self.user, self.latte, self.order, rating=5, is_approved=True)
        make_review(self.other, self.latte, order2, rating=1, is_approved=False)

        rating, count = self.dish_rating(self.latte)

        self.assertEqual(rating, 5.0, "Неодобренная оценка 1 не должна усредняться")
        self.assertEqual(count, 1)

    def test_rating_recalculated_when_review_is_unapproved_again(self):
        order2 = make_order(user=self.other, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        first = make_review(self.user, self.latte, self.order, rating=5, is_approved=True)
        make_review(self.other, self.latte, order2, rating=1, is_approved=True)

        self.assertEqual(self.dish_rating(self.latte), (3.0, 2))

        self.client.patch(
            f"/api/admin/reviews/{first.id}/approve/",
            {"is_approved": False},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(self.dish_rating(self.latte), (1.0, 1))

    def test_reviews_of_other_dishes_do_not_leak_into_rating(self):
        make_review(self.user, self.espresso, self.order, rating=5, is_approved=True)

        self.assertEqual(self.dish_rating(self.latte), (None, 0))
        self.assertEqual(self.dish_rating(self.espresso), (5.0, 1))


def reviews_of(response):
    """Список отзывов из ответа.

    Понимает обе формы: постраничную {count, results, next, previous} —
    она теперь основная, потому что на странице блюда есть «Показать ещё», —
    и плоский список, который остался у адресов без пагинации.
    """
    data = response.data
    if isinstance(data, dict) and "results" in data:
        return data["results"]
    return data


class DishReviewListTests(ReviewApiTestCase):
    def test_list_is_public_and_shows_only_approved(self):
        order2 = make_order(user=self.other, items=[(self.latte, 1)], status=Order.Status.COMPLETED)
        approved = make_review(
            self.user,
            self.latte,
            self.order,
            rating=5,
            text="Отличный кофе",
            is_approved=True,
        )
        make_review(
            self.other,
            self.latte,
            order2,
            rating=1,
            text="На модерации",
            is_approved=False,
        )

        response = self.client.get(f"/api/dishes/{self.latte.id}/reviews/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        rows = reviews_of(response)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["id"], approved.id)
        self.assertEqual(rows[0]["text"], "Отличный кофе")
        self.assertTrue(rows[0]["is_approved"])

    def test_list_is_empty_when_all_reviews_are_pending(self):
        self.post_review()

        response = self.client.get(f"/api/dishes/{self.latte.id}/reviews/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(reviews_of(response), [])

    def test_reviews_are_scoped_to_the_dish(self):
        order2 = make_order(
            user=self.other, items=[(self.espresso, 1)], status=Order.Status.COMPLETED
        )
        make_review(self.user, self.latte, self.order, is_approved=True)
        make_review(self.other, self.espresso, order2, is_approved=True)

        latte_reviews = self.client.get(f"/api/dishes/{self.latte.id}/reviews/")
        espresso_reviews = self.client.get(f"/api/dishes/{self.espresso.id}/reviews/")

        latte_rows = reviews_of(latte_reviews)
        espresso_rows = reviews_of(espresso_reviews)
        self.assertEqual(len(latte_rows), 1)
        self.assertEqual(len(espresso_rows), 1)
        self.assertEqual(latte_rows[0]["dish_name"], "Латте")
        self.assertEqual(espresso_rows[0]["dish_name"], "Эспрессо")

    def test_reviews_of_missing_dish_return_empty_list(self):
        response = self.client.get("/api/dishes/999999/reviews/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(reviews_of(response), [])
