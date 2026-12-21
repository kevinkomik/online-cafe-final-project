import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { authApi } from '../api/client'
import { tokenStore } from '../lib/storage'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => tokenStore.getUser())
  const [booting, setBooting] = useState(() => Boolean(tokenStore.getAccess()))

  useEffect(() => {
    let alive = true
    const access = tokenStore.getAccess()
    if (!access) {
      setBooting(false)
      return () => {
        alive = false
      }
    }
    authApi
      .me()
      .then((data) => {
        if (!alive) return
        setUser(data)
        tokenStore.setUser(data)
      })
      .catch(() => {
        if (!alive) return
        tokenStore.clear()
        setUser(null)
      })
      .finally(() => {
        if (alive) setBooting(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const login = useCallback(async (credentials) => {
    const data = await authApi.login(credentials)
    tokenStore.setSession({ access: data.access, refresh: data.refresh, user: data.user })
    setUser(data.user)
    return data.user
  }, [])

  const register = useCallback(async (payload) => {
    const data = await authApi.register(payload)
    tokenStore.setSession({ access: data.access, refresh: data.refresh, user: data.user })
    setUser(data.user)
    return data.user
  }, [])

  const logout = useCallback(() => {
    tokenStore.clear()
    setUser(null)
  }, [])

  const updateUser = useCallback((patch) => {
    setUser((prev) => {
      const next = { ...(prev ?? {}), ...patch }
      tokenStore.setUser(next)
      return next
    })
  }, [])

  const value = useMemo(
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

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
