/**
 * Снимает скриншоты всех страниц сайта для показа.
 *
 * Запуск (внутри контейнера frontend):
 *   E2E_BASE_URL=http://localhost:5173 node e2e/screenshots.mjs
 *
 * Файлы складываются в frontend/screenshots/.
 */

import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const OUT = 'screenshots'

const CLIENT = { email: 'client@cafe.ru', password: 'client12345' }
const ADMIN = { email: 'admin@cafe.ru', password: 'admin12345' }

async function login(page, { email, password }) {
  await page.goto(`${BASE}/login`)
  await page.getByLabel(/почта|email/i).fill(email)
  await page.getByLabel(/пароль/i).fill(password)
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 })
}

async function shot(page, name, options = {}) {
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/${name}.png`, ...options })
  console.log(`  снят: ${name}.png`)
}

await mkdir(OUT, { recursive: true })

const browser = await chromium.launch()

// --- обычный экран ---
const desktop = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  locale: 'ru-RU',
})
const page = await desktop.newPage()

console.log('Гость:')
await page.goto(BASE)
await shot(page, '01-меню')

const dishLink = page.locator('a[href^="/dish/"]').first()
if (await dishLink.count()) {
  await dishLink.click()
  await shot(page, '02-блюдо')
}

await page.goto(`${BASE}/cart`)
await shot(page, '03-корзина')

await page.goto(`${BASE}/login`)
await shot(page, '04-вход')

console.log('Покупатель:')
await login(page, CLIENT)
await page.goto(`${BASE}/orders`)
await shot(page, '05-заказы-покупателя')

const orderLink = page.locator('a[href^="/orders/"]').first()
if (await orderLink.count()) {
  await orderLink.click()
  await shot(page, '06-заказ-детально')
}

await page.goto(`${BASE}/checkout`)
await shot(page, '07-оформление')

console.log('Администратор:')
await page.goto(`${BASE}/login`)
await page.context().clearCookies()
await page.evaluate(() => window.localStorage.clear())
await login(page, ADMIN)

await page.goto(`${BASE}/admin/stats`)
await shot(page, '08-админ-статистика', { fullPage: true })

await page.goto(`${BASE}/admin/orders`)
await shot(page, '09-админ-заказы')

await page.goto(`${BASE}/admin/dishes`)
await shot(page, '10-админ-блюда')

await page.goto(`${BASE}/admin/reviews`)
await shot(page, '11-админ-отзывы')

await desktop.close()

// --- мобильный экран (проверка адаптивности, Ф8) ---
console.log('Мобильный 360px:')
const mobile = await browser.newContext({
  viewport: { width: 360, height: 780 },
  locale: 'ru-RU',
  isMobile: true,
  hasTouch: true,
})
const mpage = await mobile.newPage()
await mpage.goto(BASE)
await shot(mpage, '12-мобильный-меню')
await mpage.goto(`${BASE}/cart`)
await shot(mpage, '13-мобильный-корзина')
await mobile.close()

await browser.close()
console.log('\nГотово.')
