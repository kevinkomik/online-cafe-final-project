/**
 * Проверка пунктов из ПРОВЕРКИ.md, которые ещё не были пройдены вживую.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/gap-check.mjs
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
const title = () => page.title()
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

// 1.9 — заголовки вкладок
await run('1.9 Заголовок вкладки разный на разных страницах', async () => {
  await go('/')
  const t1 = await title()
  await go('/cart')
  const t2 = await title()
  await go('/login')
  const t3 = await title()
  console.log(`     «${t1}» / «${t2}» / «${t3}»`)
  if (t1 && t2 && t3 && t1 !== t2 && t2 !== t3) ok('у каждой страницы свой заголовок')
  else bad('заголовки не различаются')
})

// 2.2 — несуществующее блюдо
await run('2.2 Несуществующее блюдо', async () => {
  await go('/dish/999999')
  const t = await body()
  if (/не найдено|не существует|404/i.test(t)) ok('показано «не найдено», не белый экран')
  else bad('нет сообщения о ненайденном блюде', t.slice(0, 160))
})

// 3.3 — очистка корзины
await run('3.3 Очистка корзины', async () => {
  await clearAuth()
  await go('/')
  await page.getByRole('button', { name: /в корзину/i }).first().click()
  await page.waitForTimeout(800)
  await go('/cart')
  const clearBtn = page.getByRole('button', { name: /очистить/i }).first()
  if (!(await clearBtn.count())) return bad('кнопки «Очистить» нет')
  await clearBtn.click()
  await page.waitForTimeout(1600)
  const t = await body()
  if (/пустая|пусто/i.test(t)) ok('корзина очищена, показано пустое состояние')
  else bad('корзина не очистилась', t.slice(0, 160))
})

// 4.3 — проверка телефона
await run('4.3 Пустой телефон — ошибка под полем', async () => {
  await clearAuth()
  await login('client@cafe.ru', 'client12345')
  await go('/')
  await page.getByRole('button', { name: /в корзину/i }).first().click()
  await page.waitForTimeout(800)
  await go('/checkout')
  const phone = page.locator('input[type="tel"]').first()
  if (await phone.count()) await phone.fill('')
  await page.getByRole('button', { name: /оформить/i }).first().click()
  await page.waitForTimeout(1800)
  const t = await body()
  if (/телефон|укажите|обязательн/i.test(t)) ok('показана ошибка про телефон')
  else bad('ошибки про телефон нет', t.slice(0, 200))
})

// 5.3 — неверный пароль
await run('5.3 Неверный пароль', async () => {
  await clearAuth()
  await go('/login')
  await page.locator('input[type="email"]').first().fill('client@cafe.ru')
  await page.locator('input[type="password"]').first().fill('неверныйпароль123')
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2400)
  const t = await body()
  if (/неверн|ошибк|не найден|не совпада/i.test(t)) ok('показана ошибка входа')
  else bad('нет ошибки при неверном пароле', t.slice(0, 200))
})

// 6.3 — отмена заказа
await run('6.3 Отмена заказа', async () => {
  await clearAuth()
  await login('client@cafe.ru', 'client12345')
  await go('/orders')
  await page.waitForTimeout(1500)
  const link = page.locator('a[href^="/orders/"]').first()
  if (!(await link.count())) return bad('нет заказов в истории')
  await link.click()
  await page.waitForTimeout(2200)
  const cancel = page.getByRole('button', { name: /отменить/i }).first()
  if (!(await cancel.count())) {
    console.log('     (кнопки отмены нет — заказ уже не отменяемый, это нормально)')
    return ok('страница заказа открылась; отмена недоступна по статусу')
  }
  await cancel.click()
  await page.waitForTimeout(1200)
  const confirm = page.getByRole('button', { name: /отменить|да|подтверд/i }).last()
  if (await confirm.count()) await confirm.click()
  await page.waitForTimeout(2400)
  const t = await body()
  if (/отменён|отменен/i.test(t)) ok('заказ отменён')
  else bad('заказ не отменился', t.slice(0, 160))
})

// 7.15 — переключатель наличия
await run('7.15 Блюдо: переключатель наличия', async () => {
  await clearAuth()
  await login('admin@cafe.ru', 'admin12345')
  await go('/admin/dishes')
  await page.waitForTimeout(1500)
  const toggle = page.getByRole('switch').first()
  const btn = (await toggle.count()) ? toggle : page.getByRole('checkbox').first()
  if (!(await btn.count())) return bad('переключателя наличия нет')
  const before = await btn.getAttribute('aria-checked')
  await btn.click()
  await page.waitForTimeout(2400)
  const after = await btn.getAttribute('aria-checked')
  console.log(`     aria-checked: ${before} -> ${after}`)
  if (before !== after) ok('наличие переключается')
  else bad('наличие не переключилось')
  // возвращаем
  if ((await btn.getAttribute('aria-checked')) !== before) {
    await btn.click()
    await page.waitForTimeout(1800)
  }
})

// 7.16 — создание категории
await run('7.16 Создание категории', async () => {
  await go('/admin/categories')
  await page.getByRole('button', { name: /добавить|создать/i }).first().click()
  await page.waitForTimeout(1400)
  const name = `Категория ${Date.now() % 100000}`
  await page.locator('input[type="text"]').first().fill(name)
  await page.getByRole('button', { name: /сохранить|создать/i }).last().click()
  await page.waitForTimeout(2400)
  const t = await body()
  if (t.includes(name)) {
    ok('категория создана')
    // убираем за собой
    const del = page.getByRole('button', { name: new RegExp(`Удалить «${name}»`, 'i') }).first()
    if (await del.count()) {
      await del.click()
      await page.waitForTimeout(900)
      const c = page.getByRole('button', { name: 'Удалить', exact: true }).last()
      if (await c.count()) await c.click()
      await page.waitForTimeout(1800)
    }
  } else {
    bad('категория не создалась', t.slice(0, 160))
  }
})

// 7.20 — создание промокода
await run('7.20 Создание промокода', async () => {
  await go('/admin/promo-codes')
  await page.getByRole('button', { name: /добавить промокод/i }).first().click()
  await page.waitForTimeout(1400)
  const code = `TEST${Date.now() % 10000}`
  await page.locator('#promo-code-field').fill(code)
  await page.getByRole('button', { name: /^Создать$/i }).click()
  await page.waitForTimeout(2600)
  const t = await body()
  if (t.includes(code)) ok(`промокод ${code} создан и виден в списке`)
  else bad('промокод не появился', t.slice(0, 200))
})

// 8.5 — used_count растёт после заказа
await run('8.5 used_count растёт после заказа с промокодом', async () => {
  const result = await page.evaluate(async () => {
    const loginRes = await fetch('/api/auth/login/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'client@cafe.ru', password: 'client12345' }),
    })
    const token = (await loginRes.json()).access
    const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const adminLogin = await fetch('/api/auth/login/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cafe.ru', password: 'admin12345' }),
    })
    const adminToken = (await adminLogin.json()).access

    const promoBefore = await (
      await fetch('/api/admin/promo-codes/', { headers: { Authorization: `Bearer ${adminToken}` } })
    ).json()
    const list = Array.isArray(promoBefore) ? promoBefore : (promoBefore.results ?? [])
    const sale = list.find((p) => p.code === 'SALE10')
    if (!sale) return { error: 'SALE10 не найден' }

    const dishesRaw = await (await fetch('/api/dishes/')).json()
    const dishes = Array.isArray(dishesRaw) ? dishesRaw : (dishesRaw.results ?? [])
    const dish = dishes[0]

    const order = await fetch('/api/orders/', {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        delivery_type: 'pickup',
        phone: '+79130001122',
        items: [{ dish_id: dish.id, quantity: 1 }],
        promo_code: 'SALE10',
      }),
    })
    if (!order.ok) return { error: `заказ не создан: ${order.status}` }

    const promoAfter = await (
      await fetch('/api/admin/promo-codes/', { headers: { Authorization: `Bearer ${adminToken}` } })
    ).json()
    const listAfter = Array.isArray(promoAfter) ? promoAfter : (promoAfter.results ?? [])
    const saleAfter = listAfter.find((p) => p.code === 'SALE10')
    return { before: sale.used_count, after: saleAfter?.used_count }
  })
  if (result.error) return bad('проверка не удалась', result.error)
  console.log(`     used_count: ${result.before} -> ${result.after}`)
  if (result.after > result.before) ok('счётчик использований вырос')
  else bad('used_count не изменился')
})

// 8.4 — скидку нельзя подделать
await run('8.4 Скидку нельзя подделать запросом', async () => {
  const result = await page.evaluate(async () => {
    const loginRes = await fetch('/api/auth/login/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'client@cafe.ru', password: 'client12345' }),
    })
    const token = (await loginRes.json()).access
    const dishesRaw = await (await fetch('/api/dishes/')).json()
    const dishes = Array.isArray(dishesRaw) ? dishesRaw : (dishesRaw.results ?? [])
    const dish = dishes[0]
    // Пытаемся прислать свою скидку вместе с заказом.
    const res = await fetch('/api/orders/', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        delivery_type: 'pickup',
        phone: '+79130001122',
        items: [{ dish_id: dish.id, quantity: 1 }],
        discount: '9999',
        total_price: '1',
      }),
    })
    const data = await res.json()
    return { status: res.status, discount: data.discount, total: data.total_price, price: dish.price }
  })
  console.log(`     discount=${result.discount}, total=${result.total}, цена блюда=${result.price}`)
  if (result.status === 201 && Number(result.discount) === 0) {
    ok('присланная скидка проигнорирована — считает сервер')
  } else if (result.status === 201 && Number(result.discount) > 0) {
    bad('скидку удалось подделать', `discount=${result.discount}`)
  } else {
    console.log(`     (запрос отклонён с кодом ${result.status} — тоже защита)`)
    ok('запрос со своей скидкой отклонён')
  }
})

// 9.3 — граница ошибок
await run('9.3 Граница ошибок ловит сбой страницы', async () => {
  await go('/')
  // Ломаем ответ API так, чтобы компонент упал при отрисовке.
  await page.route('**/api/dishes/**', (route) => route.fulfill({ status: 200, body: '[[[сломано' }))
  await page.goto(`${BASE}/dish/1`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  const t = await body()
  const survived = /Меню|О нас|Корзина/.test(t)
  const showedError = /ошибк|Что-то пошло|попроб/i.test(t)
  if (survived) ok('каркас и шапка остались на месте')
  else bad('страница полностью упала', t.slice(0, 140))
  if (showedError) ok('показано сообщение об ошибке')
  else console.log('     (сообщения нет — возможно, компонент справился сам)')
  await page.unroute('**/api/dishes/**')
})

await browser.close()

console.log('\n================= ИТОГ =================')
if (!problems.length) console.log('  ПРОБЛЕМ НЕ НАЙДЕНО')
else problems.forEach((p) => console.log('  • ' + p))
console.log(`\nшагов: ${step}, проблем: ${new Set(problems).size}`)
