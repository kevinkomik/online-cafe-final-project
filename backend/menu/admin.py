from django.contrib import admin

from .models import Category, Dish, DishIngredient, Ingredient


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "is_active", "created_at")
    list_editable = ("is_active",)
    search_fields = ("name",)


class DishIngredientInline(admin.TabularInline):
    """Состав правится прямо в карточке блюда — так удобнее, чем отдельным списком."""

    model = DishIngredient
    extra = 1
    autocomplete_fields = ("ingredient",)


@admin.register(Dish)
class DishAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "category", "price", "is_available")
    list_filter = ("category", "is_available")
    list_editable = ("is_available", "price")
    search_fields = ("name", "description")
    list_select_related = ("category",)
    inlines = (DishIngredientInline,)


@admin.register(Ingredient)
class IngredientAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "is_allergen")
    list_filter = ("is_allergen",)
    list_editable = ("is_allergen",)
    search_fields = ("name",)


@admin.register(DishIngredient)
class DishIngredientAdmin(admin.ModelAdmin):
    list_display = ("id", "dish", "ingredient", "amount")
    list_filter = ("ingredient__is_allergen",)
    search_fields = ("dish__name", "ingredient__name")
    list_select_related = ("dish", "ingredient")
    autocomplete_fields = ("dish", "ingredient")
