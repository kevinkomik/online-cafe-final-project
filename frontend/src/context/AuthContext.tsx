import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { authApi } from '../api/client'
import { authKeys, authQueries } from '../api/queries'
import { queryClient } from '../api/queryClient'
import { tokenStore } from '../lib/storage'
import type { LoginRequest, RegisterRequest, User } from '../api/types'

export interface AuthContextValue {
  user: User | null
  booting: boolean
  isAuthenticated: boolean
  isAdmin: boolean
  login: (credentials: LoginRequest) => Promise<User>
  register: (payload: RegisterRequest) => Promise<User>
  logout: () => void
  updateUser: (patch: Partial<User>) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

/**
 * Провайдер авторизации (Ф4).
 *
 * Профиль подтягивается через useQuery (ключ authKeys.me) — это тот же запрос,
 * который делают загрузчики маршрутов (см. src/router/guards.ts), поэтому при
 * переходе на защищённую страницу данные берутся из кэша, а не запрашиваются
 * повторно.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => tokenStore.getUser())
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(tokenStore.getAccess()))

  const meQuery = useQuery({ ...authQueries.me(), enabled: hasToken })

  // Синхронизация состояния провайдера с результатом запроса профиля.
  // Это не загрузка данных (она идёт через useQuery), а перенос результата
  // в контекст и localStorage.
  useEffect(() => {
    if (!hasToken) return
    if (meQuery.data) {
      setUser(meQuery.data)
      tokenStore.setUser(meQuery.data)
      return
    }
    if (meQuery.isError) {
      // Сервер не подтвердил сессию — токены недействительны.
      tokenStore.clear()
      queryClient.removeQueries({ queryKey: authKeys.me() })
      setHasToken(false)
      setUser(null)
    }
  }, [hasToken, meQuery.data, meQuery.isError])

  const applySession = useCallback((data: { access: string; refresh: string; user: User }) => {
    tokenStore.setSession({ access: data.access, refresh: data.refresh, user: data.user })
    queryClient.setQueryData(authKeys.me(), data.user)
    setUser(data.user)
    setHasToken(true)
    return data.user
  }, [])

  const login = useCallback(
    async (credentials: LoginRequest) => applySession(await authApi.login(credentials)),
    [applySession],
  )

  const register = useCallback(
    async (payload: RegisterRequest) => applySession(await authApi.register(payload)),
    [applySession],
  )

  const logout = useCallback(() => {
    tokenStore.clear()
    queryClient.removeQueries({ queryKey: authKeys.me() })
    setHasToken(false)
    setUser(null)
  }, [])

  const updateUser = useCallback((patch: Partial<User>) => {
    setUser((prev) => {
      const next: User = { ...(prev ?? { id: 0, email: '', full_name: '', phone: null, role: 'customer' }), ...patch }
      tokenStore.setUser(next)
      queryClient.setQueryData(authKeys.me(), next)
      return next
    })
  }, [])

  const booting = hasToken && meQuery.isPending

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      booting,
      isAuthenticated: Boolean(user && tokenStore.getAccess()),
      isAdmin: user?.role === 'admin',
      login,
      register,
      logout,
      updateUser,
    }),
    [user, booting, login, register, logout, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
