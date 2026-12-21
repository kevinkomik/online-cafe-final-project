import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../context/AuthContext'
import { CartProvider } from '../context/CartContext'
import { ToastProvider } from '../context/ToastContext'

/**
 * Обёртка с теми же провайдерами, что и в src/main.jsx, но с MemoryRouter
 * вместо BrowserRouter — так тест управляет стартовым маршрутом.
 */
export function AllProviders({ children, initialEntries = ['/'] }) {
  return (
    <MemoryRouter initialEntries={initialEntries}>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>{children}</CartProvider>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  )
}

/** render() с провайдерами приложения. */
export function renderWithProviders(ui, { initialEntries = ['/'], ...options } = {}) {
  return render(ui, {
    wrapper: ({ children }) => <AllProviders initialEntries={initialEntries}>{children}</AllProviders>,
    ...options,
  })
}

/** wrapper для renderHook(() => useCart()) и подобных. */
export function createProvidersWrapper(initialEntries = ['/']) {
  return function Wrapper({ children }) {
    return <AllProviders initialEntries={initialEntries}>{children}</AllProviders>
  }
}

/** Нормализует пробелы Intl (NBSP / узкий NBSP) — иначе цены и даты не сравнить. */
export function normalizeSpaces(value) {
  return String(value).replace(/[\s\u00A0\u202F]+/g, ' ')
}
