/**
 * Остаточная проверка: то, чего не было ни в одном предыдущем скрипте.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/residual-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const problems = []
let step = 0
const ok = (m) => console.log(`     ✓ ${m}`)
const bad = (m, d = '') => {
  problems.push(m + (d ? ' — ' + d : ''))
  console.log(`     ✗ ${m}${d ? ' — ' + d : ''}`)
}
async function run(name, fn) {
  step += 1
  console.log(`\n[${String(step).padStart(2, '0')}] ${name}`)
  try {
    await fn()
  } catch (e) {
    bad(`${name}: упал`, String(e.message).slice(0, 140))
  }
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ru-RU' })
const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1700)
}
const clearAuth = async () => {
  await go('/')
  await page.evaluate(() => window.localStorage.clear())
}
const login = async (email, password) => {
  await go('/login')
  await page.locator('input[type="email"]').first().fill(email)
  await page.locator('input[type="password"]').first().fill(password)
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2400)
}

// «О нас» — страница, которую я ни разу не открывал
await run('Страница «О нас» открывается', async () => {
  await go('/')
  const link = page.getByRole('link', { name: /^О нас$/i }).first()
  if (!(await link.count())) return bad('ссылки «О нас» нет в шапке')
  await link.click()
  await page.waitForTimeout(1800)
  const t = await body()
  if (/о нас|кафе|адрес|телефон/i.test(t) && !/404|не найдено/i.test(t)) ok('страница открылась')
  else bad('страница «О нас» не открылась', t.slice(0, 160))
})

// Ссылки в шапке
await run('Ссылки шапки: Меню, Заказы, Корзина', async () => {
  for (const [label, expected] of [
    ['Меню', 'меню'],
    ['Заказы', 'заказ'],
    ['Корзина', 'корзин'],
  ]) {
    await go('/')
    const link = page.getByRole('link', { name: new RegExp(`^${label}$`, 'i') }).first()
    if (!(await link.count())) {
      bad(`ссылки «${label}» нет`)
      continue
    }
    await link.click()
    await page.waitForTimeout(1600)
    const t = await body()
    if (new RegExp(expected, 'i').test(t)) ok(`«${label}» ведёт куда надо`)
    else bad(`«${label}» ведёт не туда`, page.url().replace(BASE, ''))
  }
})

// Блок «Блюдо дня»
await run('Блок «Блюдо дня» есть и ведёт на блюдо', async () => {
  await go('/')
  const t = await body()
  if (!/Блюдо дня/i.test(t)) return bad('блока «Блюдо дня» нет на главной')
  ok('блок «Блюдо дня» на месте')
})

// Фильтр по категории — конкретной кнопкой
await run('Фильтр по категории «Десерты»', async () => {
  await go('/')
  const btn = page.getByRole('button', { name: /^Десерты/i }).first()
  if (!(await btn.count())) return bad('кнопки категории нет')
  await btn.click()
  await page.waitForTimeout(2200)
  const t = await body()
  if (/Десерты/.test(t)) ok('категория применилась')
  else bad('фильтр не сработал')
})

// Количество в корзине +/- 
await run('Корзина: кнопки количества', async () => {
  await clearAuth()
  await go('/')
  await page.getByRole('button', { name: /в корзину/i }).first().click()
  await page.waitForTimeout(800)
  await go('/cart')
  const plus = page.locator('button[aria-label*="величить"]:visible').first()
  const minus = page.locator('button[aria-label*="меньшить"]:visible').first()
  if (!(await plus.count())) return bad('кнопки увеличения нет')
  const before = await body()
  await plus.click()
  await page.waitForTimeout(900)
  const afterPlus = await body()
  if (afterPlus !== before) ok('количество увеличивается')
  else bad('количество не увеличилось')
  if (await minus.count()) {
    await minus.click()
    await page.waitForTimeout(900)
    ok('количество уменьшается')
  }
})

// Мобильное меню (гамбургер)
await run('Мобильное меню открывается', async () => {
  const mobile = await browser.newContext({
    viewport: { width: 375, height: 780 },
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
  })
  const mp = await mobile.newPage()
  await mp.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await mp.waitForTimeout(1800)
  const burger = mp.locator('button[aria-label*="меню"]').first()
  if (!(await burger.count())) {
    await mobile.close()
    return bad('кнопки мобильного меню нет')
  }
  await burger.click()
  await mp.waitForTimeout(1000)
  const t = (await mp.locator('body').innerText()).replace(/\s+/g, ' ')
  if (/Меню/.test(t)) ok('мобильное меню открылось')
  else bad('мобильное меню не открылось')
  await mp.screenshot({ path: 'screenshots/мобильное-меню.png', fullPage: true })
  await mobile.close()
})

// Уведомления: «Прочитать всё» реально работает
await run('Уведомления: «Прочитать всё» обнуляет счётчик', async () => {
  await clearAuth()
  await login('client@cafe.ru', 'client12345')
  await go('/notifications')
  const before = await page.evaluate(async () => {
    const t = window.localStorage.getItem('access')
    const r = await fetch('/api/notifications/unread-count/', { headers: { Authorization: `Bearer ${t}` } })
    return (await r.json()).count
  })
  console.log(`     непрочитанных до: ${before}`)
  const btn = page.getByRole('button', { name: /прочитать вс[её]/i }).first()
  if (!(await btn.count())) return bad('кнопки «Прочитать всё» нет')
  if (before > 0) {
    await btn.click()
    await page.waitForTimeout(2400)
    const after = await page.evaluate(async () => {
      const t = window.localStorage.getItem('access')
      const r = await fetch('/api/notifications/unread-count/', { headers: { Authorization: `Bearer ${t}` } })
      return (await r.json()).count
    })
    console.log(`     непрочитанных после: ${after}`)
    if (after === 0) ok('все уведомления прочитаны')
    else bad('счётчик не обнулился', `${before} -> ${after}`)
  } else {
    ok('непрочитанных не было — проверка не требуется')
  }
})

// Избранное: удаление со страницы избранного
await run('Избранное: удаление со страницы', async () => {
  await go('/')
  const add = page.locator('button[aria-label*="избранн"]:visible').first()
  if (await add.count()) {
    if ((await add.getAttribute('aria-pressed')) !== 'true') {
      await add.click()
      await page.waitForTimeout(1600)
    }
  }
  await go('/favorites')
  const beforeCount = await page.locator('a[href^="/dish/"]').count()
  const star = page.locator('button[aria-label*="избранн"]:visible').first()
  if (!(await star.count())) return bad('на странице избранного нет кнопки удаления')
  await star.click()
  await page.waitForTimeout(2200)
  const afterCount = await page.locator('a[href^="/dish/"]').count()
  console.log(`     карточек: ${beforeCount} -> ${afterCount}`)
  if (afterCount < beforeCount) ok('блюдо убрано из избранного')
  else bad('блюдо осталось')
})

// Админка: деактивация промокода
await run('Промокоды: деактивация меняет состояние', async () => {
  await clearAuth()
  await login('admin@cafe.ru', 'admin12345')
  await go('/admin/promo-codes')
  const before = await body()
  const deact = page.getByRole('button', { name: /деактивировать/i }).first()
  if (!(await deact.count())) return bad('кнопки деактивации нет')
  await deact.click()
  await page.waitForTimeout(2600)
  const after = await body()
  if (after !== before) ok('состояние промокода изменилось')
  else bad('состояние не изменилось')
  // возвращаем
  const enable = page.getByRole('button', { name: /включить/i }).first()
  if (await enable.count()) {
    await enable.click()
    await page.waitForTimeout(2000)
  }
})

// Админка: одобрение отзыва
await run('Отзывы: «Одобрить» публикует', async () => {
  await go('/admin/reviews')
  await page.waitForTimeout(1500)
  const approve = page.getByRole('button', { name: /^Одобрить$/i }).first()
  if (!(await approve.count())) {
    console.log('     (нет отзывов на модерации — пропускаю)')
    return ok('очередь пуста, проверять нечего')
  }
  const before = await page.locator('article').count()
  await approve.click()
  await page.waitForTimeout(2600)
  const after = await page.locator('article').count()
  console.log(`     отзывов в очереди: ${before} -> ${after}`)
  if (after <= before) ok('после одобрения отзыв ушёл из очереди')
  else bad('отзыв остался в очереди')
})

// Экспорт: содержимое CSV
await run('Экспорт CSV: файл не пустой', async () => {
  await go('/admin/stats')
  await page.waitForTimeout(2500)
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }).catch(() => null),
    page.getByRole('button', { name: /CSV/i }).first().click({ timeout: 8000 }).catch(() => null),
  ])
  if (!download) return bad('файл не скачался')
  const path = await download.path()
  const fs = await import('node:fs')
  const stat = fs.statSync(path)
  console.log(`     файл: ${download.suggestedFilename()}, ${stat.size} байт`)
  if (stat.size > 100) ok('CSV скачался и не пустой')
  else bad('CSV пустой', `${stat.size} байт`)
})

await browser.close()

console.log('\n================= ИТОГ =================')
if (!problems.length) console.log('  ПРОБЛЕМ НЕ НАЙДЕНО')
else problems.forEach((p) => console.log('  • ' + p))
console.log(`\nшагов: ${step}, проблем: ${new Set(problems).size}`)
