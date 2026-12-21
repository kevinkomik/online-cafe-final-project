import { defineConfig, devices } from '@playwright/test'

/**
 * Конфигурация сквозных (E2E) тестов.
 *
 * Тесты идут против УЖЕ запущенного сайта — dev-сервер Vite
 * (по умолчанию http://localhost:5173) или любой другой стенд через
 * переменную окружения E2E_BASE_URL. `webServer` не настроен специально:
 * Playwright не поднимает и не останавливает приложение.
 *
 *   pnpm e2e
 *   $env:E2E_BASE_URL='http://localhost:5173'; pnpm e2e
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL,
    locale: 'ru-RU',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
