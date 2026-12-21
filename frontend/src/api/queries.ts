import { queryOptions } from '@tanstack/react-query'
import { adminApi, authApi, menuApi, ordersApi } from './client'
import type {
  AdminOrderFilters,
  AdminReviewFilters,
  StatsFilters,
} from './client'
import type { DishFilters } from './types'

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
