from django.urls import path

from .views import OrderCancelView, OrderDetailView, OrderListCreateView, PromoCheckView

urlpatterns = [
    path("orders/", OrderListCreateView.as_view(), name="order-list-create"),
    path("orders/my/", OrderListCreateView.as_view(), name="order-my"),
    path("orders/<int:pk>/", OrderDetailView.as_view(), name="order-detail"),
    path("orders/<int:pk>/cancel/", OrderCancelView.as_view(), name="order-cancel"),
    # Публичная проверка промокода из корзины: до заказа пользователь может быть
    # ещё не авторизован, поэтому эндпоинт без прав.
    path("promo/check/", PromoCheckView.as_view(), name="promo-check"),
]
