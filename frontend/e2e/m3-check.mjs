/**
 * Проверка модуля М3 в браузере: избранное и уведомления.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/m3-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const OUT = 'screenshots/m3'

const problems = []
const ok = (m) => console.log(`     ✓ ${m}`)
const bad = (m, d = '') => {
  problems.push(m + (d ? ' — ' + d : ''))
  console.log(`     ✗ ${m}${d ? ' — ' + d : ''}`)
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ru-RU' })

const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1800)
}
const login = async (email, password) => {
  await go('/login')
  await page.locator('input[type="email"]').first().fill(email)
  await page.locator('input[type="password"]').first().fill(password)
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2400)
}

console.log('\n[1] Избранное: гость видит приглашение войти')
await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/favorites')
const guestText = await body()
if (/войти|вход|авториз/i.test(guestText)) ok('гостю предложено войти')
else bad('гостя пустили в избранное', guestText.slice(0, 150))

console.log('\n[2] Гость не видит кнопку «В избранное»')
await go('/')
const guestFavBtn = page.locator('button[aria-label*="избранн"]:visible')
// Так задумано: избранное привязано к аккаунту, и гостю показывать кнопку,
// которая гарантированно не сработает, значит обманывать ожидания.
if ((await guestFavBtn.count()) === 0) ok('у гостя кнопки нет — избранное только для своих')
else bad('гостю показали кнопку избранного')

console.log('\n[4] Вход и добавление в избранное')
await login('client@cafe.ru', 'client12345')
await go('/')
const favBtn2 = page.locator('button[aria-label*="избранн"]:visible').first()
if (await favBtn2.count()) {
  // Проверка идемпотентна: смотрим ИЗМЕНЕНИЕ, а не конкретное значение.
  // Прошлый прогон мог оставить блюдо в избранном, и тогда клик его уберёт —
  // прежняя версия скрипта именно это и принимала за поломку.
  const before = await favBtn2.getAttribute('aria-pressed')
  await favBtn2.click()
  await page.waitForTimeout(1800)
  const after = await favBtn2.getAttribute('aria-pressed')
  if (after !== before) ok(`отметка переключилась сразу: ${before} -> ${after}`)
  else bad('отметка не переключилась', `осталась ${after}`)

  // Возвращаем как было, чтобы не копить состояние между прогонами.
  if ((await favBtn2.getAttribute('aria-pressed')) !== before) {
    await favBtn2.click()
    await page.waitForTimeout(1500)
  }
  await page.screenshot({ path: `${OUT}/2-избранное.png`, fullPage: true })
} else {
  bad('кнопки «В избранное» нет после входа')
}

console.log('\n[5] Страница избранного показывает добавленное блюдо')
// Сначала добавляем, чтобы проверка не зависела от прошлых прогонов.
await go('/')
const addBtn = page.locator('button[aria-label*="избранн"]:visible').first()
let addedName = ''
if (await addBtn.count()) {
  const pressed = await addBtn.getAttribute('aria-pressed')
  if (pressed !== 'true') {
    addedName = (await addBtn.getAttribute('aria-label')) ?? ''
    await addBtn.click()
    await page.waitForTimeout(1800)
  }
}
await go('/favorites')
await page.waitForTimeout(1500)
const favText = await body()
const dishes = await page.locator('a[href^="/dish/"]').count()
if (dishes > 0) ok(`в избранном блюд: ${dishes} (${addedName || 'уже были'})`)
else bad('избранное пустое', favText.slice(0, 160))
await page.screenshot({ path: `${OUT}/3-страница-избранного.png`, fullPage: true })

console.log('\n[6] Счётчик уведомлений в шапке')
await go('/')
await page.waitForTimeout(2000)
const counter = await page.locator('[aria-label*="ведомлен"], a[href="/notifications"]').first()
if (await counter.count()) {
  const text = (await counter.innerText().catch(() => '')).replace(/\s+/g, ' ')
  console.log(`     элемент счётчика: "${text.slice(0, 40)}"`)
  ok('счётчик в шапке присутствует')
} else {
  bad('счётчика уведомлений в шапке нет')
}

console.log('\n[7] Страница уведомлений')
await go('/notifications')
const notifText = await body()
if (/уведомлен/i.test(notifText)) ok('страница уведомлений открылась')
else bad('страницы уведомлений нет', notifText.slice(0, 160))
if (/прочитать всё|отметить все/i.test(notifText)) ok('кнопка «Прочитать всё» есть')
else console.log('     (кнопки «Прочитать всё» не видно — возможно, нет уведомлений)')
await page.screenshot({ path: `${OUT}/4-уведомления.png`, fullPage: true })

console.log('\n[8] Уведомление создаётся при пополнении остатка')
// Проверяем на бэкенде через API: блюдо из избранного снимаем с продажи и возвращаем
const apiResult = await page.evaluate(async () => {
  const token = window.localStorage.getItem('access')
  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  const favs = await (await fetch('/api/favorites/', { headers: h })).json()
  const list = Array.isArray(favs) ? favs : (favs.results ?? [])
  if (!list.length) return { skip: 'избранное пусто' }
  const dish = list[0].dish ?? list[0]
  const dishId = dish.id ?? dish

  const adminLogin = await fetch('/api/auth/login/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@cafe.ru', password: 'admin12345' }),
  })
  const adminToken = (await adminLogin.json()).access
  const ah = { Authorization: `Bearer ${adminToken}` }

  const before = await (await fetch('/api/notifications/unread-count/', { headers: h })).json()

  // Снять с продажи
  const fd1 = new FormData()
  fd1.append('is_available', 'false')
  await fetch(`/api/admin/dishes/${dishId}/`, { method: 'PATCH', headers: ah, body: fd1 })

  // Вернуть в продажу — это должно создать уведомление
  const fd2 = new FormData()
  fd2.append('is_available', 'true')
  await fetch(`/api/admin/dishes/${dishId}/`, { method: 'PATCH', headers: ah, body: fd2 })

  const after = await (await fetch('/api/notifications/unread-count/', { headers: h })).json()
  return { before: before.count, after: after.count, dishId }
})

console.log(`     до: ${apiResult.before}, после: ${apiResult.after} (блюдо ${apiResult.dishId})`)
if (apiResult.skip) console.log(`     (пропущено: ${apiResult.skip})`)
else if (apiResult.after > apiResult.before) ok('уведомление создано при пополнении остатка')
else bad('уведомление не создалось', `${apiResult.before} → ${apiResult.after}`)

await browser.close()

console.log('\n================= ИТОГ =================')
if (!problems.length) console.log('  ПРОБЛЕМ НЕ НАЙДЕНО')
else problems.forEach((p) => console.log('  • ' + p))
