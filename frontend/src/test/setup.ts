import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { queryClient } from '../api/queryClient'
import { server } from './msw/server'

/**
 * Общий setup-файл Vitest (см. vitest.config.ts).
 * - подключает матчеры jest-dom (toBeInTheDocument, toBeDisabled, ...);
 * - поднимает и гасит перехват HTTP через MSW;
 * - чистит DOM, localStorage и кэш react-query, чтобы тесты не влияли друг на друга;
 * - добавляет заглушки браузерных API, которых нет в jsdom.
 *
 * Кэш react-query общий на модуль (src/api/queryClient.ts), поэтому его тоже
 * нужно сбрасывать: иначе ответ /auth/me/ из прошлого теста подставится вместо
 * нового запроса.
 */

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

afterEach(() => {
  cleanup()
  server.resetHandlers()
  window.localStorage.clear()
  window.sessionStorage.clear()
  queryClient.clear()
})

afterAll(() => server.close())

// jsdom не реализует matchMedia и ResizeObserver — их используют recharts и
// адаптивные компоненты. В тестируемых файлах они не нужны, но заглушки
// избавляют от падений, если тест отрендерит страницу целиком.
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string): MediaQueryList => ({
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

// jsdom не реализует Blob.text() и Blob.arrayBuffer() — их нет в его версии
// спецификации. Читаем через FileReader: он в jsdom есть и работает.
if (typeof Blob.prototype.text !== 'function') {
  const readAs = (blob: Blob, method: 'readAsText' | 'readAsArrayBuffer') =>
    new Promise<never>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as never)
      reader.onerror = () => reject(reader.error)
      reader[method](blob)
    })

  Blob.prototype.text = function text(this: Blob): Promise<string> {
    return readAs(this, 'readAsText')
  }

  Blob.prototype.arrayBuffer = function arrayBuffer(this: Blob): Promise<ArrayBuffer> {
    return readAs(this, 'readAsArrayBuffer')
  }
}
