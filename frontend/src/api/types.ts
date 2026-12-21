import type { components } from './schema'

/**
 * Доменные типы приложения. Это единственное место, где имена схем из
 * сгенерированного OpenAPI-файла упоминаются явно: если после
 * `pnpm run api:types` имена разойдутся — правим только алиасы здесь.
 */
type Schemas = components['schemas']

export type UserRole = Schemas['UserRole']
export type User = Schemas['User']
export type UserPatch = Schemas['UserPatch']
export type LoginRequest = Schemas['LoginRequest']
export type RegisterRequest = Schemas['RegisterRequest']
export type AuthResponse = Schemas['AuthResponse']

export type Category = Schemas['Category']
export type CategoryWrite = Schemas['CategoryWrite']
export type Dish = Schemas['Dish']
export type DishWrite = Schemas['DishWrite']

export type Review = Schemas['Review']
export type ReviewCreateRequest = Schemas['ReviewCreateRequest']

export type OrderStatus = Schemas['OrderStatus']
export type DeliveryType = Schemas['DeliveryType']
export type OrderItem = Schemas['OrderItem']
export type Order = Schemas['Order']
export type OrderCreateRequest = Schemas['OrderCreateRequest']

export type Stats = Schemas['Stats']

/**
 * Модуль М3.
 *
 * `Notification` назван `NotificationItem`, чтобы не затенять глобальный
 * DOM-тип Notification (он есть в lib.dom и легко перепутывается в коде
 * страницы). Остальные имена совпадают со схемами бэкенда.
 */
export type NotificationItem = Schemas['Notification']
export type UnreadCount = Schemas['UnreadCount']
export type MarkAllRead = Schemas['MarkAllRead']

/**
 * Блюдо в списке избранного.
 *
 * Сервер отдаёт в /favorites/ обычный Dish, но карточке каталога (и списку
 * избранного, который её переиспользует) достаточно «карточных» полей. Тип
 * намеренно шире: он же служит формой для оптимистичной вставки в кэш, когда
 * полного Dish под рукой нет — например, на карточке меню. Урезанная копия
 * Dish при этом не выдаётся за полный Dish.
 */
export interface FavoriteDish {
  id: number
  name: string
  description?: string | null
  price?: number | string | null
  image?: string | null
  category_name?: string | null
  is_available?: boolean | null
  rating?: number | string | null
  reviews_count?: number | null
}

/**
 * DRF может отдавать и «плоский» список, и пагинацию {count, results}.
 * Тип описывает оба варианта — сужение делает asList/asPage в client.ts.
 */
export interface Paginated<T> {
  count: number
  next?: string | null
  previous?: string | null
  results: T[]
}

export type ListResponse<T> = T[] | Paginated<T>

/**
 * «Мягкая» форма ответа-списка: годится и для пагинации DRF, и для ответа без
 * results (тесты и частичные ответы). Именно её принимают asList/asPage.
 */
export interface ListLike<T> {
  count?: number
  next?: string | null
  previous?: string | null
  results?: T[]
}

/** Результат постраничного списка: элементы + общее количество (если известно). */
export interface Page<T> {
  items: T[]
  count: number
  /** true, если бэкенд вернул пагинацию DRF (тогда страницы уже нарезаны им). */
  paginated: boolean
}

/** Тип для фильтров каталога — совпадает с query-параметрами /dishes/. */
export interface DishFilters {
  category?: number
  search?: string
  min_price?: number
  max_price?: number
  ordering?: string
  page?: number
  /** Размер страницы. Ограничен на сервере значением max_page_size. */
  page_size?: number
}
