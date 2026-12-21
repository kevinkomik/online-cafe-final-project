import type { DishFilters } from '../api/types'

/**
 * Состояние списка блюд в адресе (Ф6).
 *
 * Фильтры каталога живут в query-параметрах URL: адрес можно скопировать,
 * обновить страницу или вернуться назад — состояние меню сохранится.
 * Модуль используют и загрузчик маршрута (src/App.tsx), и сама страница,
 * поэтому разбор параметров описан в одном месте.
 */

export const DEFAULT_PAGE_SIZE = 12

export interface MenuFilterState {
  category: string
  search: string
  minPrice: string
  maxPrice: string
  sort: string
  page: number
}

export const EMPTY_MENU_FILTERS: MenuFilterState = {
  category: 'all',
  search: '',
  minPrice: '',
  maxPrice: '',
  sort: '',
  page: 1,
}

export function parseMenuFilters(params: URLSearchParams): MenuFilterState {
  const page = Number(params.get('page'))
  return {
    category: params.get('category') ?? 'all',
    search: params.get('search') ?? '',
    minPrice: params.get('min_price') ?? '',
    maxPrice: params.get('max_price') ?? '',
    sort: params.get('ordering') ?? '',
    page: Number.isInteger(page) && page > 0 ? page : 1,
  }
}

/** Состояние фильтров -> query-параметры запроса /dishes/. */
export function toDishFilters(state: MenuFilterState): DishFilters {
  const filters: DishFilters = {}
  if (state.category !== 'all' && state.category !== '') {
    const category = Number(state.category)
    if (Number.isInteger(category) && category > 0) filters.category = category
  }
  const search = state.search.trim()
  if (search) filters.search = search
  if (state.minPrice !== '' && Number.isFinite(Number(state.minPrice))) {
    filters.min_price = Number(state.minPrice)
  }
  if (state.maxPrice !== '' && Number.isFinite(Number(state.maxPrice))) {
    filters.max_price = Number(state.maxPrice)
  }
  if (state.sort) filters.ordering = state.sort
  if (state.page > 1) filters.page = state.page
  return filters
}

/** Есть ли в состоянии хотя бы один непустой фильтр (без учёта страницы). */
export function hasMenuFilters(state: MenuFilterState): boolean {
  return (
    state.category !== 'all' ||
    state.search !== '' ||
    state.minPrice !== '' ||
    state.maxPrice !== '' ||
    state.sort !== ''
  )
}
