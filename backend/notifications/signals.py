"""Сигналы приложения уведомлений (М3).

Здесь определяется момент события «блюдо снова в наличии». Само правило (кому и
что писать) осталось в сервисном слое — `services.notify_favorites_restocked`,
а сигнал только отвечает на вопрос «когда».

Почему сигнал, а не вызов из представления рабочего места персонала. Наличие
блюда меняется минимум тремя путями: PATCH /api/admin/dishes/{id}/ (экран
менеджера), django-admin и management-команды. Правило обязано срабатывать при
любом из них, поэтому оно привязано к сохранению модели `Dish`. Дополнительный
довод: вьюхи админского API ведут другие разработчики, и модуль М3 не должен
в них вклиниваться.

Ограничение: `Dish.objects.filter(...).update(is_available=True)` сигналы не
вызывает — массовое обновление минует `Model.save()`. В проекте так наличие не
меняют (менеджер переключает одно блюдо), но знать об этом стоит.
"""

from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver

from menu.models import Dish

from .services import notify_favorites_restocked

# Имя атрибута, в котором pre_save оставляет предыдущее значение для post_save.
PREVIOUS_AVAILABILITY_ATTR = "_previous_is_available"


@receiver(pre_save, sender=Dish, dispatch_uid="notifications_dish_availability_before_save")
def remember_previous_availability(sender, instance, **kwargs):
    """Запоминает наличие блюда до сохранения.

    Отдельный запрос здесь неизбежен: у `post_save` нет доступа к старому
    значению поля, а сравнивать нужно именно переход False → True. Читаем одно
    поле по первичному ключу — это дешёвый запрос по индексу.

    Если запись ещё не существует (создание блюда), предыдущего значения нет:
    новое блюдо в наличии — это не «пополнение остатка», уведомлять не о чем.
    """
    if instance.pk is None:
        setattr(instance, PREVIOUS_AVAILABILITY_ATTR, None)
        return

    setattr(
        instance,
        PREVIOUS_AVAILABILITY_ATTR,
        Dish.objects.filter(pk=instance.pk).values_list("is_available", flat=True).first(),
    )


@receiver(post_save, sender=Dish, dispatch_uid="notifications_dish_back_in_stock")
def notify_on_restock(sender, instance, created, **kwargs):
    """Создаёт уведомления при переходе наличия False → True."""
    if created:
        return
    if getattr(instance, PREVIOUS_AVAILABILITY_ATTR, None) is not False:
        return
    if not instance.is_available:
        # Сохранение было, но блюдо по-прежнему снято с продажи.
        return

    notify_favorites_restocked(instance)
