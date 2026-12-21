import axios from 'axios'
import { tokenStore } from '../lib/storage'

export const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = tokenStore.getAccess()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let refreshPromise = null
let redirecting = false

function forceLogout() {
  tokenStore.clear()
  if (redirecting) return
  redirecting = true
  const { pathname, search } = window.location
  if (!pathname.startsWith('/login') && !pathname.startsWith('/register')) {
    const next = encodeURIComponent(`${pathname}${search}`)
    window.location.assign(`/login?next=${next}`)
  }
}

function refreshAccessToken() {
  if (refreshPromise) return refreshPromise
  const refresh = tokenStore.getRefresh()
  if (!refresh) return Promise.reject(new Error('No refresh token'))

  refreshPromise = axios
    .post('/api/auth/refresh/', { refresh })
    .then((res) => {
      const access = res?.data?.access
      if (!access) throw new Error('No access token in refresh response')
      tokenStore.setSession({ access, refresh })
      return access
    })
    .finally(() => {
      refreshPromise = null
    })

  return refreshPromise
}

const AUTH_ENDPOINTS = ['/auth/login/', '/auth/register/', '/auth/refresh/']

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error
    const status = response?.status
    const url = config?.url ?? ''
    const isAuthEndpoint = AUTH_ENDPOINTS.some((endpoint) => url.includes(endpoint))

    if (status === 401 && config && !config._retry && !isAuthEndpoint) {
      config._retry = true
      try {
        const access = await refreshAccessToken()
        config.headers = config.headers ?? {}
        config.headers.Authorization = `Bearer ${access}`
        return api(config)
      } catch (refreshError) {
        forceLogout()
        return Promise.reject(refreshError)
      }
    }

    if (status === 401 && !isAuthEndpoint) {
      forceLogout()
    }

    return Promise.reject(error)
  },
)

/** Extract a readable Russian message from a DRF error payload. */
export function extractErrorMessage(error, fallback = 'Что-то пошло не так. Попробуйте ещё раз.') {
  if (!error) return fallback
  const data = error?.response?.data
  if (typeof data === 'string' && data.trim()) return data
  if (data && typeof data === 'object') {
    if (typeof data.detail === 'string') return data.detail
    if (typeof data.message === 'string') return data.message
    if (Array.isArray(data.non_field_errors) && data.non_field_errors.length) {
      return String(data.non_field_errors[0])
    }
    const firstKey = Object.keys(data)[0]
    if (firstKey) {
      const value = data[firstKey]
      const text = Array.isArray(value) ? value[0] : value
      if (typeof text === 'string') {
        if (firstKey === 'detail') return text
        return text
      }
    }
  }
  if (error.message === 'Network Error') {
    return 'Сервер недоступен. Проверьте соединение и попробуйте снова.'
  }
  return error?.message || fallback
}

/** Map DRF field errors to a { field: message } object for inline form display. */
export function extractFieldErrors(error) {
  const data = error?.response?.data
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
  const result = {}
  Object.entries(data).forEach(([key, value]) => {
    if (key === 'detail' || key === 'non_field_errors') return
    const text = Array.isArray(value) ? value[0] : value
    if (typeof text === 'string') result[key] = text
  })
  return result
}

export function asList(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.results)) return data.results
  return []
}

export const authApi = {
  login: async (payload) => (await api.post('/auth/login/', payload)).data,
  register: async (payload) => (await api.post('/auth/register/', payload)).data,
  me: async () => (await api.get('/auth/me/')).data,
  updateMe: async (payload) => (await api.patch('/auth/me/', payload)).data,
}

export const menuApi = {
  categories: async () => asList((await api.get('/categories/')).data),
  dishes: async (params = {}) => asList((await api.get('/dishes/', { params })).data),
  dish: async (id) => (await api.get(`/dishes/${id}/`)).data,
  dishReviews: async (id) => asList((await api.get(`/dishes/${id}/reviews/`)).data),
}

export const ordersApi = {
  create: async (payload) => (await api.post('/orders/', payload)).data,
  my: async () => asList((await api.get('/orders/my/')).data),
  detail: async (id) => (await api.get(`/orders/${id}/`)).data,
  cancel: async (id) => (await api.post(`/orders/${id}/cancel/`)).data,
}

export const reviewsApi = {
  create: async (payload) => (await api.post('/reviews/', payload)).data,
}

export const adminApi = {
  stats: async (params = {}) => (await api.get('/admin/stats/', { params })).data,

  categories: async () => asList((await api.get('/admin/categories/')).data),
  createCategory: async (payload) => (await api.post('/admin/categories/', payload)).data,
  updateCategory: async (id, payload) => (await api.patch(`/admin/categories/${id}/`, payload)).data,
  deleteCategory: async (id) => (await api.delete(`/admin/categories/${id}/`)).data,

  dishes: async (params = {}) => asList((await api.get('/admin/dishes/', { params })).data),
  createDish: async (formData) =>
    (await api.post('/admin/dishes/', formData, { headers: { 'Content-Type': 'multipart/form-data' } })).data,
  updateDish: async (id, formData) =>
    (await api.patch(`/admin/dishes/${id}/`, formData, { headers: { 'Content-Type': 'multipart/form-data' } })).data,
  deleteDish: async (id) => (await api.delete(`/admin/dishes/${id}/`)).data,

  orders: async (params = {}) => asList((await api.get('/admin/orders/', { params })).data),
  updateOrderStatus: async (id, status) => (await api.patch(`/admin/orders/${id}/status/`, { status })).data,

  reviews: async (params = {}) => asList((await api.get('/admin/reviews/', { params })).data),
  approveReview: async (id, isApproved = true) =>
    (await api.patch(`/admin/reviews/${id}/approve/`, { is_approved: isApproved })).data,
}

export default api
