/**
 * Проверка пагинации каталога.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/pagination-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })

page.on('console', (m) => {
  if (m.type() === 'error') console.log('  КОНСОЛЬ:', m.text().slice(0, 200))
})

async function countCards() {
  // Карточка блюда — ссылка на /dish/<id>
  return page.locator('a[href^="/dish/"]').count()
}

async function state(label) {
  const url = page.url().replace(BASE, '')
  const cards = await countCards()
  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  const range = body.match(/(\d+)[–-](\d+)\s+из\s+(\d+)/)
  console.log(`  ${label}`)
  console.log(`     адрес: ${url}`)
  console.log(`     карточек на странице: ${cards}`)
  console.log(`     подпись диапазона: ${range ? range[0] : 'НЕ НАЙДЕНА'}`)
  return { url, cards, range: range?.[0] ?? null }
}

console.log('=== 1. Каталог, первая страница ===')
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2000)
const first = await state('страница 1')

console.log('')
console.log('=== 2. Кнопка «Вперёд» ===')
const next = page.getByRole('button', { name: /вперёд/i }).first()
const nextLink = page.getByRole('link', { name: /вперёд/i }).first()
const nextCount = (await next.count()) + (await nextLink.count())
console.log(`  элементов «Вперёд» найдено: ${nextCount}`)

if (nextCount === 0) {
  console.log('  КНОПКИ «ВПЕРЁД» НЕТ')
} else {
  const target = (await next.count()) ? next : nextLink
  const disabled = await target.isDisabled().catch(() => false)
  console.log(`  кнопка заблокирована: ${disabled}`)
  await target.click({ timeout: 8000 }).catch((e) => console.log('  КЛИК НЕ УДАЛСЯ:', e.message.slice(0, 120)))
  await page.waitForTimeout(2000)
  const second = await state('после нажатия «Вперёд»')
  if (second.url === first.url) console.log('  !!! АДРЕС НЕ ИЗМЕНИЛСЯ — переход не сработал')
  if (second.cards === first.cards && second.range === first.range) {
    console.log('  !!! СОДЕРЖИМОЕ НЕ ИЗМЕНИЛОСЬ — пагинация не работает')
  }
}

console.log('')
console.log('=== 3. Прямая ссылка на вторую страницу ===')
await page.goto(`${BASE}/?page=2`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2000)
const direct = await state('?page=2')
if (direct.range && direct.range === first.range) {
  console.log('  !!! по прямой ссылке та же страница — параметр не учитывается')
}

console.log('')
console.log('=== 4. Кнопки номеров страниц ===')
const pageButtons = page.getByRole('button', { name: /^[0-9]+$/ })
const n = await pageButtons.count()
console.log(`  кнопок с номерами: ${n}`)
for (let i = 0; i < Math.min(n, 4); i += 1) {
  const label = (await pageButtons.nth(i).innerText()).trim()
  await pageButtons.nth(i).click({ timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(1200)
  const s = await state(`после нажатия «${label}»`)
  // Сравнивать с первой страницей имеет смысл только ДРУГУЮ страницу:
    // нажатие на «1», когда мы уже на первой, обязано показать тот же
    // диапазон — это правильное поведение, а не поломка.
    if (/^\d+$/.test(label) && label !== '1' && s.range === first.range) {
      console.log(`  !!! страница «${label}» показывает то же, что первая`)
    }
}

await browser.close()
