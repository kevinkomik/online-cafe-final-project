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
        return (self.total_price or Decimal("0")) - (self.delivery_price or Decimal("0"))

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
    Проверка вынесена в метод `is_valid` — чтобы и API, и админка, и сервис
    оформления заказа пользовались одним правилом, а не тремя похожими.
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
        ]

    def __str__(self):
        return f"{self.code} — {self.discount_percent} %"

    @property
    def uses_left(self) -> int | None:
        if self.max_uses is None:
            return None
        return max(self.max_uses - self.used_count, 0)

    def is_valid(self, moment=None) -> bool:
        """Проверяет срок, активность и лимит применений."""
        from django.utils import timezone

        moment = moment or timezone.now()
        if not self.is_active:
            return False
        if not (self.valid_from <= moment <= self.valid_until):
            return False
        # Лимит не задан — значит, ограничения по числу применений нет
        return self.max_uses is None or self.used_count < self.max_uses

    def discount_for(self, amount: Decimal) -> Decimal:
        """Считает скидку в рублях, округляя до копеек."""
        return (Decimal(amount) * self.discount_percent / Decimal("100")).quantize(Decimal("0.01"))
