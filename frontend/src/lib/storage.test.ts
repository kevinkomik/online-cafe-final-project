import { describe, expect, it } from 'vitest'
import { tokenStore } from './storage'
import type { User } from '../api/types'

/**
 * tokenStore — тонкая обёртка над localStorage: ключи access/refresh/user.
 * Профиль при чтении проверяется и нормализуется в тип User (readStoredUser
 * в src/lib/storage.ts), поэтому в хранилище кладём полноценный User и
 * сверяем его же на выходе. Отдельно проверяется поведение при мусоре в
 * хранилище (сюда легко попасть руками или после смены формата).
 */
const USER: User = {
  id: 2,
  email: 'client@cafe.ru',
  full_name: 'Иван Петров',
  phone: '+79137048426',
  role: 'customer',
}

describe('tokenStore', () => {
  it('сохраняет и читает сессию целиком', () => {
    tokenStore.setSession({ access: 'access-1', refresh: 'refresh-1', user: USER })

    expect(tokenStore.getAccess()).toBe('access-1')
    expect(tokenStore.getRefresh()).toBe('refresh-1')
    expect(tokenStore.getUser()).toEqual(USER)
    expect(window.localStorage.getItem('access')).toBe('access-1')
    expect(window.localStorage.getItem('refresh')).toBe('refresh-1')
  })

  it('ничего не пишет, если поля не переданы', () => {
    tokenStore.setSession({ access: 'access-1' })
    expect(tokenStore.getAccess()).toBe('access-1')
    expect(tokenStore.getRefresh()).toBeNull()
    expect(tokenStore.getUser()).toBeNull()
  })

  it('setUser не затирает токены и обновляет профиль', () => {
    tokenStore.setSession({ access: 'access-1', refresh: 'refresh-1', user: USER })
    tokenStore.setUser({ ...USER, id: 1, role: 'admin' })

    expect(tokenStore.getUser()).toEqual({ ...USER, id: 1, role: 'admin' })
    expect(tokenStore.getAccess()).toBe('access-1')
    expect(tokenStore.getRefresh()).toBe('refresh-1')
  })

  it('возвращает null, если в хранилище лежит невалидный JSON', () => {
    window.localStorage.setItem('user', '{это не json')
    expect(tokenStore.getUser()).toBeNull()
  })

  it('возвращает null, если профиля нет', () => {
    expect(tokenStore.getUser()).toBeNull()
    window.localStorage.setItem('user', '')
    expect(tokenStore.getUser()).toBeNull()
  })

  it('clear удаляет все три ключа, не трогая остальное хранилище', () => {
    tokenStore.setSession({ access: 'a', refresh: 'r', user: USER })
    window.localStorage.setItem('cafe_cart_v1', '{"items":[]}')

    tokenStore.clear()

    expect(tokenStore.getAccess()).toBeNull()
    expect(tokenStore.getRefresh()).toBeNull()
    expect(tokenStore.getUser()).toBeNull()
    expect(window.localStorage.getItem('cafe_cart_v1')).toBe('{"items":[]}')
  })
})
