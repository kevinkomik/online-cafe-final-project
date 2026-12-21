import { mutationOptions } from '@tanstack/react-query'
import type { QueryKey, UseMutationOptions } from '@tanstack/react-query'
import { adminApi, favoritesApi, notificationsApi, ordersApi, reviewsApi } from './client'
import { queryClient } from './queryClient'
import { adminKeys, favoriteKeys, menuKeys, notificationKeys, orderKeys } from './queries'
import type {
  CategoryWrite,
  Dish,
  FavoriteDish,
  OrderCreateRequest,
  Review,
  ReviewCreateRequest,
} from './types'

/**
 * Мутации приложения (Ф4).
 *
 * После каждой мутации кэш инвалидируется — список и детальная страница
 * перезапрашиваются. Там, где это уместно (наличие блюда, модерация отзыва),
 * добавлено оптимистичное обновление с откатом при ошибке.
 */

function invalidateKeys(...keys: QueryKey[]): void {
  keys.forEach((queryKey) => {
    void queryClient.invalidateQueries({ queryKey })
  })
}

/** Колбэки, которые страница вправе добавить к готовой мутации. */
type PageMutationCallbacks<TData, TError, TVariables, TOnMutateResult> = Pick<
  UseMutationOptions<TData, TError, TVariables, TOnMutateResult>,
  'onSuccess' | 'onError'
>

/**
 * Соединяет опции мутации со страничными колбэками, не теряя служебные.
 *
 * Почему это нужно. `useMutation` не объединяет одноимённые колбэки: если
 * развернуть `{ ...adminMutations.createDish(), onSuccess: ... }`, то второй
 * `onSuccess` молча заменит первый. Именно так и возникал баг «список не
 * обновляется после сохранения»: страница перекрывала `onSuccess`, который
 * вызывает `invalidateKeys`, кэш не инвалидировался, `useQuery` не делал
 * повторный запрос — и новое блюдо появлялось только после перезагрузки.
 *
 * Здесь базовый колбэк вызывается первым (инвалидация и откат оптимистичного
 * обновления), затем колбэк страницы (тосты, закрытие модалки). `onMutate` и
 * `onSettled` остаются из `base` — их страница не перекрывает, а именно на них
 * держатся оптимистичное обновление и откат кэша.
 */
export function withPageCallbacks<TData, TError, TVariables, TOnMutateResult>(
  base: UseMutationOptions<TData, TError, TVariables, TOnMutateResult>,
  page: PageMutationCallbacks<TData, TError, TVariables, TOnMutateResult>,
): UseMutationOptions<TData, TError, TVariables, TOnMutateResult> {
  return {
    ...base,
    onSuccess: async (data, variables, onMutateResult, context) => {
      await base.onSuccess?.(data, variables, onMutateResult, context)
      await page.onSuccess?.(data, variables, onMutateResult, context)
    },
    onError: async (error, variables, onMutateResult, context) => {
      await base.onError?.(error, variables, onMutateResult, context)
      await page.onError?.(error, variables, onMutateResult, context)
    },
  }
}

export interface DishAvailabilityVariables {
  id: number
  isAvailable: boolean
}

export interface ReviewApprovalVariables {
  id: number
  isApproved: boolean
}

/** Что переключает кнопка «Отклонить» (модуль М1). */
export interface ReviewRejectVariables {
  id: number
  isRejected: boolean
}

/** Что переключает кнопка «В избранное»: блюдо и целевое состояние. */
export interface FavoriteToggleVariables {
  dish: FavoriteDish
  /** true — добавить в избранное, false — убрать из него. */
  next: boolean
}

export const orderMutations = {
  create: () =>
    mutationOptions({
      mutationKey: [...orderKeys.all, 'create'],
      mutationFn: (payload: OrderCreateRequest) => ordersApi.create(payload),
      onSuccess: () => invalidateKeys(orderKeys.all),
    }),
  cancel: () =>
    mutationOptions({
      mutationKey: [...orderKeys.all, 'cancel'],
      mutationFn: (id: number) => ordersApi.cancel(id),
      onSuccess: () => invalidateKeys(orderKeys.all),
    }),
}

export const reviewMutations = {
  create: () =>
    mutationOptions({
      mutationKey: ['reviews', 'create'],
      mutationFn: (payload: ReviewCreateRequest) => reviewsApi.create(payload),
      onSuccess: () => invalidateKeys(menuKeys.all),
    }),
}

/**
 * Избранное (М3).
 *
 * Требование модуля: отметка меняется сразу, а при ошибке сервера возвращается
 * обратно и показывается сообщение. Поэтому здесь то же устройство, что у
 * toggleDishAvailability: onMutate правит кэш списка избранного, onError
 * возвращает снимок, onSettled сверяется с сервером. Сообщение показывает
 * страница — через withPageCallbacks (см. ниже), а не перекрытием onSuccess.
 *
 * Одна мутация обслуживает и карточку, и страницу блюда, и страницу избранного:
 * список блюд в API отдаёт признак «в избранном» только этим списком, поэтому
 * и добавлять, и убирать нужно в одном месте.
 */
export const favoriteMutations = {
  toggle: () =>
    mutationOptions({
      mutationKey: [...favoriteKeys.all, 'toggle'],
      mutationFn: ({ dish, next }: FavoriteToggleVariables): Promise<unknown> =>
        next ? favoritesApi.add(dish.id) : favoritesApi.remove(dish.id),
      onMutate: async ({ dish, next }: FavoriteToggleVariables) => {
        // Отменяем уже начатый запрос списка: иначе его ответ перезапишет
        // оптимистичное изменение, и отметка «мигнёт» обратно.
        await queryClient.cancelQueries({ queryKey: favoriteKeys.all })
        const previous = queryClient.getQueryData<FavoriteDish[]>(favoriteKeys.list())
        queryClient.setQueryData<FavoriteDish[]>(favoriteKeys.list(), (current) => {
          const list = current ?? []
          if (!next) return list.filter((item) => item.id !== dish.id)
          // Повторное нажатие до ответа сервера не должно добавлять дубль.
          if (list.some((item) => item.id === dish.id)) return list
          return [dish, ...list]
        })
        // Снимок уходит в контекст мутации: на нём держится откат.
        return { previous }
      },
      onError: (_error, _variables, context) => {
        // Возвращаем ровно то, что было до нажатия (в том числе undefined,
        // если список ещё ни разу не загрузился).
        if (context) queryClient.setQueryData(favoriteKeys.list(), context.previous)
      },
      onSettled: () => invalidateKeys(favoriteKeys.all),
    }),
}

/**
 * Уведомления (М3).
 *
 * Инвалидация идёт по общему префиксу ['notifications'], поэтому после отметки
 * «прочитано» обновляются и лента, и счётчик в шапке. Отдельно синхронизировать
 * их не нужно — они живут под одним префиксом (см. notificationKeys).
 */
export const notificationMutations = {
  readOne: () =>
    mutationOptions({
      mutationKey: [...notificationKeys.all, 'read'],
      mutationFn: (id: number) => notificationsApi.read(id),
      onSuccess: () => invalidateKeys(notificationKeys.all),
    }),
  readAll: () =>
    mutationOptions({
      mutationKey: [...notificationKeys.all, 'read-all'],
      mutationFn: () => notificationsApi.readAll(),
      onSuccess: () => invalidateKeys(notificationKeys.all),
    }),
}

export const adminMutations = {
  createCategory: () =>
    mutationOptions({
      mutationKey: [...adminKeys.all, 'categories', 'create'],
      mutationFn: (payload: CategoryWrite) => adminApi.createCategory(payload),
      onSuccess: () => invalidateKeys(adminKeys.categories(), menuKeys.categories()),
    }),
  updateCategory: () =>
    mutationOptions({
      mutationKey: [...adminKeys.all, 'categories', 'update'],
      mutationFn: ({ id, payload }: { id: number; payload: CategoryWrite }) =>
        adminApi.updateCategory(id, payload),
      onSuccess: () => invalidateKeys(adminKeys.categories(), menuKeys.categories()),
    }),
  deleteCategory: () =>
    mutationOptions({
      mutationKey: [...adminKeys.all, 'categories', 'delete'],
      mutationFn: (id: number) => adminApi.deleteCategory(id),
      onSuccess: () => invalidateKeys(adminKeys.categories(), menuKeys.categories()),
    }),

  createDish: () =>
    mutationOptions({
      mutationKey: [...adminKeys.all, 'dishes', 'create'],
      mutationFn: (formData: FormData) => adminApi.createDish(formData),
      onSuccess: () => invalidateKeys(adminKeys.dishes(), menuKeys.all),
    }),
  updateDish: () =>
    mutationOptions({
      mutationKey: [...adminKeys.all, 'dishes', 'update'],
      mutationFn: ({ id, formData }: { id: number; formData: FormData }) =>
        adminApi.updateDish(id, formData),
      onSuccess: () => invalidateKeys(adminKeys.dishes(), menuKeys.all),
    }),
  deleteDish: () =>
    mutationOptions({
      mutationKey: [...adminKeys.all, 'dishes', 'delete'],
      mutationFn: (id: number) => adminApi.deleteDish(id),
      onSuccess: () => invalidateKeys(adminKeys.dishes(), menuKeys.all),
    }),

  /** Наличие блюда: оптимистично переключаем свитч, потом сверяемся с сервером. */
  toggleDishAvailability: () =>
    mutationOptions({
      mutationKey: [...adminKeys.all, 'dishes', 'toggle'],
      mutationFn: ({ id, isAvailable }: DishAvailabilityVariables) => {
        const formData = new FormData()
        formData.append('is_available', isAvailable ? 'true' : 'false')
        return adminApi.updateDish(id, formData)
      },
      onMutate: async ({ id, isAvailable }: DishAvailabilityVariables) => {
        await queryClient.cancelQueries({ queryKey: adminKeys.dishes() })
        const previous = queryClient.getQueryData<Dish[]>(adminKeys.dishes())
        queryClient.setQueryData<Dish[]>(adminKeys.dishes(), (current) =>
          current?.map((dish) => (dish.id === id ? { ...dish, is_available: isAvailable } : dish)),
        )
        return { previous }
      },
      onError: (_error, _variables, context) => {
        if (context?.previous) queryClient.setQueryData(adminKeys.dishes(), context.previous)
      },
      onSettled: () => invalidateKeys(adminKeys.dishes(), menuKeys.all),
    }),

  updateOrderStatus: () =>
    mutationOptions({
      mutationKey: [...adminKeys.all, 'orders', 'status'],
      mutationFn: ({ id, status }: { id: number; status: string }) =>
        adminApi.updateOrderStatus(id, status),
      onSuccess: () => invalidateKeys(adminKeys.all, orderKeys.all),
    }),

  /** Модерация отзыва: оптимистично меняем флаг, при ошибке возвращаем кэш. */
  approveReview: () =>
    mutationOptions({
      mutationKey: [...adminKeys.all, 'reviews', 'approve'],
      mutationFn: ({ id, isApproved }: ReviewApprovalVariables) =>
        adminApi.approveReview(id, isApproved),
      onMutate: async ({ id, isApproved }: ReviewApprovalVariables) => {
        const reviewsKey: QueryKey = [...adminKeys.all, 'reviews']
        await queryClient.cancelQueries({ queryKey: reviewsKey })
        const snapshots = queryClient.getQueriesData<Review[]>({ queryKey: reviewsKey })
        queryClient.setQueriesData<Review[]>({ queryKey: reviewsKey }, (current) =>
          current?.map((review) =>
            review.id === id ? { ...review, is_approved: isApproved } : review,
          ),
        )
        return { snapshots }
      },
      onError: (_error, _variables, context) => {
        context?.snapshots.forEach(([key, data]) => queryClient.setQueryData(key, data))
      },
      onSettled: () => invalidateKeys([...adminKeys.all, 'reviews'], menuKeys.all),
    }),

  /**
   * Отклонить отзыв (модуль М1).
   *
   * Так же, как одобрение: сначала правим кэш, потом сверяемся с сервером.
   * Требование «отзыв исчезает из списка сразу» выполняется именно так —
   * без ожидания ответа, но с откатом, если сервер отказал.
   */
  rejectReview: () =>
    mutationOptions({
      mutationKey: [...adminKeys.all, 'reviews', 'reject'],
      mutationFn: ({ id, isRejected }: ReviewRejectVariables) =>
        adminApi.rejectReview(id, isRejected),
      onMutate: async ({ id, isRejected }: ReviewRejectVariables) => {
        const reviewsKey: QueryKey = [...adminKeys.all, 'reviews']
        await queryClient.cancelQueries({ queryKey: reviewsKey })
        const snapshots = queryClient.getQueriesData<Review[]>({ queryKey: reviewsKey })
        queryClient.setQueriesData<Review[]>({ queryKey: reviewsKey }, (current) =>
          current?.map((review) =>
            review.id === id
              ? // Отклонённый отзыв снимается с публикации: держать is_approved
                // включённым значило бы оставить его на сайте.
                { ...review, is_rejected: isRejected, is_approved: isRejected ? false : review.is_approved }
              : review,
          ),
        )
        return { snapshots }
      },
      onError: (_error, _variables, context) => {
        context?.snapshots.forEach(([key, data]) => queryClient.setQueryData(key, data))
      },
      onSettled: () => invalidateKeys([...adminKeys.all, 'reviews'], menuKeys.all),
    }),
}
