from django.urls import path

from .views import AdminReviewRejectView, DishReviewListView, ReviewCreateView

urlpatterns = [
    path("reviews/", ReviewCreateView.as_view(), name="review-create"),
    path("dishes/<int:pk>/reviews/", DishReviewListView.as_view(), name="dish-reviews"),
    # Модерация М1: адрес тот же, что у одобрения отзыва
    # (/api/admin/reviews/{id}/approve/), поэтому и объявлен здесь же —
    # префикс /api/ у приложения reviews. Путь полностью совпадает с
    # админским пространством имён, отдельного include не требуется.
    path(
        "admin/reviews/<int:pk>/reject/",
        AdminReviewRejectView.as_view(),
        name="admin-review-reject",
    ),
]
