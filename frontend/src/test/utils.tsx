import { render } from '@testing-library/react'
import type { RenderOptions, RenderResult } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement, ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { queryClient } from '../api/queryClient'
import { AuthProvider } from '../context/AuthContext'
import { CartProvider } from '../context/CartContext'
import { ToastProvider } from '../context/ToastContext'

export interface AllProvidersProps {
  children: ReactNode
  initialEntries?: string[]
}

/**
 * Обёртка с теми же провайдерами, что и в src/main.tsx, но с MemoryRouter
 * вместо BrowserRouter — так тест управляет стартовым маршрутом.
 * QueryClientProvider обязателен: AuthProvider подтягивает профиль через useQuery.
 */
export function AllProviders({ children, initialEntries = ['/'] }: AllProvidersProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <ToastProvider>
          <AuthProvider>
            <CartProvider>{children}</CartProvider>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

export interface RenderWithProvidersOptions extends Omit<RenderOptions, 'wrapper'> {
  initialEntries?: string[]
}

/** render() с провайдерами приложения. */
export function renderWithProviders(
  ui: ReactElement,
  { initialEntries = ['/'], ...options }: RenderWithProvidersOptions = {},
): RenderResult {
  return render(ui, {
    wrapper: ({ children }) => <AllProviders initialEntries={initialEntries}>{children}</AllProviders>,
    ...options,
  })
}

/** wrapper для renderHook(() => useCart()) и подобных. */
export function createProvidersWrapper(initialEntries: string[] = ['/']) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <AllProviders initialEntries={initialEntries}>{children}</AllProviders>
  }
}

/** Нормализует пробелы Intl (NBSP / узкий NBSP) — иначе цены и даты не сравнить. */
export function normalizeSpaces(value: unknown): string {
  return String(value).replace(/[\s\u00A0\u202F]+/g, ' ')
}
