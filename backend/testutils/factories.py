"""Фабрики объектов и утилиты авторизации для тестов API.

Здесь нет тест-кейсов — только подготовка данных, чтобы сами тесты
читались как сценарии использования API.
"""

from decimal import Decimal

from django.contrib.auth import get_user_model
from rest_framework_simplejwt.tokens import RefreshToken

from menu.models import Category, Dish
from orders.models import Order, OrderItem
from reviews.models import Review

User = get_user_model()

# Пароль, проходящий все AUTH_PASSWORD_VALIDATORS проекта.
STRONG_PASSWORD = "Str0ngPass!23"


def make_user(
    email="client@test.ru",
    password=STRONG_PASSWORD,
    role=User.Role.CLIENT,
    full_name="Иван Петров",
    phone="+79990001122",
    **extra,
):
    """Создаёт пользователя с email-логином."""
    return User.objects.create_user(
        email=email,
        password=password,
        role=role,
        full_name=full_name,
        phone=phone,
        **extra,
    )


def make_admin(email="admin@test.ru", password=STRONG_PASSWORD, **extra):
    """Создаёт администратора (role='admin' + доступ в django-admin)."""
    extra.setdefault("is_staff", True)
    return make_user(
        email=email,
        password=password,
        role=User.Role.ADMIN,
        full_name="Администратор Тестовый",
        **extra,
    )


def make_category(name="Кофе", is_active=True):
    return Category.objects.create(name=name, is_active=is_active)


def make_dish(category, name="Латте", price="280.00", is_available=True, description=""):
    return Dish.objects.create(
        category=category,
        name=name,
        description=description,
        price=Decimal(str(price)),
        is_available=is_available,
    )


def make_order(
    user,
    items=(),
    status=Order.Status.NEW,
    delivery_type=Order.DeliveryType.PICKUP,
    address="",
    phone="+79990001122",
    total_price=None,
):
    """Создаёт заказ с позициями.

    `items` — последовательность пар (dish, quantity). Цена позиции фиксируется
    как `dish.price`, итог считается так же, как это делает API.
    """
    delivery_price = (
        Decimal("199.00") if delivery_type == Order.DeliveryType.DELIVERY else Decimal("0")
    )
    order = Order.objects.create(
        user=user,
        status=status,
        delivery_type=delivery_type,
        address=address,
        phone=phone,
        delivery_price=delivery_price,
        total_price=total_price or Decimal("0"),
    )
    items_price = Decimal("0")
    for dish, quantity in items:
        OrderItem.objects.create(
            order=order,
            dish=dish,
            quantity=quantity,
            price_at_order=dish.price,
        )
        items_price += dish.price * quantity
    if total_price is None:
        order.total_price = items_price + delivery_price
        order.save(update_fields=["total_price"])
    return order


def make_review(user, dish, order, rating=5, text="Очень вкусно", is_approved=False):
    return Review.objects.create(
        user=user,
        dish=dish,
        order=order,
        rating=rating,
        text=text,
        is_approved=is_approved,
    )


def bearer(user):
    """Заголовок Authorization с корректным JWT для пользователя."""
    token = RefreshToken.for_user(user).access_token
    return {"HTTP_AUTHORIZATION": f"Bearer {token}"}
