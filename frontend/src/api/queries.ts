import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'
import {
  adminApi,
  authApi,
  favoritesApi,
  menuApi,
  notificationsApi,
  ordersApi,
} from './client'
import type {
  AdminOrderFilters,
  AdminReviewFilters,
  StatsFilters,
} from './client'
import type { DishFilters, Page, Review } from './types'

/**
 * Ключи запросов и queryOptions (Ф4).
 *
 * Ключи собраны в фабрики, чтобы инвалидация после мутаций была точной:
 * `menuKeys.dishes()` инвалидирует все варианты фильтров сразу, а
 * `menuKeys.dish(id)` — только одну карточку.
 */

export const authKeys = {
  all: ['auth'] as const,
  me: () => [...authKeys.all, 'me'] as const,
}

export const menuKeys = {
  all: ['menu'] as const,
  categories: () => [...menuKeys.all, 'categories'] as const,
  dishes: (filters: DishFilters) => [...menuKeys.all, 'dishes', filters] as const,
  dishesPage: (filters: DishFilters) => [...menuKeys.all, 'dishes-page', filters] as const,
  dish: (id: number) => [...menuKeys.all, 'dish', id] as const,
  dishReviews: (id: number) => [...menuKeys.all, 'dish', id, 'reviews'] as const,
}

export const orderKeys = {
  all: ['orders'] as const,
  my: () => [...orderKeys.all, 'my'] as const,
  detail: (id: number) => [...orderKeys.all, 'detail', id] as const,
}

export const adminKeys = {
  all: ['admin'] as const,
  stats: (filters: StatsFilters) => [...adminKeys.all, 'stats', filters] as const,
  categories: () => [...adminKeys.all, 'categories'] as const,
  dishes: () => [...adminKeys.all, 'dishes'] as const,
  orders: (filters: AdminOrderFilters) => [...adminKeys.all, 'orders', filters] as const,
  reviews: (filters: AdminReviewFilters) => [...adminKeys.all, 'reviews', filters] as const,
}

/**
 * Избранное (М3).
 *
 * `.all` — общий префикс: по нему инвалидируется сразу весь модуль избранного
 * (после мутации достаточно invalidateQueries({ queryKey: favoriteKeys.all })).
 */
export const favoriteKeys = {
  all: ['favorites'] as const,
  list: () => [...favoriteKeys.all, 'list'] as const,
}

/**
 * Уведомления (М3).
 *
 * Список и счётчик лежат под общим префиксом `['notifications']`: «прочитать
 * всё» и «прочитать одно» инвалидируют его целиком, поэтому счётчик в шапке
 * обновляется сам, без ручной синхронизации двух записей кэша.
 */
export const notificationKeys = {
  all: ['notifications'] as const,
  list: () => [...notificationKeys.all, 'list'] as const,
  unreadCount: () => [...notificationKeys.all, 'unread-count'] as const,
}

export const authQueries = {
  me: () =>
    queryOptions({
      queryKey: authKeys.me(),
      queryFn: () => authApi.me(),
      staleTime: 5 * 60_000,
    }),
}

export const menuQueries = {
  categories: () =>
    queryOptions({
      queryKey: menuKeys.categories(),
      queryFn: () => menuApi.categories(),
    }),
  /** Полный список блюд — для блока «Блюдо дня» (не зависит от фильтров). */
  dishes: (filters: DishFilters = {}) =>
    queryOptions({
      queryKey: menuKeys.dishes(filters),
      queryFn: () => menuApi.dishes(filters),
    }),
  /** Постраничный вариант каталога: нужен общий count для пагинации. */
  dishesPage: (filters: DishFilters) =>
    queryOptions({
      queryKey: menuKeys.dishesPage(filters),
      queryFn: () => menuApi.dishesPage(filters),
    }),
  dish: (id: number) =>
    queryOptions({
      queryKey: menuKeys.dish(id),
      queryFn: () => menuApi.dish(id),
    }),
  dishReviews: (id: number) =>
    queryOptions({
      queryKey: menuKeys.dishReviews(id),
      queryFn: () => menuApi.dishReviews(id),
    }),

  /**
   * Постраничный список отзывов блюда (модуль М1, «Показать ещё»).
   *
   * Ключ отдельный от `dishReviews`: тот отдаёт весь список сразу и нужен
   * для средней оценки, а здесь важна последовательность страниц. Общий
   * ключ заставил бы оба запроса затирать данные друг друга.
   */
  dishReviewsInfinite: (id: number) =>
    infiniteQueryOptions({
      queryKey: [...menuKeys.dishReviews(id), 'infinite'],
      queryFn: ({ pageParam }) => menuApi.dishReviewsPage(id, pageParam),
      initialPageParam: 1,
      getNextPageParam: (lastPage: Page<Review>, allPages: Page<Review>[]) => {
        // `Page` не хранит адрес следующей страницы, поэтому «есть ли ещё»
        // считаем по числам: сколько всего отзывов сказал сервер и сколько
        // уже загружено. Так же работает и случай, когда пагинация выключена.
        const loaded = allPages.reduce((sum, page) => sum + page.items.length, 0)
        return lastPage.paginated && loaded < lastPage.count ? allPages.length + 1 : undefined
      },
    }),
}

export const orderQueries = {
  my: () =>
    queryOptions({
      queryKey: orderKeys.my(),
      queryFn: () => ordersApi.my(),
    }),
  detail: (id: number) =>
    queryOptions({
      queryKey: orderKeys.detail(id),
      queryFn: () => ordersApi.detail(id),
    }),
}

/**
 * Избранное (М3).
 *
 * Отдельного «признака избранного» у Dish в API нет, поэтому единственный
 * источник правды — этот список: карточка и страница блюда считают отметку как
 * наличие своего id в данных запроса. Оптимистичное обновление (см.
 * favoriteMutations.toggle) правит ровно эту запись кэша, поэтому отметка
 * меняется сразу и на всех экранах.
 */
export const favoriteQueries = {
  list: () =>
    queryOptions({
      queryKey: favoriteKeys.list(),
      queryFn: () => favoritesApi.list(),
    }),
}

/**
 * Уведомления (М3).
 *
 * У счётчика непрочитанных свой ключ и свой (дешёвый) адрес: шапка опрашивает
 * его каждые 30 секунд, и подмешивать сюда список уведомлений нельзя — тогда
 * каждый тик тянул бы всю ленту.
 */
export const notificationQueries = {
  list: () =>
    queryOptions({
      queryKey: notificationKeys.list(),
      queryFn: () => notificationsApi.list(),
    }),
  unreadCount: () =>
    queryOptions({
      queryKey: notificationKeys.unreadCount(),
      queryFn: () => notificationsApi.unreadCount(),
    }),
}

export const adminQueries = {
  stats: (filters: StatsFilters) =>
    queryOptions({
      queryKey: adminKeys.stats(filters),
      queryFn: () => adminApi.stats(filters),
    }),
  categories: () =>
    queryOptions({
      queryKey: adminKeys.categories(),
      queryFn: () => adminApi.categories(),
    }),
  dishes: () =>
    queryOptions({
      queryKey: adminKeys.dishes(),
      queryFn: () => adminApi.dishes(),
    }),
  orders: (filters: AdminOrderFilters) =>
    queryOptions({
      queryKey: adminKeys.orders(filters),
      queryFn: () => adminApi.orders(filters),
    }),
  reviews: (filters: AdminReviewFilters) =>
    queryOptions({
      queryKey: adminKeys.reviews(filters),
      queryFn: () => adminApi.reviews(filters),
    }),
}
