from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .models import Review
from .serializers import ReviewCreateSerializer, ReviewSerializer


class ReviewCreateView(generics.CreateAPIView):
    serializer_class = ReviewCreateSerializer
    permission_classes = [IsAuthenticated]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        review = serializer.save()
        return Response(
            ReviewSerializer(review).data, status=status.HTTP_201_CREATED
        )


class DishReviewListView(generics.ListAPIView):
    serializer_class = ReviewSerializer
    permission_classes = [AllowAny]
    pagination_class = None

    def get_queryset(self):
        # Генератор схемы вызывает вьюху без параметров адреса, поэтому
        # self.kwargs["pk"] там отсутствует — отдаём пустой queryset.
        if getattr(self, "swagger_fake_view", False):
            return Review.objects.none()
        return Review.objects.filter(
            dish_id=self.kwargs["pk"], is_approved=True
        ).select_related("user", "dish", "order")
