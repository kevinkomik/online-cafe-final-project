import { http, HttpResponse } from 'msw'

/**
 * Фикстуры пользователей. Совпадают по форме с ответами /api/auth/me/ и
 * /api/auth/login/ (см. API_CONTRACT.md и src/context/AuthContext.jsx).
 */
export const CLIENT_USER = {
  id: 2,
  email: 'client@cafe.ru',
  full_name: 'Иван Петров',
  phone: '+79137048426',
  role: 'customer',
}

export const ADMIN_USER = {
  id: 1,
  email: 'admin@cafe.ru',
  full_name: 'Администратор',
  phone: '+79137048427',
  role: 'admin',
}

export const ACCESS_TOKEN = 'test-access-token'
export const REFRESH_TOKEN = 'test-refresh-token'

/**
 * Базовый набор HTTP-заглушек (MSW). Тесты, которым нужны другие ответы,
 * переопределяют обработчики через server.use(...) — это честнее, чем ручные
 * моки axios, потому что запрос реально проходит через axios и перехватчики
 * src/api/client.js.
 */
export const handlers = [
  http.post('*/api/auth/login/', () =>
    HttpResponse.json({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER }),
  ),

  http.post('*/api/auth/register/', () =>
    HttpResponse.json({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER }, { status: 201 }),
  ),

  http.post('*/api/auth/refresh/', () => HttpResponse.json({ access: 'refreshed-access-token' })),

  http.get('*/api/auth/me/', () => HttpResponse.json(CLIENT_USER)),

  http.get('*/api/categories/', () => HttpResponse.json([])),
  http.get('*/api/dishes/', () => HttpResponse.json([])),
  http.get('*/api/orders/my/', () => HttpResponse.json([])),
]
