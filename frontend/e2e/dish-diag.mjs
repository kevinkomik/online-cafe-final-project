/**
 * Диагностика: какой запрос уходит со страницы блюда и что приходит в ответ.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/dish-diag.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })

page.on('response', async (res) => {
  const url = res.url()
  if (!url.includes('/api/')) return
  let body = ''
  try {
    body = (await res.text()).slice(0, 220)
  } catch {
    body = '(не прочитать)'
  }
  console.log(`  ${res.status()} ${url.replace(BASE, '')}`)
  console.log(`      ${body}`)
})

page.on('requestfailed', (req) => console.log(`  СБОЙ ${req.url()} — ${req.failure()?.errorText}`))
page.on('console', (msg) => {
  if (msg.type() === 'error') console.log(`  КОНСОЛЬ: ${msg.text().slice(0, 200)}`)
})

console.log('=== открываю /dish/1 ===')
await page.goto(`${BASE}/dish/1`, { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)

const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
console.log('  итог страницы:', text.includes('не найдено') ? 'БЛЮДО НЕ НАЙДЕНО' : 'блюдо показано')

console.log('')
console.log('=== для сравнения: главная (там блюда грузятся) ===')
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)

await browser.close()
