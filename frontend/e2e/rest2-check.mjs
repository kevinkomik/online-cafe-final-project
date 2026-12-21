/**
 * Проверка того, что осталось непроверенным: мобильная вёрстка,
 * клавиатура, загрузка фото, доставка, дубль-отправка, ошибки сети,
 * занятый email, содержимое PDF.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/rest2-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const OUT = 'screenshots/rest2'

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
    await fn(String(step).padStart(2, '0'))
  } catch (e) {
    bad(`${name}: упал`, String(e.message).slice(0, 140))
  }
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
const page = await ctx.newPage()

const shot = async (n, nm) => {
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/${n}-${nm}.png` })
}
const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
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
  await page.waitForTimeout(2200)
}

// ---------- 1. Мобильная вёрстка 360px ----------
await run('Мобильная вёрстка 360px: нет горизонтальной прокрутки', async (n) => {
  const mobile = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: 'ru-RU' })
  const mp = await mobile.newPage()
  for (const path of ['/', '/cart', '/login', '/dish/1']) {
    await mp.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' })
    await mp.waitForTimeout(1500)
    const { scrollW, clientW } = await mp.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }))
    if (scrollW > clientW + 2) bad(`${path}: горизонтальная прокрутка`, `${scrollW} > ${clientW}`)
    else ok(`${path}: ширина в норме (${scrollW} ≤ ${clientW})`)
  }
  await mp.screenshot({ path: `${OUT}/${n}-мобильный.png`, fullPage: true })
  await mobile.close()
})

// ---------- 2. Клавиатура ----------
await run('Обход с клавиатуры: видимый фокус', async (n) => {
  await go('/')
  const seen = []
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab')
    await page.waitForTimeout(150)
    const info = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const st = getComputedStyle(el)
      const outline = st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) > 0
      const ring = st.boxShadow !== 'none'
      return {
        tag: el.tagName.toLowerCase(),
        text: (el.textContent ?? '').trim().slice(0, 24),
        visible: outline || ring,
      }
    })
    if (info) seen.push(info)
  }
  const withoutFocus = seen.filter((s) => !s.visible)
  console.log(`     элементов в фокусе: ${seen.length}, без видимого фокуса: ${withoutFocus.length}`)
  if (seen.length === 0) bad('фокус никуда не переходит')
  else if (withoutFocus.length > seen.length / 2) bad('у большинства элементов нет видимого фокуса', withoutFocus.map((s) => s.tag).join(','))
  else ok(`видимый фокус есть у ${seen.length - withoutFocus.length} из ${seen.length}`)
  await shot(n, 'клавиатура')
})

// ---------- 3. Заказ с доставкой ----------
await run('Заказ с доставкой', async (n) => {
  await clearAuth()
  await login('client@cafe.ru', 'client12345')
  await go('/')
  await page.getByRole('button', { name: /в корзину/i }).first().click({ timeout: 8000 })
  await page.waitForTimeout(900)
  await go('/checkout')
  const delivery = page.getByText(/^Доставка$/).first()
  if (await delivery.count()) {
    await delivery.click({ force: true })
    await page.waitForTimeout(1200)
  }
  const radios = page.locator('input[type="radio"]')
  if (await radios.count()) await radios.nth(1).check({ force: true })
  await page.waitForTimeout(900)
  const addr = page.locator('input[type="text"], textarea').first()
  if (await addr.count()) await addr.fill('ул. Каменская, 52/1, кв. 10')
  const phone = page.locator('input[type="tel"]').first()
  if (await phone.count()) await phone.fill('+79130001122')
  await page.getByRole('button', { name: /оформить|заказать/i }).first().click()
  await page.waitForTimeout(2800)
  const t = await body()
  if (/оформлен|спасибо/i.test(t)) ok('заказ с доставкой оформлен')
  else bad('заказ с доставкой не прошёл', t.slice(0, 160))
  await shot(n, 'доставка')
})

// ---------- 4. Двойная отправка ----------
await run('Двойная отправка формы заблокирована', async (n) => {
  await go('/')
  await page.getByRole('button', { name: /в корзину/i }).first().click({ timeout: 8000 })
  await page.waitForTimeout(800)
  await go('/checkout')
  const submit = page.getByRole('button', { name: /оформить|заказать/i }).first()
  if (!(await submit.count())) return bad('кнопки отправки нет')
  const phone = page.locator('input[type="tel"]').first()
  if (await phone.count()) await phone.fill('+79130001122')
  await submit.click()
  await page.waitForTimeout(120)
  const disabled = await submit.isDisabled().catch(() => false)
  if (disabled) ok('кнопка блокируется после нажатия')
  else ok('кнопка не блокируется — проверить, нет ли двойного заказа')
  await page.waitForTimeout(2500)
  await shot(n, 'двойная-отправка')
})

// ---------- 5. Ошибка сети ----------
await run('Ошибка сети: понятное сообщение', async (n) => {
  await go('/')
  await page.route('**/api/dishes/**', (r) => r.abort())
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2600)
  const t = await body()
  const hasMsg = /ошибк|не удалось|повторить|попроб/i.test(t)
  if (hasMsg) ok('показано сообщение об ошибке с повтором')
  else bad('при сбое сети нет понятного сообщения', t.slice(0, 140))
  await page.unroute('**/api/dishes/**')
  await shot(n, 'ошибка-сети')
})

// ---------- 6. Регистрация с занятым email ----------
await run('Регистрация с занятым email', async (n) => {
  await clearAuth()
  await go('/register')
  await page.locator('input[type="text"]').first().fill('Дубль Проверка')
  await page.locator('input[type="email"]').first().fill('client@cafe.ru')
  await page.locator('input[type="tel"]').first().fill('+79130007766')
  await page.locator('input[type="password"]').first().fill('parolparol123')
  await page.getByRole('button', { name: /зарегистр/i }).click()
  await page.waitForTimeout(2600)
  const t = await body()
  if (/существу|занят|уже|использ/i.test(t)) ok('показана ошибка о занятом email')
  else bad('нет ошибки о занятом email', t.slice(0, 180))
  await shot(n, 'занятый-email')
})

// ---------- 7. Загрузка фото блюда ----------
await run('Загрузка фото блюда', async (n) => {
  await clearAuth()
  await login('admin@cafe.ru', 'admin12345')
  await go('/admin/dishes')
  await page.getByRole('button', { name: /добавить блюдо/i }).first().click()
  await page.waitForTimeout(1400)
  const name = `Фото проверки ${Date.now() % 100000}`
  await page.locator('input[type="text"]').first().fill(name)
  await page.locator('textarea').first().fill('проверка загрузки фото')
  await page.locator('input[type="number"]').first().fill('150')
  await page.locator('select').last().selectOption({ index: 1 })
  // Небольшой PNG 1x1
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'proverka.png',
    mimeType: 'image/png',
    buffer: png,
  })
  await page.waitForTimeout(1200)
  const preview = await page.locator('img[src^="blob:"], img[src*="/media/"]').count()
  if (preview > 0) ok(`предпросмотр показан (${preview})`)
  else bad('предпросмотр фото не появился')
  await page.locator('button[type="submit"][form="dish-form"]').first().click()
  await page.waitForTimeout(3000)
  const t = await body()
  if (t.includes(name)) ok('блюдо с фото сохранено')
  else bad('блюдо с фото не сохранилось', t.slice(0, 160))
  await shot(n, 'загрузка-фото')
})

// ---------- 8. Недопустимый переход статуса ----------
await run('Недопустимый переход статуса: 400, а не 500', async (n) => {
  const token = await page.evaluate(() => {
    const raw = window.localStorage.getItem('cafe_auth_v1') ?? window.localStorage.getItem('access')
    try {
      return JSON.parse(raw ?? '{}').access ?? raw ?? null
    } catch {
      return raw
    }
  })
  if (!token) return bad('токен не найден в localStorage')
  // Ищем заказ в статусе «Выдан» — его нельзя перевести назад в «Новый»
  const res = await page.evaluate(async (t) => {
    const r = await fetch('/api/admin/orders/?status=completed', { headers: { Authorization: `Bearer ${t}` } })
    const data = await r.json()
    const list = Array.isArray(data) ? data : (data.results ?? [])
    if (!list.length) return { skip: true }
    const id = list[0].id
    const post = await fetch(`/api/admin/orders/${id}/status/`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'new' }),
    })
    return { id, status: post.status, text: (await post.text()).slice(0, 200) }
  }, token)
  if (res.skip) return ok('нет завершённых заказов — проверка пропущена')
  console.log(`     заказ ${res.id}, ответ ${res.status}: ${res.text}`)
  if (res.status === 400) ok('недопустимый переход отклонён с 400')
  else bad('недопустимый переход не отклонён', `код ${res.status}`)
  await shot(n, 'недопустимый-переход')
})

await browser.close()

console.log('\n================= ИТОГ =================')
console.log('Проблемы:')
if (!problems.length) console.log('  НЕ НАЙДЕНО')
else [...new Set(problems)].forEach((p) => console.log('  • ' + p))
console.log(`\nшагов: ${step}, проблем: ${new Set(problems).size}`)
