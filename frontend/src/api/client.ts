import createClient from 'openapi-fetch'
import type { paths } from './schema'
import { tokenStore } from '../lib/storage'
import type {
  AuthResponse,
  Category,
  CategoryWrite,
  Dish,
  DishFilters,
  FavoriteDish,
  ListLike,
  LoginRequest,
  MarkAllRead,
  NotificationItem,
  Order,
  OrderCreateRequest,
  Page,
  RegisterRequest,
  Review,
  ReviewCreateRequest,
  Stats,
  UnreadCount,
  User,
  UserPatch,
} from './types'

/**
 * Тонкая обёртка над сгенерированными типами OpenAPI (Ф2).
 *
 * Все запросы идут через openapi-fetch: он подставляет типы запроса/ответа из
 * src/api/schema.d.ts. Раньше здесь был axios с перехватчиками — axios убран
 * вместе с самодельными обёртками.
 */

/** Начало API-URL. Делаем его абсолютным: openapi-fetch строит Request сам,
 *  а Node-овский fetch (в тестах под jsdom) не принимает относительные URL.
 *  В браузере это тот же origin, поэтому запросы по-прежнему same-origin. */
/**
 * Адрес API.
 *
 * По умолчанию — `/api` на своём же хосте: так работает и в разработке
 * (Vite проксирует запросы на бэкенд), и на стенде, где это делает nginx.
 * Переменная VITE_API_URL нужна, когда фронтенд открыт не с того хоста,
 * что бэкенд — например, при отдельном домене для API.
 * См. frontend/.env.example.
 */
const API_ORIGIN = typeof window === 'undefined' ? 'http://localhost' : window.location.origin

const CONFIGURED_API_URL = import.meta.env.VITE_API_URL?.trim()

export const API_BASE_URL = CONFIGURED_API_URL
  ? // Убираем хвостовой слэш: иначе получится //auth/login/
    CONFIGURED_API_URL.replace(/\/+$/, '')
  : `${API_ORIGIN}/api`

/**
 * Максимальный размер страницы каталога.
 *
 * Совпадает с max_page_size на сервере (backend/config/pagination.py).
 * Нужен там, где требуются ВСЕ блюда сразу — например, для блока «Блюдо дня»,
 * который выбирает лучшее по рейтингу из всего меню, а не из первых
 * двенадцати позиций.
 */
const MAX_PAGE_SIZE = 60

const AUTH_ENDPOINTS = ['/auth/login/', '/auth/register/', '/auth/refresh/']

function isAuthEndpoint(url: string): boolean {
  return AUTH_ENDPOINTS.some((endpoint) => url.includes(endpoint))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function parseJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return null
  }
}

/** Ошибка HTTP-запроса: хранит статус и тело ответа (payload ошибок DRF). */
export class ApiError extends Error {
  readonly status: number
  readonly data: unknown
  readonly response: { status: number; data: unknown }

  constructor(status: number, data: unknown, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
    this.response = { status, data }
  }
}

let refreshPromise: Promise<string> | null = null
let redirecting = false

/** Разлогинивает и уводит на /login, сохраняя текущий адрес в параметре next. */
function forceLogout(): void {
  tokenStore.clear()
  if (redirecting) return
  redirecting = true
  const { pathname, search } = window.location
  if (!pathname.startsWith('/login') && !pathname.startsWith('/register')) {
    const next = encodeURIComponent(`${pathname}${search}`)
    window.location.assign(`/login?next=${next}`)
  }
}

async function requestNewAccessToken(refresh: string): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/auth/refresh/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh }),
  })
  const data = await parseJson(response)
  const access = isRecord(data) && typeof data.access === 'string' ? data.access : null
  if (!response.ok || !access) {
    throw new ApiError(response.status, data, 'Не удалось обновить токен')
  }
  tokenStore.setSession({ access, refresh })
  return access
}

/** Обновление access-токена с защитой от параллельных запросов. */
function refreshAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise
  const refresh = tokenStore.getRefresh()
  if (!refresh) return Promise.reject(new Error('Нет refresh-токена'))
  refreshPromise = requestNewAccessToken(refresh).finally(() => {
    refreshPromise = null
  })
  return refreshPromise
}

/**
 * fetch для openapi-fetch: подставляет Bearer-токен и один раз повторяет
 * запрос после 401, обновив access-токен. Клонируем Request до первой отправки,
 * поэтому повтор работает и для запросов с телом (POST/PATCH).
 *
 * Экспортируется ещё и напрямую: выгрузка файлов (Р4) — это обычный fetch
 * с токеном, но обновление access-токена ей нужно ровно такое же.
 */
export async function authorizedFetch(input: Request): Promise<Response> {
  const token = tokenStore.getAccess()
  const first = input.clone()
  if (token) first.headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(first)

  if (response.status !== 401) return response

  if (!token || isAuthEndpoint(first.url)) {
    if (isAuthEndpoint(first.url)) return response
    forceLogout()
    return response
  }

  try {
    const access = await refreshAccessToken()
    const retry = input.clone()
    retry.headers.set('Authorization', `Bearer ${access}`)
    return await fetch(retry)
  } catch (refreshError) {
    forceLogout()
    throw refreshError
  }
}

/** Типизированный клиент API: baseUrl + наш fetch с авторизацией. */
export const apiClient = createClient<paths>({ baseUrl: API_BASE_URL, fetch: authorizedFetch })

interface ApiResult<T> {
  data?: T
  error?: unknown
  response: Response
}

/** Разворачивает результат openapi-fetch: ошибку превращает в ApiError. */
async function unwrap<T>(result: Promise<ApiResult<T>>): Promise<T> {
  const resolved = await result
  if (resolved.error !== undefined) {
    throw new ApiError(
      resolved.response.status,
      resolved.error,
      extractErrorMessage({ response: { data: resolved.error } }),
    )
  }
  // Приведение типов здесь безопасно: openapi-fetch кладёт тело ответа в data,
  // ветка с ошибкой отсечена проверкой выше. Пустой data бывает только у
  // ответов без тела (204) — такие вызовы результат не используют.
  return resolved.data as T
}

/** Разбирает ответ DRF: понимает и плоский список, и пагинацию {count, results}. */
export function asList<T>(data: readonly T[] | ListLike<T> | null | undefined): T[] {
  if (Array.isArray(data)) return data
  if (isRecord(data) && Array.isArray(data.results)) return data.results as T[]
  return []
}

/** То же, что asList, но с общим количеством элементов и признаком пагинации. */
export function asPage<T>(data: readonly T[] | ListLike<T> | null | undefined): Page<T> {
  if (Array.isArray(data)) {
    return { items: data, count: data.length, paginated: false }
  }
  if (isRecord(data) && Array.isArray(data.results)) {
    const results = data.results as T[]
    const count = typeof data.count === 'number' ? data.count : results.length
    return { items: results, count, paginated: true }
  }
  return { items: [], count: 0, paginated: false }
}

/** Достаёт читаемое русское сообщение из ответа DRF (или из сетевой ошибки). */
export function extractErrorMessage(
  error: unknown,
  fallback = 'Что-то пошло не так. Попробуйте ещё раз.',
): string {
  if (!error) return fallback
  if (typeof error === 'string') return error.trim() || fallback

  const errorRecord = isRecord(error) ? error : null
  const response = errorRecord && isRecord(errorRecord.response) ? errorRecord.response : null
  const data = response ? response.data : null

  if (typeof data === 'string' && data.trim()) return data
  if (isRecord(data)) {
    if (typeof data.detail === 'string') return data.detail
    if (typeof data.message === 'string') return data.message
    if (Array.isArray(data.non_field_errors) && data.non_field_errors.length) {
      return String(data.non_field_errors[0])
    }
    const firstKey = Object.keys(data)[0]
    if (firstKey) {
      const value = data[firstKey]
      const text = Array.isArray(value) ? value[0] : value
      if (typeof text === 'string') return text
    }
  }

  const message = errorRecord && typeof errorRecord.message === 'string' ? errorRecord.message : ''
  if (message === 'Network Error') {
    return 'Сервер недоступен. Проверьте соединение и попробуйте снова.'
  }
  return message || fallback
}

/** Раскладывает ошибки полей DRF в объект { поле: сообщение } для форм. */
export function extractFieldErrors(error: unknown): Record<string, string> {
  const errorRecord = isRecord(error) ? error : null
  const response = errorRecord && isRecord(errorRecord.response) ? errorRecord.response : null
  const data = response ? response.data : null
  if (!isRecord(data)) return {}

  const result: Record<string, string> = {}
  Object.entries(data).forEach(([key, value]) => {
    if (key === 'detail' || key === 'non_field_errors') return
    const text = Array.isArray(value) ? value[0] : value
    if (typeof text === 'string') result[key] = text
  })
  return result
}

export const authApi = {
  login: async (payload: LoginRequest): Promise<AuthResponse> =>
    unwrap(apiClient.POST('/auth/login/', { body: payload })),
  register: async (payload: RegisterRequest): Promise<AuthResponse> =>
    unwrap(apiClient.POST('/auth/register/', { body: payload })),
  me: async (): Promise<User> => unwrap(apiClient.GET('/auth/me/')),
  updateMe: async (payload: UserPatch): Promise<User> =>
    unwrap(apiClient.PATCH('/auth/me/', { body: payload })),
}

export const menuApi = {
  categories: async (): Promise<Category[]> => asList(await unwrap(apiClient.GET('/categories/'))),
  // Каталог на сервере постраничный (Б5), поэтому здесь явно просим максимум
  // страницы: этот вызов нужен блоку «Блюдо дня», которому требуются все блюда,
  // а не только первая страница.
  dishes: async (filters: DishFilters = {}): Promise<Dish[]> =>
    asList(
      await unwrap(
        apiClient.GET('/dishes/', { params: { query: { ...filters, page_size: MAX_PAGE_SIZE } } }),
      ),
    ),
  dishesPage: async (filters: DishFilters = {}): Promise<Page<Dish>> =>
    asPage(await unwrap(apiClient.GET('/dishes/', { params: { query: filters } }))),
  dish: async (id: number): Promise<Dish> =>
    unwrap(apiClient.GET('/dishes/{id}/', { params: { path: { id } } })),
  dishReviews: async (id: number): Promise<Review[]> =>
    asList(await unwrap(apiClient.GET('/dishes/{id}/reviews/', { params: { path: { id } } }))),

  /**
   * Одна страница отзывов блюда (модуль М1).
   *
   * Отдельно от `dishReviews`: тому нужен весь список целиком для средней
   * оценки, а «Показать ещё» подгружает порции. `asList` прячет разбиение
   * на страницы, и следующую порцию взять было бы неоткуда.
   */
  dishReviewsPage: async (id: number, page: number): Promise<Page<Review>> =>
    asPage(
      await unwrap(
        apiClient.GET('/dishes/{id}/reviews/', { params: { path: { id }, query: { page } } }),
      ),
    ),
}

export const ordersApi = {
  create: async (payload: OrderCreateRequest): Promise<Order> =>
    unwrap(apiClient.POST('/orders/', { body: payload })),
  my: async (): Promise<Order[]> => asList(await unwrap(apiClient.GET('/orders/my/'))),
  detail: async (id: number): Promise<Order> =>
    unwrap(apiClient.GET('/orders/{id}/', { params: { path: { id } } })),
  cancel: async (id: number): Promise<Order> =>
    unwrap(apiClient.POST('/orders/{id}/cancel/', { params: { path: { id } } })),
}

export const reviewsApi = {
  create: async (payload: ReviewCreateRequest): Promise<Review> =>
    unwrap(apiClient.POST('/reviews/', { body: payload })),
}

/**
 * Избранное (М3).
 *
 * Список приходит теми же объектами Dish, что и каталог, поэтому отдельной
 * «избранной» модели на клиенте нет: признак «в избранном» — это наличие блюда
 * в списке (см. favoriteQueries.list в queries.ts). В API у Dish нет поля
 * is_favorite, а держать две правды об одном факте нельзя — они разъедутся.
 */
export const favoritesApi = {
  list: async (): Promise<FavoriteDish[]> => asList(await unwrap(apiClient.GET('/favorites/'))),
  /** Добавить. Повторный вызов не создаёт дубль: сервер отвечает 200 вместо 201. */
  add: async (dishId: number): Promise<Dish> =>
    unwrap(apiClient.POST('/favorites/', { body: { dish: dishId } })),
  /** Убрать. Чужое и несуществующее одинаково дают 404. */
  remove: async (dishId: number): Promise<void> => {
    await unwrap(apiClient.DELETE('/favorites/{dish_id}/', { params: { path: { dish_id: dishId } } }))
  },
}

/**
 * Уведомления (М3).
 *
 * Счётчик непрочитанных вынесен в отдельный адрес намеренно: шапка опрашивает
 * его каждые 30 секунд, и тянуть ради числа весь список уведомлений нельзя.
 * Поэтому у счётчика свой запрос и своя запись в кэше.
 */
export const notificationsApi = {
  list: async (): Promise<NotificationItem[]> =>
    asList(await unwrap(apiClient.GET('/notifications/'))),
  unreadCount: async (): Promise<UnreadCount> =>
    unwrap(apiClient.GET('/notifications/unread-count/')),
  readAll: async (): Promise<MarkAllRead> => unwrap(apiClient.POST('/notifications/read-all/')),
  read: async (id: number): Promise<NotificationItem> =>
    unwrap(apiClient.POST('/notifications/{id}/read/', { params: { path: { id } } })),
}

export interface AdminOrderFilters {
  status?: string
  search?: string
}

export interface AdminReviewFilters {
  approved?: string
}

export interface StatsFilters {
  from?: string
  to?: string
}

export const adminApi = {
  stats: async (filters: StatsFilters = {}): Promise<Stats> =>
    unwrap(apiClient.GET('/admin/stats/', { params: { query: filters } })),

  categories: async (): Promise<Category[]> =>
    asList(await unwrap(apiClient.GET('/admin/categories/'))),
  createCategory: async (payload: CategoryWrite): Promise<Category> =>
    unwrap(apiClient.POST('/admin/categories/', { body: payload })),
  updateCategory: async (id: number, payload: CategoryWrite): Promise<Category> =>
    unwrap(apiClient.PATCH('/admin/categories/{id}/', { params: { path: { id } }, body: payload })),
  deleteCategory: async (id: number): Promise<void> => {
    await unwrap(apiClient.DELETE('/admin/categories/{id}/', { params: { path: { id } } }))
  },

  dishes: async (): Promise<Dish[]> => asList(await unwrap(apiClient.GET('/admin/dishes/'))),
  createDish: async (formData: FormData): Promise<Dish> =>
    unwrap(apiClient.POST('/admin/dishes/', { body: formData })),
  updateDish: async (id: number, formData: FormData): Promise<Dish> =>
    unwrap(apiClient.PATCH('/admin/dishes/{id}/', { params: { path: { id } }, body: formData })),
  deleteDish: async (id: number): Promise<void> => {
    await unwrap(apiClient.DELETE('/admin/dishes/{id}/', { params: { path: { id } } }))
  },

  orders: async (filters: AdminOrderFilters = {}): Promise<Order[]> =>
    asList(await unwrap(apiClient.GET('/admin/orders/', { params: { query: filters } }))),
  updateOrderStatus: async (id: number, status: string): Promise<Order> =>
    unwrap(
      apiClient.PATCH('/admin/orders/{id}/status/', {
        params: { path: { id } },
        body: { status: status as Order['status'] },
      }),
    ),

  reviews: async (filters: AdminReviewFilters = {}): Promise<Review[]> =>
    asList(await unwrap(apiClient.GET('/admin/reviews/', { params: { query: filters } }))),
  approveReview: async (id: number, isApproved = true): Promise<Review> =>
    unwrap(
      apiClient.PATCH('/admin/reviews/{id}/approve/', {
        params: { path: { id } },
        body: { is_approved: isApproved },
      }),
    ),

  /**
   * Отклонить отзыв (модуль М1) или вернуть его в очередь.
   *
   * Отдельный адрес, а не флаг в approve: отклонение — другая операция.
   * Одобренный отзыв нельзя «отклонить» тем же переключателем, его сначала
   * надо снять с публикации.
   */
  rejectReview: async (id: number, isRejected = true): Promise<Review> =>
    unwrap(
      apiClient.PATCH('/admin/reviews/{id}/reject/', {
        params: { path: { id } },
        body: { is_rejected: isRejected },
      }),
    ),
}

export default apiClient
