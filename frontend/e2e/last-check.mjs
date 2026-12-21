/**
 * Три оставшихся пункта: обновление токена, все переходы статусов,
 * полный сценарий на стенде.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/last-check.mjs
 *         E2E_BASE_URL=https://localhost  node e2e/last-check.mjs
 *
 * Токены в хранилище лежат отдельными ключами: access и refresh.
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
    bad(`${name}: упал`, String(e.message).slice(0, 150))
  }
}

const browser = await chromium.launch()
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  locale: 'ru-RU',
  ignoreHTTPSErrors: true,
})
const page = await ctx.newPage()
const jsErrors = []
page.on('pageerror', (e) => jsErrors.push(e.message.slice(0, 180)))

const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1600)
}
const clearAuth = async () => {
  await go('/')
  await page.evaluate(() => window.localStorage.clear())
}
const login = async (email, password) => {
  await go('/login')
  const emailField = page.locator('input[type="email"]')
  if (!(await emailField.count())) throw new Error(`на ${page.url()} нет поля email`)
  await emailField.first().fill(email)
  await page.locator('input[type="password"]').first().fill(password)
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2400)
}

// ============ 1. Обновление токена ============
await run('Обновление access-токена по refresh', async () => {
  await clearAuth()
  await login('client@cafe.ru', 'client12345')

  const broken = await page.evaluate(() => {
    const access = window.localStorage.getItem('access')
    const refresh = window.localStorage.getItem('refresh')
    if (!access) return null
    window.localStorage.setItem('access', 'isporchennyj.token.net')
    return { wasLength: access.length, hasRefresh: Boolean(refresh) }
  })
  if (!broken) return bad('не нашёл access-токен в хранилище')
  console.log(`     access испорчен (было ${broken.wasLength} символов), refresh на месте: ${broken.hasRefresh}`)

  const result = await page.evaluate(async () => {
    const r = await fetch('/api/auth/me/')
    return { status: r.status, text: (await r.text()).slice(0, 100) }
  })
  console.log(`     /api/auth/me/ после порчи токена: ${result.status} ${result.text}`)
  if (result.status === 200) ok('токен обновлён автоматически, запрос прошёл')
  else bad('запрос не восстановился', `код ${result.status}`)
})

// ============ 2. Все переходы статусов ============
await run('Все допустимые переходы статуса заказа', async () => {
  await clearAuth()
  await login('admin@cafe.ru', 'admin12345')
  const token = await page.evaluate(() => window.localStorage.getItem('access'))
  if (!token) return bad('токен администратора не найден')

  const chain = await page.evaluate(async (t) => {
    const log = []
    const loginRes = await fetch('/api/auth/login/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'client@cafe.ru', password: 'client12345' }),
    })
    const clientToken = (await loginRes.json()).access

    const dishesRaw = await (await fetch('/api/dishes/')).json()
    const dishes = Array.isArray(dishesRaw) ? dishesRaw : (dishesRaw.results ?? [])
    if (!dishes.length) return { error: 'каталог пуст' }
    const dish = dishes[0]

    const createRes = await fetch('/api/orders/', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        delivery_type: 'pickup',
        phone: '+79130001122',
        items: [{ dish_id: dish.id, quantity: 1 }],
      }),
    })
    const order = await createRes.json()
    if (!createRes.ok) return { error: `создание заказа ${createRes.status}: ${JSON.stringify(order).slice(0, 120)}` }
    log.push(`создан заказ ${order.id}, статус «${order.status}»`)

    for (const next of ['accepted', 'cooking', 'ready', 'completed']) {
      const r = await fetch(`/api/admin/orders/${order.id}/status/`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      })
      log.push(`→ ${next}: код ${r.status}`)
      if (!r.ok) {
        const d = await r.text()
        return { error: `переход в «${next}» не прошёл: ${r.status} ${d.slice(0, 120)}`, log }
      }
    }
    return { ok: true, log }
  }, token)

  chain.log?.forEach((l) => console.log(`     ${l}`))
  if (chain.error) bad('цепочка переходов сломалась', chain.error)
  else ok('цепочка «Новый → Принят → Готовится → Готов → Выдан» пройдена целиком')
})

// ============ 3. Полный сценарий ============
await run(`Полный сценарий на ${BASE}`, async () => {
  await clearAuth()
  await go('/')
  const t0 = await body()
  if (!/Кофе|Меню/i.test(t0)) return bad('каталог пуст')
  const cards = await page.locator('a[href^="/dish/"]').count()
  ok(`каталог открылся, карточек: ${cards}`)

  const imgs = await page.locator('img[src*="/media/"]').count()
  if (imgs > 0) ok(`фотографий на странице: ${imgs}`)
  else bad('нет фотографий')

  await go('/dish/1')
  const t1 = await body()
  if (t1.includes('не найдено')) bad('страница блюда не находит блюдо')
  else ok('страница блюда открылась')

  await login('client@cafe.ru', 'client12345')
  await go('/orders')
  const t2 = await body()
  if (/заказ/i.test(t2)) ok('личный кабинет работает')
  else bad('личный кабинет пуст')
})

await browser.close()

console.log('\n================= ИТОГ =================')
if (jsErrors.length) {
  console.log('Ошибки JS:')
  ;[...new Set(jsErrors)].slice(0, 6).forEach((e) => console.log('  • ' + e))
}
console.log('Проблемы:')
if (!problems.length) console.log('  НЕ НАЙДЕНО')
else [...new Set(problems)].forEach((p) => console.log('  • ' + p))
console.log(`\nшагов: ${step}, проблем: ${new Set(problems).size}`)
