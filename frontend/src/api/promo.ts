/**
 * Промокоды (модуль М2).
 *
 * Вынесено отдельным модулем, а не в общий `client.ts`: промокоды —
 * самостоятельная функция, и держать их рядом с корзиной и заказами
 * значит увеличивать и без того большой файл.
 *
 * Скидку здесь никто не считает. Клиент отправляет код и сумму, сервер
 * отвечает суммой скидки. Если считать на клиенте, скидку можно подделать
 * прямым запросом в обход интерфейса.
 */

import { API_BASE_URL, authorizedFetch } from './client'

/** Ответ проверки промокода. */
export type PromoCheckResult =
  | {
      valid: true
      code: string
      discount_percent: number
      /** Скидка в рублях, строкой — как все деньги в API. */
      discount: string
      /** Итог к оплате после скидки. */
      total_after: string
    }
  | {
      valid: false
      /** Причина отказа по-русски, готовая к показу. */
      reason: string
    }

/** Промокод в списке персонала. */
export interface AdminPromoCode {
  id: number
  code: string
  discount_percent: number
  valid_from: string | null
  valid_until: string | null
  max_uses: number | null
  used_count: number
  min_amount: string
  is_active: boolean
  /** Сколько использований осталось; null — без ограничения. */
  uses_left: number | null
  /** Почему промокод сейчас не действует; пусто — действует. */
  status_reason: string
}

/** Данные формы создания и правки промокода. */
export interface PromoCodeInput {
  code: string
  discount_percent: number
  valid_from?: string | null
  valid_until?: string | null
  max_uses?: number | null
  min_amount?: string
  is_active?: boolean
}

async function readJson<T>(response: Response): Promise<T> {
  const data: unknown = await response.json()
  return data as T
}

export const promoApi = {
  /**
   * Проверить код на сумму корзины.
   *
   * Отказ приходит как обычный ответ 200 с `valid: false` и причиной:
   * неверный промокод — это не ошибка сервера, а нормальный результат
   * проверки, и показывать его надо как подсказку, а не как сбой.
   */
  check: async (code: string, amount: number): Promise<PromoCheckResult> => {
    const response = await authorizedFetch(
      new Request(`${API_BASE_URL}/promo/check/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, amount: amount.toFixed(2) }),
      }),
    )
    if (!response.ok) {
      throw new Error('Не удалось проверить промокод. Попробуйте ещё раз.')
    }
    return readJson<PromoCheckResult>(response)
  },

  list: async (): Promise<AdminPromoCode[]> => {
    const response = await authorizedFetch(
      new Request(`${API_BASE_URL}/admin/promo-codes/`),
    )
    if (!response.ok) throw new Error('Не удалось загрузить промокоды')
    const data = await readJson<AdminPromoCode[] | { results: AdminPromoCode[] }>(response)
    return Array.isArray(data) ? data : (data.results ?? [])
  },

  create: async (input: PromoCodeInput): Promise<AdminPromoCode> => {
    const response = await authorizedFetch(
      new Request(`${API_BASE_URL}/admin/promo-codes/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    )
    if (!response.ok) throw new Error('Не удалось создать промокод')
    return readJson<AdminPromoCode>(response)
  },

  update: async (id: number, input: Partial<PromoCodeInput>): Promise<AdminPromoCode> => {
    const response = await authorizedFetch(
      new Request(`${API_BASE_URL}/admin/promo-codes/${id}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    )
    if (!response.ok) throw new Error('Не удалось изменить промокод')
    return readJson<AdminPromoCode>(response)
  },

  remove: async (id: number): Promise<void> => {
    const response = await authorizedFetch(
      new Request(`${API_BASE_URL}/admin/promo-codes/${id}/`, { method: 'DELETE' }),
    )
    if (!response.ok) throw new Error('Не удалось удалить промокод')
  },
}
