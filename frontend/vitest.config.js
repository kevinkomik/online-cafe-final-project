import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

/**
 * Конфигурация юнит/интеграционных тестов (Vitest).
 *
 * Тесты лежат рядом с кодом: src/**\/*.test.js(x).
 * Окружение — jsdom (нужен React DOM и localStorage), HTTP подменяется через
 * MSW: обработчики и сервер в src/test/msw/.
 *
 * Tailwind-плагин здесь намеренно не подключён: тесты не рендерят CSS,
 * классы проверяются только через разметку/ARIA.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    exclude: ['node_modules/**', 'dist/**', 'e2e/**'],
    restoreMocks: true,
    clearMocks: true,
    environmentOptions: {
      jsdom: {
        // Тот же origin, что у дев-сервера: относительные URL вида /api/... в MSW
        // разрешаются предсказуемо.
        url: 'http://localhost:5173/',
      },
    },
  },
})
