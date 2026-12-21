"""Тесты промокодов: срок действия, лимит применений, расчёт скидки."""

from datetime import timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from orders.models import PromoCode


class PromoCodeTests(TestCase):
    def _promo(self, **kwargs):
        now = timezone.now()
        defaults = {
            "code": "SALE10",
            "discount_percent": 10,
            "valid_from": now - timedelta(days=1),
            "valid_until": now + timedelta(days=1),
        }
        defaults.update(kwargs)
        return PromoCode.objects.create(**defaults)

    def test_str_shows_code_and_percent(self):
        promo = self._promo()
        self.assertEqual(str(promo), "SALE10 — 10 %")

    def test_code_is_unique(self):
        self._promo()
        # atomic() обязателен: нарушение ограничения обрывает транзакцию,
        # и без блока следующий запрос в этом же тесте уже не выполнится
        with self.assertRaises(IntegrityError), transaction.atomic():
            self._promo(code="SALE10")

    def test_valid_now(self):
        self.assertTrue(self._promo().is_valid())

    def test_expired_is_invalid(self):
        now = timezone.now()
        promo = self._promo(
            valid_from=now - timedelta(days=10), valid_until=now - timedelta(days=1)
        )
        self.assertFalse(promo.is_valid())

    def test_not_started_yet_is_invalid(self):
        now = timezone.now()
        promo = self._promo(
            valid_from=now + timedelta(days=1), valid_until=now + timedelta(days=5)
        )
        self.assertFalse(promo.is_valid())

    def test_disabled_is_invalid(self):
        self.assertFalse(self._promo(is_active=False).is_valid())

    def test_limit_reached_is_invalid(self):
        promo = self._promo(max_uses=2, used_count=2)
        self.assertFalse(promo.is_valid())

    def test_without_limit_is_always_usable(self):
        promo = self._promo(max_uses=None, used_count=999)
        self.assertTrue(promo.is_valid())

    def test_uses_left(self):
        # у каждого промокода свой код: поле code уникально
        self.assertEqual(self._promo(code="A", max_uses=5, used_count=2).uses_left, 3)
        self.assertEqual(self._promo(code="B", max_uses=5, used_count=5).uses_left, 0)
        self.assertIsNone(self._promo(code="C", max_uses=None).uses_left)

    def test_uses_left_never_negative(self):
        self.assertEqual(self._promo(max_uses=1, used_count=10).uses_left, 0)

    def test_discount_is_rounded_to_kopecks(self):
        promo = self._promo(discount_percent=15)
        self.assertEqual(promo.discount_for(Decimal("999.99")), Decimal("150.00"))

    def test_discount_of_zero_amount(self):
        self.assertEqual(self._promo().discount_for(Decimal("0")), Decimal("0.00"))

    def test_discount_accepts_int(self):
        self.assertEqual(self._promo().discount_for(100), Decimal("10.00"))

    def test_discount_over_ninety_percent_rejected(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            self._promo(code="TOOMUCH", discount_percent=95)

    def test_discount_below_one_percent_rejected(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            self._promo(code="ZERO", discount_percent=0)

    def test_valid_until_must_be_after_valid_from(self):
        now = timezone.now()
        with self.assertRaises(IntegrityError), transaction.atomic():
            self._promo(
                code="BACKWARD",
                valid_from=now + timedelta(days=5),
                valid_until=now + timedelta(days=1),
            )
