"""Работа с промокодами: поиск кода, причина отказа, округление денег.

Вынесено из представлений и сериализаторов в одно место намеренно: публичная
проверка `POST /api/promo/check/` и оформление заказа обязаны считать скидку
одинаково. Если правила разъедутся, покупатель увидит в корзине одну сумму,
а в заказе — другую.
"""

from decimal import Decimal

from .models import PromoCode

# Промокод не найден — та же причина, что отдаёт API, чтобы формулировка
# не различалась между проверкой в корзине и оформлением заказа.
NOT_FOUND_REASON = "Промокод не найден"


def normalize_code(value: str | None) -> str:
    """Код вводят руками: пробелы и регистр не должны решать исход."""
    return (value or "").strip().upper()


def find_promo(code: str | None, *, for_update: bool = False) -> PromoCode | None:
    """Ищет промокод по коду без учёта регистра.

    `for_update=True` блокирует строку на время транзакции — нужно при
    оформлении заказа, когда мы увеличиваем счётчик применений.
    """
    normalized = normalize_code(code)
    if not normalized:
        return None
    queryset = PromoCode.objects.all()
    if for_update:
        queryset = queryset.select_for_update()
    return queryset.filter(code__iexact=normalized).first()


def money(value) -> Decimal:
    """Деньги — только Decimal и только до копеек."""
    return Decimal(value).quantize(Decimal("0.01"))
