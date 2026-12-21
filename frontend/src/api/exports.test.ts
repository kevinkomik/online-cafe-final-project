import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, API_BASE_URL } from './client'
import { exportUrl, fetchExport, saveBlob } from './exports'
import { tokenStore } from '../lib/storage'
import { server } from '../test/msw/server'

/**
 * Выгрузка файлов (Р4): проверяем адрес с фильтрами, заголовок авторизации,
 * имя файла из Content-Disposition и разбор ошибок доступа. HTTP подменяет MSW,
 * поэтому запрос реально проходит через authorizedFetch из src/api/client.ts —
 * вместе с подстановкой Bearer-токена.
 */

const CSV_DISPOSITION = 'attachment; filename="orders_2026-12-01_2026-12-21.csv"'

function csvResponse(body: string): HttpResponse<string> {
  return new HttpResponse(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': CSV_DISPOSITION,
    },
  })
}

describe('exportUrl', () => {
  it('собирает адрес без фильтров', () => {
    expect(exportUrl('orders', 'csv')).toBe(`${API_BASE_URL}/admin/export/orders.csv`)
  })

  it('добавляет фильтры в query-строку', () => {
    const url = exportUrl('orders', 'xlsx', {
      from: '2026-12-01',
      to: '2026-12-21',
      status: 'completed',
      search: 'Петров',
    })

    const query = new URLSearchParams(url.split('?')[1])
    expect(url.startsWith(`${API_BASE_URL}/admin/export/orders.xlsx?`)).toBe(true)
    expect(query.get('from')).toBe('2026-12-01')
    expect(query.get('to')).toBe('2026-12-21')
    expect(query.get('status')).toBe('completed')
    expect(query.get('search')).toBe('Петров')
  })

  it('пропускает пустые фильтры и не кладёт токен в адрес', () => {
    const url = exportUrl('dishes', 'csv', { search: '', category: 3 })

    expect(url).toBe(`${API_BASE_URL}/admin/export/dishes.csv?category=3`)
    expect(url).not.toContain('token')
  })
})

describe('fetchExport', () => {
  it('отправляет токен заголовком Authorization, а не в адресе', async () => {
    let seenAuth: string | null = null
    let seenUrl = ''
    server.use(
      http.get('*/api/admin/export/orders.csv', ({ request }) => {
        seenAuth = request.headers.get('authorization')
        seenUrl = request.url
        return csvResponse('№ заказа;Итого, ₽\r\n1;280.00\r\n')
      }),
    )
    tokenStore.setSession({ access: 'access-1' })

    await fetchExport('orders', 'csv')

    expect(seenAuth).toBe('Bearer access-1')
    expect(seenUrl).not.toContain('token=')
  })

  it('передаёт фильтры на сервер', async () => {
    let seenUrl = ''
    server.use(
      http.get('*/api/admin/export/orders.csv', ({ request }) => {
        seenUrl = request.url
        return csvResponse('№ заказа\r\n')
      }),
    )

    await fetchExport('orders', 'csv', { status: 'completed', from: '2026-12-01' })

    const query = new URLSearchParams(seenUrl.split('?')[1])
    expect(query.get('status')).toBe('completed')
    expect(query.get('from')).toBe('2026-12-01')
  })

  it('возвращает blob и имя файла из Content-Disposition', async () => {
    server.use(http.get('*/api/admin/export/orders.csv', () => csvResponse('данные')))
    tokenStore.setSession({ access: 'access-1' })

    const file = await fetchExport('orders', 'csv')

    expect(file.filename).toBe('orders_2026-12-01_2026-12-21.csv')
    expect(file.blob).toBeInstanceOf(Blob)
    await expect(file.blob.text()).resolves.toBe('данные')
  })

  it('подставляет запасное имя, если заголовка нет', async () => {
    server.use(
      http.get(
        '*/api/admin/export/dishes.xlsx',
        () =>
          new HttpResponse('x', {
            headers: {
              'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            },
          }),
      ),
    )

    const file = await fetchExport('dishes', 'xlsx')

    expect(file.filename).toBe('dishes.xlsx')
  })

  it('превращает 403 в ApiError с понятным сообщением', async () => {
    server.use(
      http.get('*/api/admin/export/orders.csv', () =>
        HttpResponse.json({ detail: 'Доступ только для администратора.' }, { status: 403 }),
      ),
    )

    const request = fetchExport('orders', 'csv')

    await expect(request).rejects.toThrowError(ApiError)
    await expect(request).rejects.toThrowError('Доступ только для администратора.')
  })

  it('при 401 обновляет access-токен и повторяет выгрузку', async () => {
    let calls = 0
    server.use(
      http.post('*/api/auth/refresh/', () => HttpResponse.json({ access: 'fresh-access' })),
      http.get('*/api/admin/export/orders.csv', ({ request }) => {
        calls += 1
        if (request.headers.get('authorization') !== 'Bearer fresh-access') {
          return HttpResponse.json({ detail: 'Токен истёк' }, { status: 401 })
        }
        return csvResponse('данные')
      }),
    )
    tokenStore.setSession({ access: 'stale-access', refresh: 'refresh-1' })

    const file = await fetchExport('orders', 'csv')

    expect(calls).toBe(2)
    expect(file.filename).toBe('orders_2026-12-01_2026-12-21.csv')
    expect(tokenStore.getAccess()).toBe('fresh-access')
  })
})

describe('saveBlob', () => {
  it('отдаёт файл ссылкой с нужным именем и освобождает объектный URL', async () => {
    // jsdom не реализует объектные URL — подменяем их, чтобы проверить наш код
    const createObjectURL = vi.fn(() => 'blob:cafe')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })

    const clicked: HTMLAnchorElement[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this)
    })

    saveBlob(new Blob(['данные']), 'orders.csv')

    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(clicked).toHaveLength(1)
    const link = clicked.at(0)
    expect(link?.download).toBe('orders.csv')
    expect(link?.getAttribute('href')).toBe('blob:cafe')
    // Ссылка отзывается следующим тиком, чтобы браузер успел начать скачивание
    expect(revokeObjectURL).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:cafe'))

    vi.unstubAllGlobals()
  })
})
