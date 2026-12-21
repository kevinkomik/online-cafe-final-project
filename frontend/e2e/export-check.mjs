/**
 * Проверка экспорта отчётов: CSV, Excel, PDF скачиваются и не пустые.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/export-check.mjs
 */

import { chromium } from '@playwright/test'
import fs from 'node:fs'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const problems = []
const ok = (m) => console.log(`     ✓ ${m}`)
const bad = (m, d = '') => {
  problems.push(m + (d ? ' — ' + d : ''))
  console.log(`     ✗ ${m}${d ? ' — ' + d : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  locale: 'ru-RU',
  acceptDownloads: true,
})
const page = await context.newPage()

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

console.log('\n=== страница статистики ===')
await go('/admin/stats')
await page.waitForTimeout(3000)

const buttons = await page.locator('button').evaluateAll((n) =>
  n.map((e) => (e.innerText ?? '').replace(/\s+/g, ' ').trim()).filter((t) => t && t.length < 20),
)
console.log('  кнопки:', [...new Set(buttons)].join(' | '))

for (const [label, format] of [
  ['CSV', 'csv'],
  ['Excel', 'xlsx'],
  ['PDF', 'pdf'],
]) {
  console.log(`\n=== ${label} ===`)
  // У кнопки есть title («Книга Excel с форматированием»), и он заменяет
  // доступное имя — поэтому ищем не по имени роли, а по видимому тексту.
  const btn = page.locator('button').filter({ hasText: new RegExp(`^${label}$`, 'i') }).first()
  const found = await btn.count()
  console.log(`  кнопка найдена: ${found}`)
  if (!found) {
    bad(`кнопки «${label}» нет`)
    continue
  }
  try {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 20000 }),
      btn.click(),
    ])
    const path = await download.path()
    const stat = fs.statSync(path)
    const name = download.suggestedFilename()
    console.log(`  файл: ${name}, ${stat.size} байт`)
    if (stat.size > 100 && name.endsWith(`.${format}`)) ok(`${label} скачался корректно`)
    else bad(`${label}: файл подозрительный`, `${name}, ${stat.size} байт`)
    if (format === 'csv') {
      const text = fs.readFileSync(path, 'utf8').slice(0, 300)
      console.log(`  начало: ${text.split('\n')[0]}`)
      const lines = text.split('\n').filter(Boolean).length
      if (lines > 1) ok(`CSV содержит ${lines}+ строк`)
      else console.log('  (в CSV одна строка — только заголовок, заказов за период нет)')
    }
  } catch (err) {
    bad(`${label} не скачался`, String(err.message).slice(0, 100))
  }
}

await browser.close()
console.log('\n================= ИТОГ =================')
if (!problems.length) console.log('  ПРОБЛЕМ НЕ НАЙДЕНО')
else problems.forEach((p) => console.log('  • ' + p))
