/**
 * Свежие скриншоты для отчёта: статистика с диаграммой статусов и таблицей.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/rgr-shots.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const OUT = 'screenshots/rgr'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1400 }, locale: 'ru-RU' })

const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2000)
}

await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/login')
await page.locator('input[type="email"]').first().fill('admin@cafe.ru')
await page.locator('input[type="password"]').first().fill('admin12345')
await page.getByRole('button', { name: /войти/i }).click()
await page.waitForTimeout(2400)

console.log('=== статистика целиком ===')
await go('/admin/stats')
await page.waitForTimeout(3500)
await page.screenshot({ path: `${OUT}/статистика-полная.png`, fullPage: true })
console.log('  снято')

// Промокоды в админке (свежие)
console.log('=== промокоды ===')
await go('/admin/promo-codes')
await page.waitForTimeout(2200)
await page.screenshot({ path: `${OUT}/промокоды-админка.png`, fullPage: true })
console.log('  снято')

await browser.close()
console.log('Готово')
