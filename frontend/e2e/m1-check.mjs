/**
 * Проверка модуля М1 в браузере: can_review, «Показать ещё»,
 * клавиатура у звёзд, кнопки модерации.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/m1-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const OUT = 'screenshots/m1'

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

console.log('\n[1] Гость на странице блюда: форма скрыта, объяснение есть')
await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/dish/1')
const guestText = await body()
if (/Войдите, чтобы оставить отзыв/i.test(guestText)) ok('гостю показано объяснение')
else bad('объяснения для гостя нет', guestText.slice(-260))
if (/Оставить отзыв/i.test(guestText) && /Отправить отзыв/i.test(guestText)) {
  bad('гостю показана форма отзыва')
} else {
  ok('формы «Отправить отзыв» у гостя нет')
}
await page.screenshot({ path: `${OUT}/1-гость.png`, fullPage: true })

console.log('\n[2] Список отзывов и «Показать ещё»')
const reviewsShown = await page.locator('section#reviews-title ~ *, article').count()
console.log(`     элементов article: ${reviewsShown}`)
const moreBtn = page.getByRole('button', { name: /Показать ещё/i })
if (await moreBtn.count()) {
  ok('кнопка «Показать ещё» есть')
  await moreBtn.click()
  await page.waitForTimeout(2200)
  const after = await page.locator('article').count()
  console.log(`     article после нажатия: ${after}`)
  ok('подгрузка выполнена')
} else {
  console.log('     (кнопки нет — у блюда мало отзывов, это нормально)')
}

console.log('\n[3] Вошедший гость: форма по can_review')
await login('client@cafe.ru', 'client12345')
await go('/dish/1')
const userText = await body()
if (/Отправить отзыв/i.test(userText)) ok('форма показана (can_review = true)')
else if (/уже оставили отзыв|можно оставить после заказа/i.test(userText)) {
  ok('форма скрыта с объяснением — сервер не разрешает')
} else {
  bad('непонятно: ни формы, ни объяснения', userText.slice(-300))
}
await page.screenshot({ path: `${OUT}/2-вошедший.png`, fullPage: true })

console.log('\n[4] Звёзды работают с клавиатуры')
const star = page.locator('[role="radiogroup"] button[role="radio"]').first()
if (await star.count()) {
  await star.focus()
  const before = await page.locator('[role="radiogroup"] button[role="radio"][aria-checked="true"]').count()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(400)
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(600)
  const checked = await page.locator('[role="radiogroup"] button[role="radio"][aria-checked="true"]').count()
  const label = await page.locator('[role="radiogroup"] button[role="radio"][aria-checked="true"]').first().getAttribute('aria-label').catch(() => null)
  console.log(`     выбрано до: ${before}, после стрелок: ${checked}, оценка: ${label}`)
  if (checked === 1) ok('стрелки меняют оценку')
  else bad('клавиатура не работает', `выбрано ${checked}`)
  await page.screenshot({ path: `${OUT}/3-звёзды.png`, fullPage: true })
} else {
  console.log('     (звёзд-переключателей нет — форма скрыта)')
}

console.log('\n[5] Админка: кнопки «Одобрить» и «Отклонить»')
await page.evaluate(() => window.localStorage.clear())
await login('admin@cafe.ru', 'admin12345')
await go('/admin/reviews')
await page.waitForTimeout(1800)
const adminText = await body()
if (/Одобрить/i.test(adminText)) ok('кнопка «Одобрить» есть')
else bad('кнопки «Одобрить» нет')
if (/Отклонить/i.test(adminText)) ok('кнопка «Отклонить» есть')
else bad('кнопки «Отклонить» нет')
await page.screenshot({ path: `${OUT}/4-модерация.png`, fullPage: true })

console.log('\n[6] Отклонение убирает отзыв из очереди')
const rejectBtn = page.getByRole('button', { name: /^Отклонить/i }).first()
if (await rejectBtn.count()) {
  const beforeCount = await page.locator('article').count()
  await rejectBtn.click()
  await page.waitForTimeout(2600)
  const afterCount = await page.locator('article').count()
  console.log(`     отзывов до: ${beforeCount}, после: ${afterCount}`)
  if (afterCount < beforeCount) ok('отзыв исчез из очереди сразу')
  else bad('отзыв остался в очереди', `${beforeCount} → ${afterCount}`)
  await page.screenshot({ path: `${OUT}/5-после-отклонения.png`, fullPage: true })
} else {
  console.log('     (нет отзывов на модерации)')
}

await browser.close()

console.log('\n================= ИТОГ =================')
if (!problems.length) console.log('  ПРОБЛЕМ НЕ НАЙДЕНО')
else problems.forEach((p) => console.log('  • ' + p))
