"""Тесты публичной проверки промокода `POST /api/promo/check/` (М2).

Ключевое свойство: на «нельзя применить» эндпоинт отвечает кодом 200 и
понятной причиной по-русски — для покупателя это не ошибка запроса, а обычный
ответ. Код 400 остаётся только для действительно некорректного запроса.
"""

from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from orders.tests.helpers import make_promo

PROMO_URL = "/api/promo/check/"


class PromoCheckApiTests(APITestCase):
    def post_check(self, payload):
        return self.client.post(PROMO_URL, payload, format="json")

    def test_valid_code_returns_discount_and_total(self):
        make_promo(code="SALE10", discount_percent=10)

        response = self.post_check({"code": "SALE10", "amount": "1234.00"})

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(
            response.data,
            {
                "valid": True,
                "code": "SALE10",
                "discount_percent": 10,
                "discount": "123.40",
                "total_after": "1110.60",
            },
        )

    def test_discount_is_rounded_to_kopecks(self):
        make_promo(code="ROUND", discount_percent=15)

        response = self.post_check({"code": "ROUND", "amount": "999.99"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # 999.99 * 15 % = 149.9985 -> 150.00, иначе в чеке появились бы доли копейки
        self.assertEqual(response.data["discount"], "150.00")
        self.assertEqual(response.data["total_after"], "849.99")

    def test_code_is_case_insensitive_and_trims_spaces(self):
        make_promo(code="SALE10")

        response = self.post_check({"code": "  sale10 ", "amount": "1000.00"})

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertTrue(response.data["valid"])
        self.assertEqual(response.data["code"], "SALE10")

    def test_zero_amount_is_valid_with_zero_discount(self):
        make_promo(code="SALE10")

        response = self.post_check({"code": "SALE10", "amount": "0.00"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["valid"])
        self.assertEqual(response.data["discount"], "0.00")
        self.assertEqual(response.data["total_after"], "0.00")

    def test_guest_can_check_promo(self):
        """Корзина доступна и без входа — проверка промокода тоже должна быть."""
        make_promo(code="SALE10")

        response = self.post_check({"code": "SALE10", "amount": "100.00"})

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertTrue(response.data["valid"])

    def test_unknown_code_returns_reason_not_error(self):
        response = self.post_check({"code": "NOPE", "amount": "100.00"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {"valid": False, "reason": "Промокод не найден"})

    def test_disabled_code_returns_reason(self):
        make_promo(code="OFF", is_active=False)

        response = self.post_check({"code": "OFF", "amount": "100.00"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["valid"])
        self.assertEqual(response.data["reason"], "Промокод отключён")

    def test_expired_code_returns_reason(self):
        now = timezone.now()
        make_promo(
            code="OLD",
            valid_from=now - timedelta(days=10),
            valid_until=now - timedelta(days=1),
        )

        response = self.post_check({"code": "OLD", "amount": "100.00"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["valid"])
        self.assertEqual(response.data["reason"], "Промокод просрочен")

    def test_not_started_code_returns_reason(self):
        now = timezone.now()
        make_promo(
            code="SOON", valid_from=now + timedelta(days=1), valid_until=now + timedelta(days=9)
        )

        response = self.post_check({"code": "SOON", "amount": "100.00"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["valid"])
        self.assertIn("начнёт действовать", response.data["reason"])

    def test_limit_reached_returns_reason(self):
        make_promo(code="LIMIT", max_uses=2, used_count=2)

        response = self.post_check({"code": "LIMIT", "amount": "100.00"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["valid"])
        self.assertEqual(response.data["reason"], "Лимит применений промокода исчерпан")

    def test_amount_below_minimum_returns_reason(self):
        make_promo(code="BIG", min_amount=Decimal("1000.00"))

        response = self.post_check({"code": "BIG", "amount": "999.99"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["valid"])
        self.assertIn("1000", response.data["reason"])

    def test_amount_equal_to_minimum_is_accepted(self):
        make_promo(code="BIG", min_amount=Decimal("1000.00"), discount_percent=10)

        response = self.post_check({"code": "BIG", "amount": "1000.00"})

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertTrue(response.data["valid"])
        self.assertEqual(response.data["discount"], "100.00")


class PromoCheckValidationTests(APITestCase):
    """Некорректный запрос — это 400; «нельзя применить» — это 200."""

    def post_check(self, payload):
        return self.client.post(PROMO_URL, payload, format="json")

    def test_blank_code_is_rejected_with_message(self):
        response = self.post_check({"code": "   ", "amount": "100.00"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("code", response.data)

    def test_missing_code_is_rejected(self):
        response = self.post_check({"amount": "100.00"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("code", response.data)

    def test_missing_amount_is_rejected(self):
        make_promo(code="SALE10")

        response = self.post_check({"code": "SALE10"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("amount", response.data)

    def test_negative_amount_is_rejected(self):
        make_promo(code="SALE10")

        response = self.post_check({"code": "SALE10", "amount": "-10.00"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("amount", response.data)

    def test_non_numeric_amount_is_rejected(self):
        make_promo(code="SALE10")

        response = self.post_check({"code": "SALE10", "amount": "много"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("amount", response.data)

    def test_too_long_code_is_rejected(self):
        response = self.post_check({"code": "X" * 33, "amount": "100.00"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("code", response.data)
