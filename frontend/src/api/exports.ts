import { ApiError, API_BASE_URL, authorizedFetch, extractErrorMessage } from './client'

/**
 * Выгрузка отчётов (Р4).
 *
 * Почему здесь нет TanStack Query. `useQuery` описывает данные интерфейса:
 * он кеширует ответ, повторяет запрос при монтировании и при возврате фокуса.
 * Для файла это вредно — ответ бинарный, кешировать его незачем, а «запрос
 * сам по себе» означал бы, что файл скачивается без нажатия кнопки (и,
 * например, повторно после каждого переключения вкладки). Поэтому выгрузка —
 * обычная функция, которую вызывает обработчик нажатия.
 *
 * Токен уходит заголовком `Authorization: Bearer …` (через authorizedFetch —
 * он же обновляет протухший access-токен), а не параметром адреса: query-строка
 * попадает в логи сервера, в историю браузера и в заголовок Referer, то есть
 * файл с персональными данными клиентов перестал бы быть защищённым.
 */

export type ExportFormat = 'csv' | 'xlsx' | 'pdf'
export type ExportReport = 'orders' | 'dishes' | 'stats'

/** Фильтры выгрузки совпадают с фильтрами соответствующего списка в API. */
export interface ExportFilters {
  from?: string
  to?: string
  status?: string
  delivery_type?: string
  category?: number | string
  available?: string
  search?: string
}

export interface ExportFile {
  blob: Blob
  filename: string
}

/** Адрес выгрузки: /api/admin/export/<отчёт>.<формат>?<фильтры>. */
export function exportUrl(
  report: ExportReport,
  format: ExportFormat,
  filters: ExportFilters = {},
): string {
  const params = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    params.set(key, String(value))
  })
  const query = params.toString()
  return `${API_BASE_URL}/admin/export/${report}.${format}${query ? `?${query}` : ''}`
}

/** Имя файла из Content-Disposition; если сервер его не прислал — запасное. */
function filenameFrom(response: Response, report: ExportReport, format: ExportFormat): string {
  const disposition = response.headers.get('content-disposition') ?? ''
  const match = /filename="?([^";]+)"?/.exec(disposition)
  return match?.[1] ?? `${report}.${format}`
}

/** Тело ошибки: у DRF это JSON, но при сбое прокси может прийти и текст. */
async function readError(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('json')) return response.statusText
  try {
    return await response.json()
  } catch {
    return null
  }
}

/** Забирает файл выгрузки с токеном. Ошибку отдаёт как ApiError (как остальной API). */
export async function fetchExport(
  report: ExportReport,
  format: ExportFormat,
  filters: ExportFilters = {},
): Promise<ExportFile> {
  const response = await authorizedFetch(new Request(exportUrl(report, format, filters)))

  if (!response.ok) {
    const data = await readError(response)
    throw new ApiError(
      response.status,
      data,
      extractErrorMessage({ response: { data } }, 'Не удалось скачать файл'),
    )
  }

  return { blob: await response.blob(), filename: filenameFrom(response, report, format) }
}

/** Отдаёт готовый файл пользователю: временная ссылка + программный клик. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  // Ссылку освобождаем следующим тиком: если отозвать её сразу, часть браузеров
  // не успевает начать скачивание.
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}
