import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { asList, authApi, extractErrorMessage, extractFieldErrors, ordersApi } from './client'
import { tokenStore } from '../lib/storage'
import { server } from '../test/msw/server'
import { ACCESS_TOKEN, CLIENT_USER } from '../test/msw/handlers'

/**
 * Разбор ошибок DRF и реальные запросы через openapi-fetch: HTTP подменяется MSW
 * (src/test/msw/), поэтому в тестах работает и подстановка токена — apiFetch и
 * обновление access-токена живут в src/api/client.ts.
 */

describe('extractErrorMessage', () => {
  it('возвращает строковый ответ как есть', () => {
    expect(extractErrorMessage({ response: { data: 'Сервер перегружен' } })).toBe('Сервер перегружен')
  })

  it('достаёт detail и message', () => {
    expect(extractErrorMessage({ response: { data: { detail: 'Не найдено' } } })).toBe('Не найдено')
    expect(extractErrorMessage({ response: { data: { message: 'Ошибка валидации' } } })).toBe('Ошибка валидации')
  })

  it('достаёт первый элемент non_field_errors', () => {
    expect(
      extractErrorMessage({ response: { data: { non_field_errors: ['Неверный email или пароль'] } } }),
    ).toBe('Неверный email или пароль')
  })

  it('достаёт первое поле из ответа DRF', () => {
    expect(extractErrorMessage({ response: { data: { email: ['Введите корректный email'] } } })).toBe(
      'Введите корректный email',
    )
  })

  it('объясняет сетевую ошибку по-русски', () => {
    expect(extractErrorMessage({ message: 'Network Error' })).toBe(
      'Сервер недоступен. Проверьте соединение и попробуйте снова.',
    )
  })

  it('возвращает fallback, если разобрать нечего', () => {
    expect(extractErrorMessage(null)).toBe('Что-то пошло не так. Попробуйте ещё раз.')
    expect(extractErrorMessage({ response: { data: {} } }, 'Своё сообщение')).toBe('Своё сообщение')
    expect(extractErrorMessage({}, 'Своё сообщение')).toBe('Своё сообщение')
  })
})

describe('extractFieldErrors', () => {
  it('раскладывает ошибки DRF по полям', () => {
    const result = extractFieldErrors({
      response: {
        data: {
          email: ['Уже занят'],
          password: 'Слишком простой',
          detail: 'Ошибка',
          non_field_errors: ['Что-то не так'],
        },
      },
    })
    expect(result).toEqual({ email: 'Уже занят', password: 'Слишком простой' })
  })

  it('возвращает пустой объект для нерелевантного ответа', () => {
    expect(extractFieldErrors(null)).toEqual({})
    expect(extractFieldErrors({ response: { data: 'текст' } })).toEqual({})
    expect(extractFieldErrors({ response: { data: [1, 2] } })).toEqual({})
  })
})

describe('asList', () => {
  it('понимает массив, пагинацию DRF и пустые ответы', () => {
    expect(asList([{ id: 1 }])).toEqual([{ id: 1 }])
    expect(asList({ count: 1, results: [{ id: 1 }] })).toEqual([{ id: 1 }])
    expect(asList({ count: 0 })).toEqual([])
    expect(asList(null)).toEqual([])
    expect(asList(undefined)).toEqual([])
  })
})

describe('запросы через openapi-fetch + MSW', () => {
  it('authApi.login возвращает данные заглушки', async () => {
    const data = await authApi.login({ email: 'client@cafe.ru', password: 'client12345' })
    expect(data.access).toBe(ACCESS_TOKEN)
    expect(data.user).toEqual(CLIENT_USER)
  })

  it('подставляет Bearer-токен из localStorage', async () => {
    let seenAuth: string | null = null
    server.use(
      http.get('*/api/orders/my/', ({ request }) => {
        seenAuth = request.headers.get('authorization')
        return HttpResponse.json([])
      }),
    )
    tokenStore.setSession({ access: 'access-1' })

    await ordersApi.my()

    expect(seenAuth).toBe('Bearer access-1')
  })

  it('при 401 обновляет access-токен и повторяет исходный запрос', async () => {
    let orderCalls = 0
    server.use(
      http.post('*/api/auth/refresh/', () => HttpResponse.json({ access: 'fresh-access' })),
      http.get('*/api/orders/my/', ({ request }) => {
        orderCalls += 1
        if (request.headers.get('authorization') !== 'Bearer fresh-access') {
          return HttpResponse.json({ detail: 'Токен истёк' }, { status: 401 })
        }
        return HttpResponse.json([{ id: 5, status: 'cooking' }])
      }),
    )
    tokenStore.setSession({ access: 'stale-access', refresh: 'refresh-1' })

    const orders = await ordersApi.my()

    expect(orderCalls).toBe(2)
    expect(orders).toEqual([{ id: 5, status: 'cooking' }])
    expect(tokenStore.getAccess()).toBe('fresh-access')
    expect(tokenStore.getRefresh()).toBe('refresh-1')
  })
})
