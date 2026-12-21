from django.urls import path

from .views import DishReviewListView, ReviewCreateView

urlpatterns = [
    path("reviews/", ReviewCreateView.as_view(), name="review-create"),
    path("dishes/<int:pk>/reviews/", DishReviewListView.as_view(), name="dish-reviews"),
]
