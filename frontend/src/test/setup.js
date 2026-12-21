import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { server } from './msw/server'

/**
 * Общий setup-файл Vitest (см. vitest.config.js).
 * - подключает матчеры jest-dom (toBeInTheDocument, toBeDisabled, ...);
 * - поднимает и гасит перехват HTTP через MSW;
 * - чистит DOM и localStorage, чтобы тесты не влияли друг на друга;
 * - добавляет заглушки браузерных API, которых нет в jsdom.
 */

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

afterEach(() => {
  cleanup()
  server.resetHandlers()
  window.localStorage.clear()
  window.sessionStorage.clear()
})

afterAll(() => server.close())

// jsdom не реализует matchMedia и ResizeObserver — их используют recharts и
// адаптивные компоненты. В тестируемых файлах они не нужны, но заглушки
// избавляют от падений, если тест отрендерит страницу целиком.
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}

if (typeof globalThis.ResizeObserver !== 'function') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}
