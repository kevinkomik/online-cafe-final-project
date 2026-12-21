from decimal import Decimal

from django.conf import settings
from django.db import transaction
from rest_framework import serializers

from menu.models import Dish

from .models import Order, OrderItem
from .promo import NOT_FOUND_REASON, find_promo, money, normalize_code


class OrderItemSerializer(serializers.ModelSerializer):
    dish_name = serializers.CharField(source="dish.name", read_only=True)
    dish_image = serializers.SerializerMethodField()
    sum = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = OrderItem
        fields = ("id", "dish", "dish_name", "dish_image", "quantity", "price_at_order", "sum")

    def get_dish_image(self, obj) -> str | None:
        if not obj.dish.image:
            return None
        # Относительный URL — не зависит от хоста, с которого открыт сайт
        return obj.dish.image.url


class OrderSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    delivery_type_display = serializers.CharField(
        source="get_delivery_type_display", read_only=True
    )
    items = OrderItemSerializer(many=True, read_only=True)
    items_price = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    can_cancel = serializers.BooleanField(read_only=True)
    allowed_next_statuses = serializers.SerializerMethodField()
    user_email = serializers.CharField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)
    # Скидку и промокод назначает только сервер (оформление заказа). Здесь они
    # read_only намеренно: клиент не должен уметь прислать свою скидку.
    discount = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    promo_code = serializers.PrimaryKeyRelatedField(read_only=True)
    # Покупателю показываем сам код, а не идентификатор: в истории заказов
    # «SALE10» полезнее, чем «промокод №3».
    promo_code_value = serializers.CharField(source="promo_code.code", read_only=True, default=None)

    class Meta:
        model = Order
        fields = (
            "id",
            "status",
            "status_display",
            "delivery_type",
            "delivery_type_display",
            "address",
            "phone",
            "total_price",
            "delivery_price",
            "discount",
            "promo_code",
            "promo_code_value",
            "items_price",
            "can_cancel",
            "allowed_next_statuses",
            "created_at",
            "items",
            "user_email",
            "user_name",
        )

    def get_allowed_next_statuses(self, obj) -> list[str]:
        return obj.allowed_next_statuses()


class OrderItemInputSerializer(serializers.Serializer):
    dish_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, max_value=50)


class OrderCreateSerializer(serializers.Serializer):
    delivery_type = serializers.ChoiceField(choices=Order.DeliveryType.choices)
    address = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    phone = serializers.CharField(max_length=20)
    items = OrderItemInputSerializer(many=True)
    # Клиент присылает только код. Скидку в рублях считает сервер — иначе её
    # можно было бы подделать, подставив любое число в запрос.
    promo_code = serializers.CharField(
        max_length=32,
        required=False,
        allow_blank=True,
        default="",
        trim_whitespace=True,
    )

    def validate_phone(self, value):
        digits = "".join(ch for ch in value if ch.isdigit())
        if len(digits) < 10:
            raise serializers.ValidationError("Укажите корректный номер телефона.")
        return value.strip()

    def validate(self, attrs):
        if (
            attrs["delivery_type"] == Order.DeliveryType.DELIVERY
            and not attrs.get("address", "").strip()
        ):
            raise serializers.ValidationError({"address": "Для доставки укажите адрес."})
        if not attrs.get("items"):
            raise serializers.ValidationError({"items": "Корзина пуста."})

        # объединяем дубли блюд
        merged = {}
        for item in attrs["items"]:
            merged[item["dish_id"]] = merged.get(item["dish_id"], 0) + item["quantity"]

        dishes = Dish.objects.select_related("category").in_bulk(merged.keys())
        for dish_id, quantity in merged.items():
            dish = dishes.get(dish_id)
            if dish is None:
                raise serializers.ValidationError({"items": f"Блюдо #{dish_id} не найдено."})
            if not dish.is_available:
                raise serializers.ValidationError(
                    {"items": f"Блюдо «{dish.name}» сейчас недоступно."}
                )
            if quantity > 50:
                raise serializers.ValidationError({"items": "Максимум 50 порций одного блюда."})

        attrs["_merged_items"] = merged
        attrs["_dishes"] = dishes
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        merged = validated_data.pop("_merged_items")
        dishes = validated_data.pop("_dishes")
        validated_data.pop("items")
        requested_promo = validated_data.pop("promo_code", "")

        # Блокируем строки блюд на время транзакции (Б4).
        #
        # Цены и состав заказа проверяются в validate(), но это происходит
        # ДО транзакции. Если между проверкой и созданием заказа менеджер
        # изменит цену или снимет блюдо с продажи, заказ сохранил бы
        # устаревший снимок. select_for_update берёт блокировку на строки,
        # и параллельная правка каталога ждёт завершения транзакции.
        locked = {
            dish.id: dish
            for dish in Dish.objects.select_for_update().filter(id__in=list(merged.keys()))
        }
        missing = set(merged) - set(locked)
        if missing:
            raise serializers.ValidationError(
                {"items": "Часть блюд больше недоступна. Обновите корзину."}
            )
        dishes = locked

        delivery_price = Decimal("0")
        if validated_data["delivery_type"] == Order.DeliveryType.DELIVERY:
            delivery_price = Decimal(str(settings.DELIVERY_PRICE))

        order = Order.objects.create(
            user=self.context["request"].user,
            delivery_price=delivery_price,
            total_price=delivery_price,
            **validated_data,
        )

        items_price = Decimal("0")
        for dish_id, quantity in merged.items():
            dish = dishes[dish_id]
            OrderItem.objects.create(
                order=order,
                dish=dish,
                quantity=quantity,
                price_at_order=dish.price,
            )
            items_price += dish.price * quantity

        promo, discount = self._apply_promo(requested_promo, items_price)

        # Итог «к оплате»: товары + доставка − скидка. Скидка считается от суммы
        # товаров, доставку не уменьшает — иначе курьер работал бы бесплатно.
        order.promo_code = promo
        order.discount = discount
        order.total_price = money(items_price + delivery_price - discount)
        order.save(update_fields=["promo_code", "discount", "total_price"])
        return order

    def _apply_promo(self, requested_code, items_price: Decimal):
        """Проверяет промокод и списывает одно применение.

        Проверка живёт здесь, а не в `validate()`, по двум причинам:
        во-первых, `validate()` выполняется до транзакции, а состояние лимита
        нужно читать уже под блокировкой; во-вторых, цена товаров окончательно
        известна только здесь — после взятия блокировок на блюда.
        """
        promo = find_promo(requested_code, for_update=True)
        if promo is None:
            if not normalize_code(requested_code):
                # Пустой код — это «без промокода», а не ошибка
                return None, Decimal("0")
            raise serializers.ValidationError({"promo_code": [NOT_FOUND_REASON]})

        reason = promo.invalid_reason(amount=items_price)
        if reason:
            raise serializers.ValidationError({"promo_code": [reason]})

        # Строка промокода заблокирована select_for_update, поэтому инкремент
        # не потеряется: второй одновременный заказ дождётся этой транзакции и
        # увидит уже увеличенный used_count (и, если лимит исчерпан, получит отказ).
        promo.used_count += 1
        promo.save(update_fields=["used_count"])
        return promo, promo.discount_for(items_price)

    def to_representation(self, instance):
        return OrderSerializer(instance, context=self.context).data


class PromoCheckSerializer(serializers.Serializer):
    """Запрос проверки промокода: код и сумма товаров в корзине."""

    code = serializers.CharField(
        max_length=32,
        trim_whitespace=True,
        error_messages={
            "required": "Введите промокод.",
            "blank": "Введите промокод.",
            "max_length": "Код промокода не длиннее 32 символов.",
        },
    )
    amount = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal("0.00"),
        error_messages={
            "required": "Не передана сумма корзины.",
            "invalid": "Сумма корзины должна быть числом.",
            "min_value": "Сумма корзины не может быть отрицательной.",
        },
    )


class PromoCheckResultSerializer(serializers.Serializer):
    """Ответ проверки промокода — и на успех, и на отказ.

    Отказ приходит с кодом 200 и полем `reason`: для покупателя это не ошибка
    запроса, а обычный ответ «промокод не подходит, потому что …».
    """

    valid = serializers.BooleanField()
    reason = serializers.CharField(required=False)
    code = serializers.CharField(required=False)
    discount_percent = serializers.IntegerField(required=False)
    discount = serializers.DecimalField(max_digits=10, decimal_places=2, required=False)
    total_after = serializers.DecimalField(max_digits=10, decimal_places=2, required=False)
