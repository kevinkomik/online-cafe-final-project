"""Сервисный слой уведомлений (М3).

Правила «когда и кому» живут здесь, а не в представлениях: одно и то же
событие приходит из разных мест (рабочее место персонала, django-admin,
management-команда), и дублировать правило в каждом входе — верный способ
рассинхронизировать поведение.
"""

from django.db import transaction

from menu.models import Favorite

from .models import Notification

# Формулировка фиксирована требованием М3: покупатель должен видеть, что блюдо
# снова можно заказать. Название блюда добавляем — иначе в списке уведомлений
# непонятно, о какой именно позиции речь.
RESTOCK_TEXT_TEMPLATE = "Блюдо снова в наличии: «{name}»"


def restock_notification_text(dish) -> str:
    """Текст уведомления о пополнении остатка."""
    return RESTOCK_TEXT_TEMPLATE.format(name=dish.name)


def restock_notification_link(dish) -> str:
    """Ссылка на страницу блюда — открывается карточка, где можно заказать."""
    return f"/dish/{dish.pk}"


@transaction.atomic
def notify_favorites_restocked(dish) -> int:
    """Уведомляет всех, у кого блюдо в избранном, что оно снова в наличии.

    Возвращает число созданных уведомлений — это нужно тестам и вызывающему коду.

    Вся пачка вставляется одним `bulk_create` внутри одной транзакции:
    во-первых, это один запрос вместо N; во-вторых, либо уведомления получают
    все покупатели, у которых блюдо в избранном, либо никто — частичной рассылки
    быть не должно.

    Дубликаты не отсеиваются намеренно: каждое возвращение блюда в наличие —
    отдельное событие, и если блюдо распродали и снова приготовили, покупатель
    вправе узнать об этом ещё раз.
    """
    user_ids = Favorite.objects.filter(dish=dish).values_list("user_id", flat=True)
    text = restock_notification_text(dish)
    link = restock_notification_link(dish)

    notifications = [Notification(user_id=user_id, text=text, link=link) for user_id in user_ids]
    if not notifications:
        return 0

    Notification.objects.bulk_create(notifications)
    return len(notifications)
