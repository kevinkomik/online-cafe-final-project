"""Помощники тестов промокодов: создание промокода с нужными условиями.

Отдельный модуль, а не фабрика в testutils: промокоды нужны и тестам заказов,
и тестам админского API, а условия (срок, лимит, минимальная сумма) в каждом
тесте свои — так они видны прямо в вызове.
"""

from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from orders.models import PromoCode


def make_promo(
    code="SALE10",
    discount_percent=10,
    valid_from=None,
    valid_until=None,
    max_uses=None,
    min_amount="0.00",
    is_active=True,
    used_count=0,
):
    """Создаёт промокод. По умолчанию — действующий прямо сейчас, без лимита."""
    now = timezone.now()
    return PromoCode.objects.create(
        code=code,
        discount_percent=discount_percent,
        valid_from=valid_from or now - timedelta(days=1),
        valid_until=valid_until or now + timedelta(days=1),
        max_uses=max_uses,
        min_amount=Decimal(min_amount),
        is_active=is_active,
        used_count=used_count,
    )
