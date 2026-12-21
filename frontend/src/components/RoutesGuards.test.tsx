import { screen } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AdminRoute, ProtectedRoute } from './RoutesGuards'
import { tokenStore } from '../lib/storage'
import { server } from '../test/msw/server'
import { ACCESS_TOKEN, ADMIN_USER, CLIENT_USER, REFRESH_TOKEN } from '../test/msw/handlers'
import { renderWithProviders } from '../test/utils'

/**
 * Охранники маршрутов: гостя уводит на /login с параметром next, обычного
 * пользователя не пускает в /admin, администратора пускает.
 * Сессия — через localStorage (tokenStore), HTTP — через MSW.
 */
function renderRoutes(path: string) {
  return renderWithProviders(
    <Routes>
      <Route
        path="/checkout"
        element={
          <ProtectedRoute>
            <div>protected-content</div>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/stats"
        element={
          <AdminRoute>
            <div>admin-content</div>
          </AdminRoute>
        }
      />
      <Route path="/" element={<div>menu-page</div>} />
      <Route path="/login" element={<div>login-page</div>} />
    </Routes>,
    { initialEntries: [path] },
  )
}

describe('ProtectedRoute', () => {
  it('уводит неавторизованного гостя на страницу входа', async () => {
    renderRoutes('/checkout')

    expect(await screen.findByText('login-page')).toBeInTheDocument()
    expect(screen.queryByText('protected-content')).not.toBeInTheDocument()
  })

  it('показывает заглушку, пока проверяется сохранённая сессия', async () => {
    server.use(
      http.get('*/api/auth/me/', async () => {
        await delay(50)
        return HttpResponse.json(CLIENT_USER)
      }),
    )
    tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER })

    renderRoutes('/checkout')

    expect(screen.getByText('Проверяем авторизацию…')).toBeInTheDocument()
    expect(await screen.findByText('protected-content')).toBeInTheDocument()
  })

  it('пускает авторизованного пользователя', async () => {
    tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER })

    renderRoutes('/checkout')

    expect(await screen.findByText('protected-content')).toBeInTheDocument()
  })
})

describe('AdminRoute', () => {
  it('уводит неавторизованного гостя на страницу входа', async () => {
    renderRoutes('/admin/stats')

    expect(await screen.findByText('login-page')).toBeInTheDocument()
    expect(screen.queryByText('admin-content')).not.toBeInTheDocument()
  })

  it('не пускает обычного покупателя в админку и возвращает на главную', async () => {
    tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER })

    renderRoutes('/admin/stats')

    expect(await screen.findByText('menu-page')).toBeInTheDocument()
    expect(screen.queryByText('admin-content')).not.toBeInTheDocument()
  })

  it('пускает администратора', async () => {
    server.use(http.get('*/api/auth/me/', () => HttpResponse.json(ADMIN_USER)))
    tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: ADMIN_USER })

    renderRoutes('/admin/stats')

    expect(await screen.findByText('admin-content')).toBeInTheDocument()
    expect(screen.queryByText('menu-page')).not.toBeInTheDocument()
  })
})
