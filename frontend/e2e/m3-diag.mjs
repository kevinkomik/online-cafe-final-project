/**
 * Ловит исключение на страницах избранного и уведомлений.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/m3-diag.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ru-RU' })

page.on('pageerror', (e) => console.log('  ИСКЛЮЧЕНИЕ:', e.message.slice(0, 300)))
page.on('console', (m) => {
  if (m.type() === 'error') console.log('  КОНСОЛЬ:', m.text().slice(0, 300))
})

const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2000)
}

await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/login')
await page.locator('input[type="email"]').first().fill('client@cafe.ru')
await page.locator('input[type="password"]').first().fill('client12345')
await page.getByRole('button', { name: /войти/i }).click()
await page.waitForTimeout(2400)

for (const path of ['/favorites', '/notifications']) {
  console.log(`\n===== ${path} =====`)
  await go(path)
  const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  const i = text.indexOf('ОШИБКА')
  console.log('  текст:', i >= 0 ? text.slice(i, i + 250) : text.slice(0, 200))
}

await browser.close()
