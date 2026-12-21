/**
 * Скачивает выгрузки и делает снимок PDF через встроенный просмотрщик браузера.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/export-shots.mjs
 */

import { chromium } from '@playwright/test'
import fs from 'node:fs'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const OUT = 'screenshots/rgr'
const FILES = '/app/screenshots/rgr/files'

fs.mkdirSync(FILES, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ru-RU' })

// ---- вход ----
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
await page.evaluate(() => window.localStorage.clear())
await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1200)
await page.locator('input[type="email"]').first().fill('admin@cafe.ru')
await page.locator('input[type="password"]').first().fill('admin12345')
await page.getByRole('button', { name: /войти/i }).click()
await page.waitForTimeout(2400)

// ---- скачиваем файлы через API ----
const files = [
  ['stats.pdf', '/api/admin/export/stats.pdf'],
  ['stats.xlsx', '/api/admin/export/stats.xlsx'],
  ['stats.csv', '/api/admin/export/stats.csv'],
  ['orders.pdf', '/api/admin/export/orders.pdf'],
  ['orders.xlsx', '/api/admin/export/orders.xlsx'],
  ['orders.csv', '/api/admin/export/orders.csv'],
]

for (const [name, url] of files) {
  const base64 = await page.evaluate(async (u) => {
    const token = window.localStorage.getItem('access')
    const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } })
    if (!r.ok) return null
    const buf = await r.arrayBuffer()
    const bytes = new Uint8Array(buf)
    let binary = ''
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
    return btoa(binary)
  }, url)
  if (!base64) {
    console.log(`  ✗ ${name}: не скачался`)
    continue
  }
  fs.writeFileSync(`${FILES}/${name}`, Buffer.from(base64, 'base64'))
  const stat = fs.statSync(`${FILES}/${name}`)
  console.log(`  ✓ ${name}: ${stat.size} байт`)
}

// ---- снимок PDF открытого в браузере ----
async function shotPdf(name, outName, pages = 1) {
  const path = `${FILES}/${name}`
  if (!fs.existsSync(path)) {
    console.log(`  ✗ ${name} нет локально`)
    return false
  }
  console.log(`  открываю ${name} в браузере…`)
  await page.goto(`file://${path}`, { waitUntil: 'load', timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(4000)
  const text = (await page.locator('body').innerText().catch(() => '')).slice(0, 120)
  console.log(`    текст на странице: ${JSON.stringify(text)}`)
  await page.screenshot({ path: `${OUT}/${outName}`, fullPage: false })
  const stat = fs.statSync(`${OUT}/${outName}`)
  console.log(`    снимок: ${stat.size} байт`)
  return stat.size > 5000
}

await shotPdf('stats.pdf', 'выгрузка-pdf-статистика.png')

await browser.close()
console.log('\nГотово')
