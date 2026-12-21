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
        promo = self._promo(valid_from=now + timedelta(days=1), valid_until=now + timedelta(days=5))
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


class PromoInvalidReasonTests(TestCase):
    """`invalid_reason` — текст отказа для покупателя (М2).

    Проверка нужна отдельно от `is_valid`: покупателю мало «нельзя», ему нужно
    «почему». Плюс минимальная сумма проверяется только тогда, когда известна
    сумма корзины.
    """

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

    def test_valid_promo_has_no_reason(self):
        self.assertIsNone(self._promo().invalid_reason(amount=Decimal("500.00")))

    def test_disabled_reason(self):
        self.assertEqual(self._promo(is_active=False).invalid_reason(), "Промокод отключён")

    def test_expired_reason(self):
        now = timezone.now()
        promo = self._promo(
            valid_from=now - timedelta(days=10), valid_until=now - timedelta(days=1)
        )
        self.assertEqual(promo.invalid_reason(), "Промокод просрочен")

    def test_not_started_reason_names_the_date(self):
        now = timezone.now()
        promo = self._promo(valid_from=now + timedelta(days=2), valid_until=now + timedelta(days=9))

        reason = promo.invalid_reason()

        self.assertIsNotNone(reason)
        self.assertIn("начнёт действовать", reason)

    def test_limit_reason(self):
        promo = self._promo(max_uses=3, used_count=3)
        self.assertEqual(promo.invalid_reason(), "Лимит применений промокода исчерпан")

    def test_amount_below_minimum_is_reported_with_the_minimum(self):
        promo = self._promo(min_amount=Decimal("1000.00"))
        reason = promo.invalid_reason(amount=Decimal("999.99"))

        self.assertIsNotNone(reason)
        self.assertIn("1000", reason)

    def test_amount_equal_to_minimum_is_accepted(self):
        promo = self._promo(min_amount=Decimal("1000.00"))
        self.assertIsNone(promo.invalid_reason(amount=Decimal("1000.00")))

    def test_minimum_is_skipped_without_amount(self):
        """Без суммы корзины сравнивать не с чем — минимум не блокирует."""
        promo = self._promo(min_amount=Decimal("1000.00"))
        self.assertIsNone(promo.invalid_reason())

    def test_reason_priority_is_stable(self):
        """При нескольких нарушениях первой показываем самую понятную причину."""
        now = timezone.now()
        promo = self._promo(
            is_active=False,
            valid_from=now - timedelta(days=10),
            valid_until=now - timedelta(days=1),
        )
        self.assertEqual(promo.invalid_reason(), "Промокод отключён")
