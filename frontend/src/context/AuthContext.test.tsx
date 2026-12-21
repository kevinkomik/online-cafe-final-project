import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { AuthProvider, useAuth } from './AuthContext'
import { queryClient } from '../api/queryClient'
import { tokenStore } from '../lib/storage'
import { server } from '../test/msw/server'
import { ACCESS_TOKEN, ADMIN_USER, CLIENT_USER, REFRESH_TOKEN } from '../test/msw/handlers'

/**
 * AuthProvider подтягивает профиль через useQuery, поэтому обёртка обязана
 * давать QueryClientProvider — в приложении он стоит в src/main.tsx.
 */
function renderAuth() {
  return renderHook(() => useAuth(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    ),
  })
}

/**
 * HTTP подменяется MSW: проверяются вход, выход, восстановление сессии и
 * реакция на 401 (обновление токена — в src/api/client.ts).
 */
describe('AuthContext', () => {
  beforeEach(() => {
    window.localStorage.clear()
    queryClient.clear()
  })

  it('у гостя нет сессии и booting завершается сразу', async () => {
    const { result } = renderAuth()

    await waitFor(() => expect(result.current.booting).toBe(false))
    expect(result.current.user).toBeNull()
    expect(result.current.isAuthenticated).toBe(false)
    expect(result.current.isAdmin).toBe(false)
  })

  it('входит: сохраняет токены и пользователя', async () => {
    const { result } = renderAuth()

    await act(async () => {
      await result.current.login({ email: 'client@cafe.ru', password: 'client12345' })
    })

    expect(result.current.user).toEqual(CLIENT_USER)
    expect(result.current.isAuthenticated).toBe(true)
    expect(result.current.isAdmin).toBe(false)
    expect(tokenStore.getAccess()).toBe(ACCESS_TOKEN)
    expect(tokenStore.getRefresh()).toBe(REFRESH_TOKEN)
    expect(tokenStore.getUser()).toEqual(CLIENT_USER)
  })

  it('регистрирует нового пользователя', async () => {
    const { result } = renderAuth()

    await act(async () => {
      await result.current.register({
        email: 'new@cafe.ru',
        password: 'qwerty12345',
        full_name: 'Новый Гость',
        phone: '+79130000000',
      })
    })

    expect(result.current.user).toEqual(CLIENT_USER)
    expect(tokenStore.getAccess()).toBe(ACCESS_TOKEN)
  })

  it('распознаёт администратора', async () => {
    server.use(http.get('*/api/auth/me/', () => HttpResponse.json(ADMIN_USER)))
    tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: ADMIN_USER })

    const { result } = renderAuth()

    await waitFor(() => expect(result.current.booting).toBe(false))
    expect(result.current.user).toEqual(ADMIN_USER)
    expect(result.current.isAdmin).toBe(true)
  })

  it('выходит: чистит состояние и хранилище', async () => {
    tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER })
    const { result } = renderAuth()
    await waitFor(() => expect(result.current.booting).toBe(false))

    act(() => result.current.logout())

    expect(result.current.user).toBeNull()
    expect(result.current.isAuthenticated).toBe(false)
    expect(tokenStore.getAccess()).toBeNull()
    expect(tokenStore.getRefresh()).toBeNull()
    expect(tokenStore.getUser()).toBeNull()
  })

  it('восстанавливает сессию из хранилища и подтягивает профиль', async () => {
    server.use(
      http.get('*/api/auth/me/', () => HttpResponse.json({ ...CLIENT_USER, full_name: 'Пётр Иванов' })),
    )
    // В хранилище лежит устаревший профиль: серверный ответ должен его заменить.
    tokenStore.setSession({
      access: ACCESS_TOKEN,
      refresh: REFRESH_TOKEN,
      user: { ...CLIENT_USER, full_name: 'Старое Имя' },
    })

    const { result } = renderAuth()
    await waitFor(() => expect(result.current.booting).toBe(false))

    expect(result.current.user?.full_name).toBe('Пётр Иванов')
    expect(result.current.isAuthenticated).toBe(true)
    expect(tokenStore.getUser()?.full_name).toBe('Пётр Иванов')
  })

  it('сбрасывает сессию, если сервер не подтвердил её', async () => {
    server.use(
      http.get('*/api/auth/me/', () => HttpResponse.json({ detail: 'Сервер недоступен' }, { status: 500 })),
    )
    tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER })

    const { result } = renderAuth()
    await waitFor(() => expect(result.current.booting).toBe(false))

    expect(result.current.user).toBeNull()
    expect(result.current.isAuthenticated).toBe(false)
    expect(tokenStore.getAccess()).toBeNull()
  })

  it('обновляет протухший access-токен (401 → refresh → повтор)', async () => {
    server.use(
      http.post('*/api/auth/refresh/', () => HttpResponse.json({ access: 'brand-new-access' })),
      http.get('*/api/auth/me/', ({ request }) =>
        request.headers.get('authorization') === 'Bearer brand-new-access'
          ? HttpResponse.json(CLIENT_USER)
          : HttpResponse.json({ detail: 'Токен истёк' }, { status: 401 }),
      ),
    )
    tokenStore.setSession({ access: 'expired-access', refresh: REFRESH_TOKEN, user: CLIENT_USER })

    const { result } = renderAuth()
    await waitFor(() => expect(result.current.booting).toBe(false))

    expect(result.current.user).toEqual(CLIENT_USER)
    expect(result.current.isAuthenticated).toBe(true)
    expect(tokenStore.getAccess()).toBe('brand-new-access')
  })

  it('updateUser обновляет профиль и хранилище', async () => {
    tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER })
    const { result } = renderAuth()
    await waitFor(() => expect(result.current.booting).toBe(false))

    act(() => result.current.updateUser({ full_name: 'Иван Петрович' }))

    expect(result.current.user?.full_name).toBe('Иван Петрович')
    expect(result.current.user?.email).toBe('client@cafe.ru')
    expect(tokenStore.getUser()?.full_name).toBe('Иван Петрович')
  })
})
