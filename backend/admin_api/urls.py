from django.urls import include, path
from rest_framework.routers import DefaultRouter

from analytics.views import StatsView

from .export_views import (
    ExportDishesCsvView,
    ExportDishesXlsxView,
    ExportOrdersCsvView,
    ExportOrdersPdfView,
    ExportOrdersXlsxView,
    ExportStatsCsvView,
    ExportStatsPdfView,
    ExportStatsXlsxView,
)
from .views import (
    AdminCategoryViewSet,
    AdminDishViewSet,
    AdminOrderListView,
    AdminOrderStatusView,
    AdminPromoCodeViewSet,
    AdminReviewApproveView,
    AdminReviewListView,
)

router = DefaultRouter()
router.register("categories", AdminCategoryViewSet, basename="admin-category")
router.register("dishes", AdminDishViewSet, basename="admin-dish")
router.register("promo-codes", AdminPromoCodeViewSet, basename="admin-promo-code")

urlpatterns = [
    path("", include(router.urls)),
    path("orders/", AdminOrderListView.as_view(), name="admin-orders"),
    path("orders/<int:pk>/status/", AdminOrderStatusView.as_view(), name="admin-order-status"),
    path("reviews/", AdminReviewListView.as_view(), name="admin-reviews"),
    path(
        "reviews/<int:pk>/approve/", AdminReviewApproveView.as_view(), name="admin-review-approve"
    ),
    path("stats/", StatsView.as_view(), name="admin-stats"),
    # Выгрузки (Р4). Расширение в адресе — это формат файла, а не «версия API»:
    # так ссылку видно в DevTools и легко проверить руками.
    path("export/orders.csv", ExportOrdersCsvView.as_view(), name="admin-export-orders-csv"),
    path("export/orders.xlsx", ExportOrdersXlsxView.as_view(), name="admin-export-orders-xlsx"),
    path("export/orders.pdf", ExportOrdersPdfView.as_view(), name="admin-export-orders-pdf"),
    path("export/dishes.csv", ExportDishesCsvView.as_view(), name="admin-export-dishes-csv"),
    path("export/dishes.xlsx", ExportDishesXlsxView.as_view(), name="admin-export-dishes-xlsx"),
    path("export/stats.xlsx", ExportStatsXlsxView.as_view(), name="admin-export-stats-xlsx"),
    path("export/stats.csv", ExportStatsCsvView.as_view(), name="admin-export-stats-csv"),
    path("export/stats.pdf", ExportStatsPdfView.as_view(), name="admin-export-stats-pdf"),
]
