/**
 * Полная проверка работоспособности сайта.
 * Каждый шаг обёрнут в try/catch: одна поломка не должна скрывать остальные.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/health-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const OUT = 'screenshots/health'

const problems = []
const notes = []
let step = 0

function watch(page, label) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`[${label}] КОНСОЛЬ: ${msg.text().slice(0, 220)}`)
  })
  page.on('pageerror', (err) => {
    problems.push(`[${label}] ИСКЛЮЧЕНИЕ: ${err.message.slice(0, 220)}`)
  })
  page.on('response', (res) => {
    if (res.status() >= 400 && res.url().includes('/api/')) {
      problems.push(`[${label}] HTTP ${res.status()} ${res.url().replace(BASE, '')}`)
    }
  })
}

async function step_(name, fn) {
  step += 1
  const num = String(step).padStart(2, '0')
  console.log(`\n=== ${num}. ${name} ===`)
  try {
    await fn(num)
  } catch (e) {
    problems.push(`[${name}] ШАГ УПАЛ: ${String(e.message).slice(0, 180)}`)
    console.log(`  ШАГ УПАЛ: ${String(e.message).slice(0, 180)}`)
  }
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
const page = await ctx.newPage()
watch(page, 'сайт')

async function shot(num, name) {
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/${num}-${name}.png` })
}

async function text() {
  return (await page.locator('body').innerText()).replace(/\s+/g, ' ')
}

async function go(path) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1400)
}

// ---------- гость ----------
await step_('Меню открывается', async (n) => {
  await go('/')
  const t = await text()
  console.log('  ', t.slice(0, 120))
  if (!t.includes('Меню')) problems.push('[меню] нет заголовка «Меню»')
  await shot(n, 'меню')
})

await step_('Добавление блюда в корзину', async (n) => {
  const btn = page.getByRole('button', { name: /в корзину/i }).first()
  await btn.click({ timeout: 8000 })
  await page.waitForTimeout(900)
  const t = await text()
  console.log('  ', t.slice(0, 120))
  await shot(n, 'добавлено')
})

await step_('Корзина: товар на месте', async (n) => {
  await go('/cart')
  const t = await text()
  console.log('  ', t.slice(0, 160))
  if (!t.includes('Итого')) problems.push('[корзина] нет блока «Итого»')
  await shot(n, 'корзина')
})

await step_('Вход покупателя', async (n) => {
  await go('/login')
  await page.getByLabel(/почта|email/i).fill('client@cafe.ru')
  await page.getByLabel(/пароль/i).fill('client12345')
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2200)
  console.log('  URL после входа:', page.url())
  await shot(n, 'вход выполнен')
})

await step_('Корзина после входа', async (n) => {
  await go('/cart')
  const t = await text()
  console.log('  ', t.slice(0, 160))
  if (!t.includes('Итого')) problems.push('[корзина] после входа нет «Итого»')
  await shot(n, 'корзина после входа')
})

await step_('Оформление открывается', async (n) => {
  await go('/checkout')
  const t = await text()
  console.log('  ', t.slice(0, 200))
  if (t.includes('не найдено') || t.includes('Что-то пошло')) {
    problems.push('[оформление] страница не открылась')
  }
  await shot(n, 'оформление')
})

await step_('Выбор «Самовывоз»', async (n) => {
  // Кликаем по самому переключателю, а не по подписи: подпись перекрывает
  // липкая шапка, и обычный клик по ней не проходит.
  const radios = page.locator('input[type="radio"]')
  const count = await radios.count()
  console.log('  переключателей на странице:', count)
  if (count === 0) {
    problems.push('[оформление] нет переключателей доставки')
    return
  }
  await radios.first().check({ force: true })
  await page.waitForTimeout(1200)
  const t = await text()
  console.log('  ', t.slice(0, 200))
  await shot(n, 'самовывоз')
  if (t.includes('Что-то пошло')) problems.push('[оформление] после самовывоза — граница ошибок')
  const alive = await page.locator('input, button, select, textarea').count()
  console.log('  интерактивных элементов:', alive)
  if (alive === 0) problems.push('[оформление] после самовывоза форма исчезла')
})

await step_('Оформление заказа', async (n) => {
  const t0 = await text()
  console.log('  до отправки:', t0.slice(0, 140))

  // Заполняем то, что требуется формой
  const phone = page.locator('input[type="tel"], input[name*="phone"], input[id*="phone"]').first()
  if (await phone.count()) {
    await phone.fill('+7 913 000-00-00')
  } else {
    notes.push('[оформление] поле телефона не найдено')
  }

  const nameInput = page.locator('input[name*="name"], input[id*="name"]').first()
  if (await nameInput.count()) await nameInput.fill('Иван Петров')

  const submit = page.getByRole('button', { name: /оформить|заказать|подтверд/i }).first()
  if (await submit.count()) {
    await submit.click({ timeout: 8000 })
    await page.waitForTimeout(2500)
    console.log('  URL после отправки:', page.url())
    const t = await text()
    console.log('  ', t.slice(0, 200))
    await shot(n, 'после оформления')
    if (t.includes('Что-то пошло')) problems.push('[оформление] после отправки — граница ошибок')
  } else {
    problems.push('[оформление] не найдена кнопка отправки')
  }
})

await step_('Личный кабинет', async (n) => {
  await go('/orders')
  const t = await text()
  console.log('  ', t.slice(0, 200))
  await shot(n, 'заказы')
  if (t.includes('Что-то пошло')) problems.push('[заказы] граница ошибок')
})

// ---------- администратор ----------
await step_('Вход администратора', async (n) => {
  await go('/login')
  await page.evaluate(() => window.localStorage.clear())
  await go('/login')
  await page.getByLabel(/почта|email/i).fill('admin@cafe.ru')
  await page.getByLabel(/пароль/i).fill('admin12345')
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2200)
  console.log('  URL:', page.url())
  await shot(n, 'вход админа')
})

for (const [path, name] of [
  ['/admin/stats', 'статистика'],
  ['/admin/orders', 'заказы админа'],
  ['/admin/dishes', 'блюда админа'],
  ['/admin/categories', 'категории'],
  ['/admin/reviews', 'отзывы'],
]) {
  await step_(`Админка: ${name}`, async (n) => {
    await go(path)
    const t = await text()
    console.log('  ', t.slice(0, 160))
    await shot(n, name.replace(/\s/g, '-'))
    if (t.includes('Что-то пошло')) problems.push(`[${path}] граница ошибок`)
    if (t.includes('Недостаточно прав')) problems.push(`[${path}] нет доступа администратору`)
  })
}

await step_('Страница 404', async (n) => {
  await go('/такой-страницы-нет')
  const t = await text()
  console.log('  ', t.slice(0, 120))
  await shot(n, '404')
})

await browser.close()

console.log('\n\n================ ИТОГ ================')
if (problems.length === 0) {
  console.log('  ОШИБОК НЕ НАЙДЕНО')
} else {
  const unique = [...new Set(problems)]
  unique.forEach((p) => console.log('  • ' + p))
  console.log(`  всего уникальных проблем: ${unique.length}`)
}
if (notes.length) {
  console.log('\n  замечания:')
  notes.forEach((p) => console.log('  - ' + p))
}
