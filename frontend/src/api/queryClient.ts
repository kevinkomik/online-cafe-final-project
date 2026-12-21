import { QueryClient } from '@tanstack/react-query'

/**
 * Единственный QueryClient приложения (Ф4).
 *
 * retry: false — осознанно: ошибки должны показываться сразу и одинаково
 * в приложении и в тестах (в тестах ретраи ломают ожидание waitFor).
 * Данные меню/заказов всё равно перезапрашиваются при инвалидации кэша.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: false,
    },
  },
})
