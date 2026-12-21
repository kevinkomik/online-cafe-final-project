import type { User, UserRole } from '../api/types'

const ACCESS_KEY = 'access'
const REFRESH_KEY = 'refresh'
const USER_KEY = 'user'

export interface SessionPayload {
  access?: string
  refresh?: string
  user?: User | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readRole(value: unknown): UserRole | null {
  if (value === 'admin') return 'admin'
  if (value === 'customer') return 'customer'
  return null
}

/**
 * Приводит профиль из localStorage к типу User. Хранилище легко испортить
 * руками (или сменой формата), поэтому данные проверяются, а не приводятся
 * «на веру»: мусор превращается в null.
 */
function readStoredUser(raw: string | null): User | null {
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null

  const id = Number(parsed.id)
  const role = readRole(parsed.role)
  if (!Number.isFinite(id) || id <= 0 || !role) return null

  return {
    id,
    email: typeof parsed.email === 'string' ? parsed.email : '',
    full_name: typeof parsed.full_name === 'string' ? parsed.full_name : '',
    phone: typeof parsed.phone === 'string' ? parsed.phone : null,
    role,
  }
}

export const tokenStore = {
  getAccess: (): string | null => localStorage.getItem(ACCESS_KEY),
  getRefresh: (): string | null => localStorage.getItem(REFRESH_KEY),
  getUser: (): User | null => readStoredUser(localStorage.getItem(USER_KEY)),
  setSession: ({ access, refresh, user }: SessionPayload): void => {
    if (access) localStorage.setItem(ACCESS_KEY, access)
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh)
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user))
  },
  setUser: (user: User | null): void => {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user))
  },
  clear: (): void => {
    localStorage.removeItem(ACCESS_KEY)
    localStorage.removeItem(REFRESH_KEY)
    localStorage.removeItem(USER_KEY)
  },
}

export type TokenStore = typeof tokenStore
