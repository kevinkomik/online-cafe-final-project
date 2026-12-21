/**
 * Диагностика создания блюда в админке.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/dish-create-diag.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })

const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
}

page.on('response', async (res) => {
  const u = res.url()
  if (!u.includes('/api/admin/dishes')) return
  let b = ''
  try {
    b = (await res.text()).slice(0, 300)
  } catch {
    b = '(не прочитать)'
  }
  console.log(`  ОТВЕТ ${res.status()} ${res.request().method()} ${u.replace(BASE, '')}`)
  console.log(`      ${b}`)
})
page.on('console', (m) => {
  if (m.type() === 'error') console.log('  КОНСОЛЬ:', m.text().slice(0, 250))
})
page.on('pageerror', (e) => console.log('  ИСКЛЮЧЕНИЕ:', e.message.slice(0, 250)))

await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/login')
await page.locator('input[type="email"]').first().fill('admin@cafe.ru')
await page.locator('input[type="password"]').first().fill('admin12345')
await page.getByRole('button', { name: /войти/i }).click()
await page.waitForTimeout(2200)

console.log('=== открываю форму добавления ===')
await go('/admin/dishes')
await page.getByRole('button', { name: /добавить блюдо/i }).first().click()
await page.waitForTimeout(1500)

const fields = await page.locator('input, textarea, select').evaluateAll((n) =>
  n.map((e) => `${e.tagName.toLowerCase()}[${e.getAttribute('type') ?? ''}] placeholder="${e.getAttribute('placeholder') ?? ''}"`),
)
console.log('  поля формы:', fields.join(' | '))

console.log('=== заполняю ===')
await page.locator('input[type="text"]').first().fill('Блюдо диагностики')
await page.locator('textarea').first().fill('Описание диагностики')
await page.locator('input[type="number"]').first().fill('321')
const selects = page.locator('select')
console.log('  select-ов:', await selects.count())
await selects.last().selectOption({ index: 1 })
await page.waitForTimeout(500)

console.log('=== отправляю ===')
const submit = page.locator('button[type="submit"][form="dish-form"]').first()
console.log('  кнопка отправки найдена:', await submit.count(), '| текст:', (await submit.innerText().catch(() => '—')).trim())
await submit.click()
await page.waitForTimeout(3000)

const t = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
console.log('  текст после отправки (фрагмент):')
console.log('   ', t.slice(0, 500))

// Ищем сообщения об ошибке под полями
const errs = await page.locator('[class*="red"], [role="alert"], .text-danger, p').evaluateAll((n) =>
  n.map((e) => (e.innerText ?? '').replace(/\s+/g, ' ').trim()).filter((x) => x && x.length < 120 && /ошиб|не удалось|заполн|укаж|выбер|обяза/i.test(x)),
)
console.log('  сообщения об ошибке:', errs.length ? errs.slice(0, 6).join(' | ') : 'НЕТ')

await page.screenshot({ path: 'screenshots/диагностика-создания-блюда.png', fullPage: true })
await browser.close()
