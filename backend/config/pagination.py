"""Пагинация списков API.

Требование Б5: каталог отдаётся постранично **на сервере**. Без этого браузер
получал бы все блюда сразу, а «страницы» на клиенте были бы только видимостью:
при росте каталога страница грузилась бы всё дольше.

Класс отдельный, а не общий DEFAULT_PAGINATION_CLASS: постранично нужен
именно каталог. Списки заказов и отзывов отдаются целиком намеренно —
их фильтрует и сортирует клиент, а размер ограничен самим сценарием.
"""

from rest_framework.pagination import PageNumberPagination


class DishPagination(PageNumberPagination):
    """Постраничный вывод каталога блюд."""

    # Размер страницы совпадает с DEFAULT_PAGE_SIZE на фронтенде (см.
    # frontend/src/lib/menuFilters.ts) — иначе подпись «1–12 из 29»
    # разошлась бы с реальным числом карточек.
    page_size = 12
    page_size_query_param = "page_size"
    max_page_size = 60

    def get_page_size(self, request):
        """Размер страницы можно увеличить параметром, но не больше max_page_size."""
        return super().get_page_size(request)
