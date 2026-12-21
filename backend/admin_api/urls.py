from django.urls import include, path
from rest_framework.routers import DefaultRouter

from analytics.views import StatsView

from .views import (
    AdminCategoryViewSet,
    AdminDishViewSet,
    AdminOrderListView,
    AdminOrderStatusView,
    AdminReviewApproveView,
    AdminReviewListView,
)

router = DefaultRouter()
router.register("categories", AdminCategoryViewSet, basename="admin-category")
router.register("dishes", AdminDishViewSet, basename="admin-dish")

urlpatterns = [
    path("", include(router.urls)),
    path("orders/", AdminOrderListView.as_view(), name="admin-orders"),
    path("orders/<int:pk>/status/", AdminOrderStatusView.as_view(), name="admin-order-status"),
    path("reviews/", AdminReviewListView.as_view(), name="admin-reviews"),
    path(
        "reviews/<int:pk>/approve/", AdminReviewApproveView.as_view(), name="admin-review-approve"
    ),
    path("stats/", StatsView.as_view(), name="admin-stats"),
]
