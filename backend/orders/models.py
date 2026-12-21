from decimal import Decimal

from django.conf import settings
from django.db import models


class Order(models.Model):
    class Status(models.TextChoices):
        NEW = "new", "Новый"
        ACCEPTED = "accepted", "Принят"
        COOKING = "cooking", "Готовится"
        READY = "ready", "Готов"
        COMPLETED = "completed", "Выдан / Доставлен"
        CANCELLED = "cancelled", "Отменён"

    class DeliveryType(models.TextChoices):
        PICKUP = "pickup", "Самовывоз"
        DELIVERY = "delivery", "Доставка"

    # Разрешённые переходы статусов (бизнес-логика)
    TRANSITIONS = {
        Status.NEW: [Status.ACCEPTED, Status.CANCELLED],
        Status.ACCEPTED: [Status.COOKING, Status.CANCELLED],
        Status.COOKING: [Status.READY, Status.CANCELLED],
        Status.READY: [Status.COMPLETED],
        Status.COMPLETED: [],
        Status.CANCELLED: [],
    }

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="Клиент",
        on_delete=models.PROTECT,
        related_name="orders",
    )
    status = models.CharField(
        "Статус", max_length=20, choices=Status.choices, default=Status.NEW, db_index=True
    )
    delivery_type = models.CharField(
        "Тип получения",
        max_length=10,
        choices=DeliveryType.choices,
        default=DeliveryType.PICKUP,
    )
    address = models.CharField("Адрес доставки", max_length=255, blank=True)
    phone = models.CharField("Телефон", max_length=20)
    # Промокод хранится ссылкой, а не строкой: в админке нужно видеть, сколько
    # раз и какими заказами он применён. SET_NULL — чтобы удаление промокода
    # не уносило с собой историю заказов.
    promo_code = models.ForeignKey(
        "PromoCode",
        verbose_name="Промокод",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="orders",
    )
    # Скидка зафиксирована в самом заказе (снимок), а не пересчитывается по
    # промокоду: если процент потом изменят, старый заказ обязан остаться таким,
    # каким его оплатил клиент.
    discount = models.DecimalField("Скидка", max_digits=10, decimal_places=2, default=0)
    total_price = models.DecimalField("Итого", max_digits=10, decimal_places=2, default=0)
    delivery_price = models.DecimalField(
        "Стоимость доставки", max_digits=10, decimal_places=2, default=0
    )
    created_at = models.DateTimeField("Создан", auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField("Обновлён", auto_now=True)

    class Meta:
        verbose_name = "Заказ"
        verbose_name_plural = "Заказы"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "-created_at"])]

    def __str__(self):
        return f"Заказ №{self.id} — {self.get_status_display()}"

    @property
    def items_price(self) -> Decimal:
        """Стоимость товаров без доставки и до скидки.

        `total_price` — это «к оплате» (товары + доставка − скидка), поэтому
        скидку возвращаем обратно: в выгрузке и статистике «сумма товаров» —
        это сумма позиций, а не то, что клиент заплатил со скидкой.
        """
        return (
            (self.total_price or Decimal("0"))
            - (self.delivery_price or Decimal("0"))
            + (self.discount or Decimal("0"))
        )

    @property
    def can_cancel(self) -> bool:
        return self.status == self.Status.NEW

    def allowed_next_statuses(self):
        return [s.value for s in self.TRANSITIONS.get(self.status, [])]


class OrderItem(models.Model):
    order = models.ForeignKey(
        Order, verbose_name="Заказ", on_delete=models.CASCADE, related_name="items"
    )
    dish = models.ForeignKey(
        "menu.Dish", verbose_name="Блюдо", on_delete=models.PROTECT, related_name="order_items"
    )
    quantity = models.PositiveIntegerField("Количество", default=1)
    price_at_order = models.DecimalField("Цена на момент заказа", max_digits=10, decimal_places=2)

    class Meta:
        verbose_name = "Позиция заказа"
        verbose_name_plural = "Позиции заказа"
        ordering = ["id"]

    def __str__(self):
        return f"{self.dish.name} × {self.quantity}"

    @property
    def sum(self) -> Decimal:
        return self.price_at_order * self.quantity


class PromoCode(models.Model):
    """Промокод на скидку.

    Скидка задаётся процентом и ограничена сроком действия и числом применений.
    Проверка вынесена в метод `invalid_reason` — чтобы и API, и админка, и сервис
    оформления заказа пользовались одним правилом, а не тремя похожими. Метод
    возвращает причину отказа словами: её показывают покупателю, поэтому она
    должна быть понятной, а не технической.
    """

    code = models.CharField("Код", max_length=32, unique=True)
    discount_percent = models.PositiveSmallIntegerField(
        "Скидка, %", help_text="От 1 до 90 процентов"
    )
    valid_from = models.DateTimeField("Действует с")
    valid_until = models.DateTimeField("Действует до")
    max_uses = models.PositiveIntegerField(
        "Лимит применений", null=True, blank=True, help_text="Пусто — без ограничения"
    )
    min_amount = models.DecimalField(
        "Минимальная сумма",
        max_digits=10,
        decimal_places=2,
        default=0,
        help_text="Ниже этой суммы товаров промокод не действует",
    )
    used_count = models.PositiveIntegerField("Применён раз", default=0)
    is_active = models.BooleanField("Включён", default=True)
    created_at = models.DateTimeField("Создан", auto_now_add=True)

    class Meta:
        verbose_name = "Промокод"
        verbose_name_plural = "Промокоды"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(discount_percent__gte=1) & models.Q(discount_percent__lte=90),
                name="promo_discount_between_1_and_90",
            ),
            models.CheckConstraint(
                condition=models.Q(valid_until__gt=models.F("valid_from")),
                name="promo_valid_until_after_from",
            ),
            models.CheckConstraint(
                condition=models.Q(min_amount__gte=0),
                name="promo_min_amount_not_negative",
            ),
        ]

    def __str__(self):
        return f"{self.code} — {self.discount_percent} %"

    @property
    def uses_left(self) -> int | None:
        if self.max_uses is None:
            return None
        return max(self.max_uses - self.used_count, 0)

    def invalid_reason(self, amount: Decimal | None = None, moment=None) -> str | None:
        """Почему промокод нельзя применить, или None, если можно.

        `amount` — сумма товаров в корзине. Если она не передана (например, в
        админском списке), проверка минимальной суммы пропускается: без корзины
        сравнивать не с чем.
        """
        from django.utils import timezone

        moment = moment or timezone.now()
        if not self.is_active:
            return "Промокод отключён"
        if moment < self.valid_from:
            # Локальное время: покупатель видит дату в часовом поясе кафе, а не UTC
            starts_at = timezone.localtime(self.valid_from)
            return f"Промокод начнёт действовать {starts_at:%d.%m.%Y в %H:%M}"
        if moment > self.valid_until:
            return "Промокод просрочен"
        if self.max_uses is not None and self.used_count >= self.max_uses:
            return "Лимит применений промокода исчерпан"
        if amount is not None and Decimal(amount) < (self.min_amount or Decimal("0")):
            return f"Промокод действует от {self.min_amount:.0f} ₽ — сумма корзины меньше"
        return None

    def is_valid(self, moment=None) -> bool:
        """Проверяет срок, активность и лимит применений (без проверки суммы)."""
        return self.invalid_reason(moment=moment) is None

    def discount_for(self, amount: Decimal) -> Decimal:
        """Считает скидку в рублях, округляя до копеек."""
        return (Decimal(amount) * self.discount_percent / Decimal("100")).quantize(Decimal("0.01"))
