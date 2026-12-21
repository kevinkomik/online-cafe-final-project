/**
 * Проверка: появляется ли созданное блюдо в списке админки.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/list-refresh.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })

const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1800)
}

await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/login')
await page.locator('input[type="email"]').first().fill('admin@cafe.ru')
await page.locator('input[type="password"]').first().fill('admin12345')
await page.getByRole('button', { name: /войти/i }).click()
await page.waitForTimeout(2200)

await go('/admin/dishes')
const before = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
console.log('  блюд на странице до создания:')
for (const name of ['Блюдо финальной проверки', 'Блюдо диагностики']) {
  console.log(`     «${name}»: ${before.includes(name) ? 'ЕСТЬ' : 'нет'}`)
}
console.log(`  всего символов текста: ${before.length}`)

// Ищем в списке
const rows = await page.locator('tr, li, article, [class*="card"]').evaluateAll((n) =>
  n.map((e) => (e.innerText ?? '').replace(/\s+/g, ' ').trim()).filter((t) => t.length > 0 && t.length < 90),
)
const found = rows.filter((r) => /проверки|диагностики/i.test(r))
console.log('  строки с созданными блюдами:', found.length)
found.slice(0, 4).forEach((f) => console.log('     ', f.slice(0, 80)))

console.log('\n  создаю ещё одно блюдо и проверяю обновление списка')
await page.getByRole('button', { name: /добавить блюдо/i }).first().click()
await page.waitForTimeout(1500)
const unique = `Блюдо обновления ${Date.now() % 100000}`
await page.locator('input[type="text"]').first().fill(unique)
await page.locator('textarea').first().fill('проверка обновления списка')
await page.locator('input[type="number"]').first().fill('99')
await page.locator('select').last().selectOption({ index: 1 })
await page.locator('button[type="submit"][form="dish-form"]').first().click()

for (const wait of [1500, 3000, 6000]) {
  await page.waitForTimeout(wait === 1500 ? 1500 : 1500)
  const t = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  console.log(`     через ~${wait}мс: ${t.includes(unique) ? 'ПОЯВИЛОСЬ В СПИСКЕ' : 'ещё нет'}`)
  if (t.includes(unique)) break
}

await page.screenshot({ path: 'screenshots/обновление-списка.png', fullPage: true })
await browser.close()
