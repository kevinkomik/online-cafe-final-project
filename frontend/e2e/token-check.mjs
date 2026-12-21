/**
 * Проверка обновления токена так, как это происходит в приложении:
 * через запросы самого клиента, а не обычным fetch.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/token-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })

const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1600)
}

const apiCalls = []
page.on('response', (r) => {
  const u = r.url()
  if (u.includes('/api/auth/refresh')) apiCalls.push(`refresh: ${r.status()}`)
  if (u.includes('/api/orders')) apiCalls.push(`orders: ${r.status()}`)
})

console.log('=== вход ===')
await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/login')
await page.locator('input[type="email"]').first().fill('client@cafe.ru')
await page.locator('input[type="password"]').first().fill('client12345')
await page.getByRole('button', { name: /войти/i }).click()
await page.waitForTimeout(2400)

console.log('=== порчу access-токен, refresh оставляю ===')
const info = await page.evaluate(() => {
  const access = window.localStorage.getItem('access')
  const refresh = window.localStorage.getItem('refresh')
  window.localStorage.setItem('access', 'isporchennyj.token.net')
  return { accessLength: access?.length ?? 0, refreshLength: refresh?.length ?? 0 }
})
console.log(`  access: ${info.accessLength} символов → испорчен`)
console.log(`  refresh: ${info.refreshLength} символов, не тронут`)

console.log('=== открываю страницу, которой нужны данные с сервера ===')
apiCalls.length = 0
await go('/orders')
await page.waitForTimeout(3000)

const t = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
console.log('  запросы:', apiCalls.join(' | ') || '(нет)')

const newAccess = await page.evaluate(() => window.localStorage.getItem('access'))
console.log(`  access после: ${newAccess === 'isporchennyj.token.net' ? 'ОСТАЛСЯ ИСПОРЧЕННЫМ' : 'ОБНОВЛЁН (' + (newAccess?.length ?? 0) + ' символов)'}`)

const loggedIn = /Петров|выйти|Мои заказы/i.test(t)
const gotError = /войти|не удалось|ошибк/i.test(t) && !loggedIn

const refreshed = apiCalls.some((c) => c.startsWith('refresh: 200'))
const staysLoggedIn = loggedIn && !gotError

if (refreshed) {
  console.log('\n  ✓ клиент обратился к /api/auth/refresh/ и получил 200')
}
if (staysLoggedIn) {
  console.log('  ✓ страница загрузилась, пользователь остался в системе — токен обновлён незаметно')
} else {
  console.log('  ✗ страница не загрузилась или выбросила на вход')
  console.log('     текст:', t.slice(0, 200))
}

console.log('\n================= ИТОГ =================')
if (refreshed && staysLoggedIn) console.log('  ПРОБЛЕМ НЕ НАЙДЕНО')
else console.log('  • токен не обновился автоматически')

await page.screenshot({ path: 'screenshots/проверка-токена.png', fullPage: true })
await browser.close()
