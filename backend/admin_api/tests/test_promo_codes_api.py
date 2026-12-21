"""Тесты рабочего места персонала: список промокодов, создание, деактивация (М2)."""

from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from orders.models import PromoCode
from orders.tests.helpers import make_promo
from testutils.factories import bearer, make_admin, make_user

PROMO_LIST_URL = "/api/admin/promo-codes/"


def promo_detail_url(promo_id: int) -> str:
    return f"/api/admin/promo-codes/{promo_id}/"


def future_iso(days: int) -> str:
    return (timezone.now() + timedelta(days=days)).isoformat()


class AdminPromoApiTestCase(APITestCase):
    def setUp(self):
        self.admin = make_admin(email="admin@test.ru")
        self.user = make_user(email="client@test.ru")


class AdminPromoListTests(AdminPromoApiTestCase):
    def test_admin_sees_promo_codes_with_usage_count(self):
        make_promo(code="SALE10", max_uses=10, used_count=3)
        make_promo(code="WELCOME15", discount_percent=15, used_count=0)
        make_promo(code="OFF", is_active=False)

        response = self.client.get(PROMO_LIST_URL, **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        rows = {row["code"]: row for row in response.data}
        self.assertEqual(set(rows), {"SALE10", "WELCOME15", "OFF"})
        self.assertEqual(rows["SALE10"]["used_count"], 3)
        self.assertEqual(rows["SALE10"]["uses_left"], 7)
        self.assertIsNone(rows["WELCOME15"]["uses_left"])
        # Причина видна прямо в списке: менеджер понимает, почему код не действует
        self.assertEqual(rows["OFF"]["status_reason"], "Промокод отключён")
        self.assertIsNone(rows["SALE10"]["status_reason"])

    def test_client_cannot_read_promo_codes(self):
        response = self.client.get(PROMO_LIST_URL, **bearer(self.user))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_anonymous_cannot_read_promo_codes(self):
        response = self.client.get(PROMO_LIST_URL)

        self.assertIn(
            response.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN)
        )


class AdminPromoCreateTests(AdminPromoApiTestCase):
    def payload(self, **overrides):
        data = {
            "code": "WELCOME15",
            "discount_percent": 15,
            "valid_from": future_iso(-1),
            "valid_until": future_iso(14),
            "max_uses": 50,
            "min_amount": "1000.00",
            "is_active": True,
        }
        data.update(overrides)
        return data

    def test_admin_creates_promo_code(self):
        response = self.client.post(
            PROMO_LIST_URL, self.payload(), format="json", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["code"], "WELCOME15")
        self.assertEqual(response.data["discount_percent"], 15)
        self.assertEqual(response.data["used_count"], 0)
        self.assertEqual(response.data["uses_left"], 50)
        self.assertEqual(response.data["min_amount"], "1000.00")
        self.assertTrue(PromoCode.objects.filter(code="WELCOME15").exists())

    def test_code_is_stored_in_upper_case(self):
        response = self.client.post(
            PROMO_LIST_URL, self.payload(code=" sale10 "), format="json", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["code"], "SALE10")

    def test_duplicate_code_is_rejected_regardless_of_case(self):
        make_promo(code="SALE10")

        response = self.client.post(
            PROMO_LIST_URL, self.payload(code="sale10"), format="json", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("code", response.data)
        self.assertEqual(PromoCode.objects.filter(code__iexact="SALE10").count(), 1)

    def test_discount_above_ninety_is_rejected_with_message(self):
        response = self.client.post(
            PROMO_LIST_URL, self.payload(discount_percent=95), format="json", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("discount_percent", response.data)

    def test_zero_discount_is_rejected(self):
        response = self.client.post(
            PROMO_LIST_URL, self.payload(discount_percent=0), format="json", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("discount_percent", response.data)

    def test_valid_until_before_valid_from_is_rejected(self):
        response = self.client.post(
            PROMO_LIST_URL,
            self.payload(valid_from=future_iso(10), valid_until=future_iso(1)),
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("valid_until", response.data)
        self.assertFalse(PromoCode.objects.exists())

    def test_negative_min_amount_is_rejected(self):
        response = self.client.post(
            PROMO_LIST_URL, self.payload(min_amount="-1.00"), format="json", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("min_amount", response.data)

    def test_client_cannot_create_promo_code(self):
        response = self.client.post(
            PROMO_LIST_URL, self.payload(), format="json", **bearer(self.user)
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(PromoCode.objects.exists())

    def test_anonymous_cannot_create_promo_code(self):
        response = self.client.post(PROMO_LIST_URL, self.payload(), format="json")

        self.assertIn(
            response.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN)
        )
        self.assertFalse(PromoCode.objects.exists())

    def test_promo_can_be_created_without_limit_and_without_minimum(self):
        response = self.client.post(
            PROMO_LIST_URL,
            self.payload(code="FOREVER", max_uses=None, min_amount="0.00"),
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertIsNone(response.data["max_uses"])
        self.assertIsNone(response.data["uses_left"])


class AdminPromoUpdateTests(AdminPromoApiTestCase):
    def test_admin_deactivates_promo_code(self):
        promo = make_promo(code="SALE10")

        response = self.client.patch(
            promo_detail_url(promo.id), {"is_active": False}, format="json", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertFalse(response.data["is_active"])
        self.assertEqual(response.data["status_reason"], "Промокод отключён")

        promo.refresh_from_db()
        self.assertFalse(promo.is_active)

    def test_admin_reactivates_promo_code(self):
        promo = make_promo(code="SALE10", is_active=False)

        response = self.client.patch(
            promo_detail_url(promo.id), {"is_active": True}, format="json", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertTrue(response.data["is_active"])

    def test_admin_updates_discount_and_limit(self):
        promo = make_promo(code="SALE10", discount_percent=10, max_uses=5, used_count=1)

        response = self.client.patch(
            promo_detail_url(promo.id),
            {"discount_percent": 25, "max_uses": 10},
            format="json",
            **bearer(self.admin),
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["discount_percent"], 25)
        self.assertEqual(response.data["uses_left"], 9)

    def test_used_count_cannot_be_edited_by_hand(self):
        """Счётчик ведёт сервис заказов: ручная правка разошлась бы с реальностью."""
        promo = make_promo(code="SALE10", used_count=2)

        response = self.client.patch(
            promo_detail_url(promo.id), {"used_count": 0}, format="json", **bearer(self.admin)
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["used_count"], 2)
        promo.refresh_from_db()
        self.assertEqual(promo.used_count, 2)

    def test_client_cannot_deactivate_promo_code(self):
        promo = make_promo(code="SALE10")

        response = self.client.patch(
            promo_detail_url(promo.id), {"is_active": False}, format="json", **bearer(self.user)
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        promo.refresh_from_db()
        self.assertTrue(promo.is_active)


class AdminPromoDeleteTests(AdminPromoApiTestCase):
    def test_unused_promo_can_be_deleted(self):
        promo = make_promo(code="SALE10")

        response = self.client.delete(promo_detail_url(promo.id), **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(PromoCode.objects.filter(pk=promo.id).exists())

    def test_used_promo_cannot_be_deleted(self):
        promo = make_promo(code="SALE10", max_uses=5, used_count=1)

        response = self.client.delete(promo_detail_url(promo.id), **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("detail", response.data)
        self.assertTrue(PromoCode.objects.filter(pk=promo.id).exists())

    def test_client_cannot_delete_promo(self):
        promo = make_promo(code="SALE10")

        response = self.client.delete(promo_detail_url(promo.id), **bearer(self.user))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(PromoCode.objects.filter(pk=promo.id).exists())


class AdminPromoMinAmountTests(AdminPromoApiTestCase):
    def test_created_promo_takes_part_in_check_api(self):
        """Созданный в админке промокод сразу работает в корзине покупателя."""
        self.client.post(
            PROMO_LIST_URL,
            {
                "code": "FRESH5",
                "discount_percent": 5,
                "valid_from": future_iso(-1),
                "valid_until": future_iso(7),
                "min_amount": "100.00",
            },
            format="json",
            **bearer(self.admin),
        )

        ok = self.client.post(
            "/api/promo/check/", {"code": "FRESH5", "amount": "200.00"}, format="json"
        )
        too_small = self.client.post(
            "/api/promo/check/", {"code": "FRESH5", "amount": "99.00"}, format="json"
        )

        self.assertEqual(ok.status_code, status.HTTP_200_OK, ok.data)
        self.assertTrue(ok.data["valid"])
        self.assertEqual(ok.data["discount"], "10.00")
        self.assertFalse(too_small.data["valid"])
        self.assertIn("100", too_small.data["reason"])
        self.assertEqual(PromoCode.objects.filter(code="FRESH5").count(), 1)


class AdminPromoDecimalTests(AdminPromoApiTestCase):
    def test_min_amount_is_returned_as_string_with_kopecks(self):
        promo = make_promo(code="PRECISE", min_amount=Decimal("1234.50"))

        response = self.client.get(promo_detail_url(promo.id), **bearer(self.admin))

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["min_amount"], "1234.50")
