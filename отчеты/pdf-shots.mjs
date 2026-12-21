/**
 * Снимки PDF-выгрузок для отчёта РГР.
 *
 * Запускается НА ХОСТЕ: у сборки Chromium, которой пользуется Playwright,
 * нет просмотрщика PDF, а у системного Chrome он есть.
 *
 * Запуск: node pdf-shots.mjs  (из каталога frontend)
 */

import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve('..')
const FILES = path.join(ROOT, 'frontend', 'screenshots', 'rgr', 'files')
const OUT = path.join(ROOT, 'frontend', 'screenshots', 'rgr')

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu'],
  acceptDownloads: true,
})

const page = await browser.newPage({ viewport: { width: 1280, height: 1500 } })

async function shotPdf(file, outName) {
  const full = path.join(FILES, file)
  if (!fs.existsSync(full)) {
    console.log(`  нет файла ${file}`)
    return false
  }
  const url =
    'file:///' + full.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace('file%3A//', '')
  console.log(`  открываю ${file}`)
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 })
  } catch {
    /* Chrome не всегда даёт load для PDF — это не ошибка */
  }
  await page.waitForTimeout(6000)
  const out = path.join(OUT, outName)
  await page.screenshot({ path: out })
  const stat = fs.statSync(out)
  console.log(`    ${outName}: ${stat.size} байт`)
  return stat.size > 8000
}

const a = await shotPdf('stats.pdf', 'выгрузка-pdf-статистика.png')
const b = await shotPdf('orders.pdf', 'выгрузка-pdf-заказы.png')

await browser.close()
console.log(`Готово (статистика: ${a ? 'ок' : 'проверить'}, заказы: ${b ? 'ок' : 'проверить'})`)
