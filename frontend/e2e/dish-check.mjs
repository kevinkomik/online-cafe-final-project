/**
 * Сравнение страницы блюда: ждём загрузку фотографии и смотрим,
 * что реально попало в DOM.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/dish-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })

await page.goto(`${BASE}/dish/1`)

// Ждём именно картинку блюда, а не таймаут
const img = page.locator('img[src*="/media/dishes/"]').first()
try {
  await img.waitFor({ state: 'visible', timeout: 10000 })
  const src = await img.getAttribute('src')
  const box = await img.boundingBox()
  const natural = await img.evaluate((el) => ({ w: el.naturalWidth, h: el.naturalHeight }))
  console.log('  картинка найдена')
  console.log('    src:', src)
  console.log('    размер на странице:', box ? `${Math.round(box.width)}x${Math.round(box.height)}` : 'нет')
  console.log('    исходный размер:', `${natural.w}x${natural.h}`)
} catch {
  console.log('  КАРТИНКА НЕ НАЙДЕНА на странице блюда')
  const imgs = await page.locator('img').evaluateAll((els) =>
    els.map((e) => ({ src: e.getAttribute('src'), w: e.clientWidth, h: e.clientHeight })),
  )
  console.log('  все img на странице:', JSON.stringify(imgs, null, 2))
}

await page.screenshot({ path: 'screenshots/блюдо-с-ожиданием.png' })
console.log('  снимок: блюдо-с-ожиданием.png')

await browser.close()
