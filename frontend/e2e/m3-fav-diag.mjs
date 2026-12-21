/**
 * Диагностика кнопки «В избранное»: уходит ли запрос и что отвечает сервер.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/m3-fav-diag.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ru-RU' })

page.on('response', async (r) => {
  const u = r.url()
  if (!u.includes('/api/favorites')) return
  let b = ''
  try {
    b = (await r.text()).slice(0, 200)
  } catch {
    b = '(нет тела)'
  }
  console.log(`  ${r.status()} ${r.request().method()} ${u.replace(BASE, '')}  ${b}`)
})
page.on('pageerror', (e) => console.log('  ИСКЛЮЧЕНИЕ:', e.message.slice(0, 250)))
page.on('console', (m) => {
  if (m.type() === 'error') console.log('  КОНСОЛЬ:', m.text().slice(0, 250))
})

const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1800)
}

await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/login')
await page.locator('input[type="email"]').first().fill('client@cafe.ru')
await page.locator('input[type="password"]').first().fill('client12345')
await page.getByRole('button', { name: /войти/i }).click()
await page.waitForTimeout(2400)

console.log('\n=== главная: ищу кнопки ===')
await go('/')
const all = await page.locator('button[aria-label*="избранн"]').count()
const visible = await page.locator('button[aria-label*="избранн"]:visible').count()
console.log(`  кнопок «избранное»: всего ${all}, видимых ${visible}`)

if (visible > 0) {
  const first = page.locator('button[aria-label*="избранн"]:visible').first()
  const label = await first.getAttribute('aria-label')
  const before = await first.getAttribute('aria-pressed')
  console.log(`  первая кнопка: aria-label="${label}" aria-pressed=${before}`)
  await first.click()
  await page.waitForTimeout(2500)
  const after = await page.locator('button[aria-label*="избранн"]:visible').first().getAttribute('aria-pressed')
  console.log(`  после клика: aria-pressed=${after}`)
}

console.log('\n=== что в избранном через API ===')
const favs = await page.evaluate(async () => {
  const t = window.localStorage.getItem('access')
  const r = await fetch('/api/favorites/', { headers: { Authorization: `Bearer ${t}` } })
  return { status: r.status, body: (await r.text()).slice(0, 300) }
})
console.log(`  ${favs.status} ${favs.body}`)

console.log('\n=== страница избранного ===')
await go('/favorites')
const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const i = text.indexOf('Избранное')
console.log('  ', text.slice(i, i + 220))
const cards = await page.locator('a[href^="/dish/"]').count()
console.log(`  карточек на странице: ${cards}`)

await browser.close()
