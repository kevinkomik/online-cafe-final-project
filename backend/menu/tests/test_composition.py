"""Тесты состава блюда: ингредиенты и связь «многие ко многим»."""

from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.test import TestCase

from menu.models import Category, Dish, DishIngredient, Ingredient


class IngredientModelTests(TestCase):
    def test_str_returns_name(self):
        ingredient = Ingredient.objects.create(name="Мука")
        self.assertEqual(str(ingredient), "Мука")

    def test_name_is_unique(self):
        Ingredient.objects.create(name="Сахар")
        # atomic() нужен, потому что нарушение ограничения обрывает транзакцию
        with self.assertRaises(IntegrityError), transaction.atomic():
            Ingredient.objects.create(name="Сахар")

    def test_allergen_defaults_to_false(self):
        ingredient = Ingredient.objects.create(name="Соль")
        self.assertFalse(ingredient.is_allergen)

    def test_can_mark_as_allergen(self):
        ingredient = Ingredient.objects.create(name="Арахис", is_allergen=True)
        self.assertTrue(ingredient.is_allergen)


class DishCompositionTests(TestCase):
    """Связь блюда и ингредиента через промежуточную модель."""

    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.create(name="Выпечка")
        cls.dish = Dish.objects.create(
            name="Круассан", description="Слоёный", price=Decimal("150.00"), category=cls.category
        )
        cls.flour = Ingredient.objects.create(name="Мука")
        cls.butter = Ingredient.objects.create(name="Масло")

    def test_ingredient_can_be_added_to_dish(self):
        DishIngredient.objects.create(
            dish=self.dish, ingredient=self.flour, amount=Decimal("80.00")
        )

        self.assertEqual(self.dish.composition.count(), 1)
        self.assertIn(self.flour, [row.ingredient for row in self.dish.composition.all()])

    def test_same_ingredient_in_several_dishes(self):
        """Один ингредиент входит в разные блюда — ради этого и заведена модель."""
        other = Dish.objects.create(
            name="Батон", description="", price=Decimal("60.00"), category=self.category
        )
        DishIngredient.objects.create(dish=self.dish, ingredient=self.flour)
        DishIngredient.objects.create(dish=other, ingredient=self.flour)

        self.assertEqual(self.flour.dishes.count(), 2)

    def test_duplicate_ingredient_in_dish_is_rejected(self):
        DishIngredient.objects.create(dish=self.dish, ingredient=self.flour)
        with self.assertRaises(IntegrityError), transaction.atomic():
            DishIngredient.objects.create(dish=self.dish, ingredient=self.flour)

    def test_amount_is_optional(self):
        row = DishIngredient.objects.create(dish=self.dish, ingredient=self.butter)
        self.assertIsNone(row.amount)
        self.assertEqual(str(row), f"{self.dish.name}: Масло")

    def test_deleting_dish_removes_composition(self):
        DishIngredient.objects.create(dish=self.dish, ingredient=self.flour)
        self.dish.delete()
        self.assertEqual(DishIngredient.objects.count(), 0)

    def test_ingredient_in_use_cannot_be_deleted(self):
        """Ингредиент защищён PROTECT: удалять его из-под блюда нельзя."""
        DishIngredient.objects.create(dish=self.dish, ingredient=self.flour)
        with self.assertRaises(ProtectedError), transaction.atomic():
            self.flour.delete()
