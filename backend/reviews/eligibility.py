"""Правило «может ли гость оставить отзыв о блюде» (М1).

Требование М1: форма отзыва на странице блюда показывается только тем, кому
разрешает **сервер** (поле `can_review` в ответе блюда). Правило должно быть
одно на весь проект: то же самое решает и создание отзыва (`POST /api/reviews/`).
Если проверки разойдутся, сайт предложил бы форму, а сервер ответил бы 400 —
поэтому вся логика собрана здесь, а не продублирована в сериализаторе блюда и
в сериализаторе отзыва.

Отзыв в модели привязан к паре (заказ, блюдо) — уникальность по тройке
(пользователь, блюдо, заказ). Значит «уже оставлял» — это не «оставлял отзыв
об этом блюде вообще», а «оставлял отзыв об этом блюде в этом заказе»: если
гость заказывал блюдо дважды и по первому заказу уже отчитался, по второму
отзыв оставить можно. Обе проверки ниже считают именно так.
"""

# Причины, по которым формы нет. Клиент показывает по ним объяснение, поэтому
# это часть контракта API (см. DishSerializer.review_block_reason).
REASON_GUEST = "guest"
REASON_NO_COMPLETED_ORDER = "no_completed_order"
REASON_ALREADY_REVIEWED = "already_reviewed"


def reviewable_order(user, dish_id: int):
    """Выполненный заказ гостя с этим блюдом, по которому отзыва ещё нет.

    Возвращает самый свежий подходящий заказ или None. Используется там, где
    нужен конкретный заказ: при создании отзыва (его обязательно надо к чему-то
    привязать) — клиент на странице блюда заказа не знает.
    """
    from django.db.models import Exists, OuterRef

    from orders.models import Order
    from reviews.models import Review

    # Отдельная проверка «отзыва нет» через ~Exists, а не через
    # .exclude(reviews__dish=...): у exclude() с условиями по связи «многие-к-
    # одному» не гарантировано, что все условия относятся к одной связанной
    # записи, а здесь важно именно «нет отзыва по этому блюду в этом заказе».
    already_reviewed = Review.objects.filter(order=OuterRef("pk"), dish_id=dish_id, user=user)
    return (
        Order.objects.filter(
            user=user,
            status=Order.Status.COMPLETED,
            items__dish_id=dish_id,
        )
        .annotate(has_review=Exists(already_reviewed))
        .filter(has_review=False)
        .order_by("-created_at", "-pk")
        .first()
    )


class ReviewEligibility:
    """Право гостя на отзыв, посчитанное одним запросом на список блюд.

    Экземпляр ленивый: множества блюд считаются при первом обращении и
    переиспользуются. Это принципиально для каталога — на странице 12 карточек,
    и проверка «на каждое блюдо отдельным запросом» дала бы N+1. Один экземпляр
    живёт в контексте сериализатора, то есть в пределах одного запроса к API.
    """

    def __init__(self, user):
        # Гость — это не только AnonymousUser, но и вообще отсутствие запроса
        # (например, сериализация в задаче или в тесте): тогда права на отзыв
        # нет и запросы к базе не нужны.
        self._user = user if user is not None and user.is_authenticated else None
        self._reviewable: set[int] = set()
        self._in_completed_orders: set[int] = set()
        self._loaded = False

    @classmethod
    def for_request(cls, request) -> "ReviewEligibility":
        return cls(getattr(request, "user", None))

    @property
    def is_guest(self) -> bool:
        return self._user is None

    def _load(self) -> None:
        """Считает блюда гостя: заказанные в выполненных заказах и ждущие отзыва."""
        from django.db.models import Exists, OuterRef

        from orders.models import Order, OrderItem
        from reviews.models import Review

        if self._user is None or self._loaded:
            return

        has_review = Exists(
            Review.objects.filter(
                order=OuterRef("order_id"),
                dish=OuterRef("dish_id"),
                user=self._user,
            )
        )
        rows = (
            OrderItem.objects.filter(
                order__user=self._user,
                order__status=Order.Status.COMPLETED,
            )
            .annotate(has_review=has_review)
            .values_list("dish_id", "has_review")
        )

        for dish_id, reviewed in rows:
            self._in_completed_orders.add(dish_id)
            if not reviewed:
                self._reviewable.add(dish_id)

        self._loaded = True

    def can_review(self, dish_id: int) -> bool:
        """True — пользователь может оставить отзыв об этом блюде."""
        self._load()
        return dish_id in self._reviewable

    def block_reason(self, dish_id: int) -> str | None:
        """Почему отзыв оставить нельзя (None — можно).

        Возвращаем причину, а не просто False: интерфейс обязан объяснить гостю,
        что именно мешает, — иначе форма просто исчезает без пояснений.
        """
        self._load()
        if dish_id in self._reviewable:
            return None
        if self._user is None:
            return REASON_GUEST
        if dish_id not in self._in_completed_orders:
            return REASON_NO_COMPLETED_ORDER
        return REASON_ALREADY_REVIEWED
