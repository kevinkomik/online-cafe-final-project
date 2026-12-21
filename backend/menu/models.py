from django.conf import settings
from django.db import models


class Category(models.Model):
    name = models.CharField("Название", max_length=100, unique=True)
    is_active = models.BooleanField("Активна", default=True)
    created_at = models.DateTimeField("Создана", auto_now_add=True)

    class Meta:
        verbose_name = "Категория"
        verbose_name_plural = "Категории"
        ordering = ["id"]

    def __str__(self):
        return self.name


class Dish(models.Model):
    category = models.ForeignKey(
        Category, verbose_name="Категория", on_delete=models.PROTECT, related_name="dishes"
    )
    name = models.CharField("Название", max_length=150)
    description = models.TextField("Описание", blank=True)
    price = models.DecimalField("Цена", max_digits=10, decimal_places=2)
    image = models.ImageField("Фото", upload_to="dishes/", blank=True, null=True)
    is_available = models.BooleanField("В наличии", default=True)
    created_at = models.DateTimeField("Создано", auto_now_add=True)
    updated_at = models.DateTimeField("Обновлено", auto_now=True)

    class Meta:
        verbose_name = "Блюдо"
        verbose_name_plural = "Блюда"
        ordering = ["id"]
        indexes = [models.Index(fields=["category", "is_available"])]

    def __str__(self):
        return f"{self.name} — {self.price} ₽"


class Favorite(models.Model):
    """Блюдо, добавленное пользователем в избранное (М3).

    Связь «пользователь ↔ блюдо» вынесена в отдельную модель, а не сделана
    через `ManyToManyField` на `User` или `Dish`, по двум причинам:

    1. уникальность пары (пользователь, блюдо) нужно гарантировать на уровне
       базы (`UniqueConstraint`), а не только проверкой во вьюхе: параллельные
       запросы иначе создадут дубли;
    2. у факта «добавлено в избранное» есть собственное поле `created_at` —
       избранное показывается в порядке добавления, и этот порядок нельзя
       восстановить постфактум.

    Модель живёт в приложении `menu`, а не в `notifications`: избранное — это
    персональная надстройка именно над каталогом блюд, поэтому внешний ключ на
    `Dish` и сериализатор блюда оказываются в одном приложении, без встречных
    импортов между приложениями.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="Пользователь",
        on_delete=models.CASCADE,
        related_name="favorites",
    )
    dish = models.ForeignKey(
        Dish, verbose_name="Блюдо", on_delete=models.CASCADE, related_name="favorites"
    )
    created_at = models.DateTimeField("Добавлено", auto_now_add=True)

    class Meta:
        verbose_name = "Избранное"
        verbose_name_plural = "Избранное"
        ordering = ["-created_at", "-id"]
        constraints = [
            # Повторное добавление того же блюда не создаёт вторую запись.
            models.UniqueConstraint(fields=["user", "dish"], name="unique_favorite_per_user_dish")
        ]
        indexes = [
            # Основной запрос — «избранное текущего пользователя в порядке добавления».
            models.Index(fields=["user", "-created_at"], name="favorite_user_created_idx")
        ]

    def __str__(self):
        return f"{self.user} → {self.dish}"


class Ingredient(models.Model):
    """Ингредиент блюда.

    Нужен для двух вещей: показать состав в карточке блюда и предупредить
    покупателя об аллергенах. Отдельная модель, а не текстовое поле, потому что
    один и тот же ингредиент входит в разные блюда — иначе пришлось бы
    дублировать название и следить за опечатками вручную.
    """

    name = models.CharField("Название", max_length=100, unique=True)
    is_allergen = models.BooleanField(
        "Аллерген",
        default=False,
        help_text="Показывать предупреждение в карточке блюда",
    )
    created_at = models.DateTimeField("Создан", auto_now_add=True)

    class Meta:
        verbose_name = "Ингредиент"
        verbose_name_plural = "Ингредиенты"
        ordering = ["name"]

    def __str__(self):
        return self.name


class DishIngredient(models.Model):
    """Промежуточная модель: сколько ингредиента в конкретном блюде.

    Через неё у блюда и ингредиента связь «многие ко многим»: ингредиент входит
    в несколько блюд, у блюда несколько ингредиентов. Отдельная таблица нужна,
    чтобы хранить количество — обычная ManyToMany его не хранит.
    """

    dish = models.ForeignKey(
        Dish, verbose_name="Блюдо", on_delete=models.CASCADE, related_name="composition"
    )
    ingredient = models.ForeignKey(
        Ingredient,
        verbose_name="Ингредиент",
        on_delete=models.PROTECT,
        related_name="dishes",
    )
    amount = models.DecimalField(
        "Количество, г", max_digits=8, decimal_places=2, null=True, blank=True
    )

    class Meta:
        verbose_name = "Состав блюда"
        verbose_name_plural = "Состав блюда"
        ordering = ["id"]
        constraints = [
            # один ингредиент не должен встречаться в блюде дважды
            models.UniqueConstraint(fields=["dish", "ingredient"], name="unique_dish_ingredient")
        ]

    def __str__(self):
        if self.amount:
            return f"{self.dish.name}: {self.ingredient.name} — {self.amount} г"
        return f"{self.dish.name}: {self.ingredient.name}"
