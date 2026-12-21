from django.conf import settings
from django.db import models


class Review(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="Пользователь",
        on_delete=models.CASCADE,
        related_name="reviews",
    )
    dish = models.ForeignKey(
        "menu.Dish", verbose_name="Блюдо", on_delete=models.CASCADE, related_name="reviews"
    )
    order = models.ForeignKey(
        "orders.Order",
        verbose_name="Заказ",
        on_delete=models.CASCADE,
        related_name="reviews",
    )
    rating = models.PositiveSmallIntegerField("Оценка", choices=[(i, str(i)) for i in range(1, 6)])
    text = models.TextField("Текст", max_length=1000)
    is_approved = models.BooleanField("Одобрен", default=False, db_index=True)
    # Отклонённый модератором отзыв нельзя просто оставить с is_approved=False:
    # тогда он ничем не отличался бы от нового и навсегда висел бы в очереди
    # «На модерации» (требование М1: после «Отклонить» отзыв исчезает из
    # списка). Отдельный флаг хранит решение модератора и убирает отзыв из
    # очереди, не удаляя текст гостя из базы.
    is_rejected = models.BooleanField("Отклонён", default=False, db_index=True)
    created_at = models.DateTimeField("Создан", auto_now_add=True)

    class Meta:
        verbose_name = "Отзыв"
        verbose_name_plural = "Отзывы"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "dish", "order"], name="unique_review_per_dish_per_order"
            )
        ]

    def __str__(self):
        return f"{self.user} — {self.dish} ({self.rating}/5)"
