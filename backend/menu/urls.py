from django.urls import path

from .views import (
    CategoryListView,
    DishDetailView,
    DishListView,
    FavoriteDestroyView,
    FavoriteListCreateView,
)

urlpatterns = [
    path("categories/", CategoryListView.as_view(), name="category-list"),
    path("dishes/", DishListView.as_view(), name="dish-list"),
    path("dishes/<int:pk>/", DishDetailView.as_view(), name="dish-detail"),
    # Избранное (М3): список и добавление — один адрес, разные методы.
    path("favorites/", FavoriteListCreateView.as_view(), name="favorite-list-create"),
    # Удаление — по идентификатору блюда, а не записи избранного: клиент знает
    # ровно блюдо и не обязан хранить идентификатор связи.
    path("favorites/<int:dish_id>/", FavoriteDestroyView.as_view(), name="favorite-delete"),
]
