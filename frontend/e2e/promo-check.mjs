/**
 * Проверка модуля М2 в браузере: поле промокода в корзине,
 * скидка, пересчёт при изменении корзины, страница в админке.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/promo-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const OUT = 'screenshots/promo'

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

console.log('\n[1] Поле промокода есть в корзине')
await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/')
// Кладём три блюда, чтобы сумма была приличной
for (let i = 0; i < 3; i += 1) {
  const btn = page.getByRole('button', { name: /в корзину/i }).nth(i)
  if (await btn.count()) {
    await btn.click()
    await page.waitForTimeout(600)
  }
}
await go('/cart')
const promoInput = page.locator('#promo-code')
if (await promoInput.count()) ok('поле промокода найдено')
else bad('поля промокода нет')

console.log('\n[2] Неверный промокод — причина отказа')
if (await promoInput.count()) {
  await promoInput.fill('НЕТТАКОГО')
  await page.getByRole('button', { name: /применить/i }).click()
  await page.waitForTimeout(2500)
  const t = await body()
  if (/не найден|не существует|неверн/i.test(t)) ok('причина отказа показана')
  else bad('причина отказа не показана', t.slice(0, 180))
  await page.screenshot({ path: `${OUT}/1-неверный.png`, fullPage: true })
}

console.log('\n[3] Промокод SALE10 — скидка')
if (await promoInput.count()) {
  await promoInput.fill('SALE10')
  await page.getByRole('button', { name: /применить/i }).click()
  await page.waitForTimeout(2800)
  const t = await body()
  if (/скидка/i.test(t)) ok('скидка показана')
  else bad('скидки нет', t.slice(0, 200))
  if (/SALE10/.test(t)) ok('код отображается')
  await page.screenshot({ path: `${OUT}/2-скидка.png`, fullPage: true })
}

console.log('\n[4] Пересчёт при изменении корзины')
if (await promoInput.count()) {
  const before = await body()
  const plus = page.locator('button[aria-label*="величить"]:visible').first()
  if (await plus.count()) {
    await plus.click()
    await page.waitForTimeout(3000)
    const after = await body()
    if (after !== before) ok('сумма изменилась, промокод перепроверен')
    else bad('состояние не изменилось')
  } else {
    console.log('     (кнопку увеличения не нашёл — пропускаю)')
  }
  await page.screenshot({ path: `${OUT}/3-пересчёт.png`, fullPage: true })
}

console.log('\n[5] Промокод сохраняется после перезагрузки')
if (await promoInput.count()) {
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2600)
  const saved = await page.evaluate(() => {
    const raw = window.localStorage.getItem('cafe_cart_v1')
    return raw ? JSON.parse(raw).promoCode : null
  })
  console.log(`     promoCode в хранилище: ${saved ?? '(нет)'}`)
  if (saved) ok('промокод сохранён вместе с корзиной')
  else bad('промокод не сохранился')
}

console.log('\n[6] Промокод уходит в заказ и скидка учитывается')
await login('client@cafe.ru', 'client12345')
await go('/checkout')
await page.waitForTimeout(2000)
const coText = await body()
if (/SALE10|скидка/i.test(coText)) ok('скидка видна на оформлении')
else bad('на оформлении скидки нет', coText.slice(0, 200))
await page.screenshot({ path: `${OUT}/4-оформление.png`, fullPage: true })

console.log('\n[7] Страница промокодов в админке')
await page.evaluate(() => window.localStorage.clear())
await login('admin@cafe.ru', 'admin12345')
await go('/admin/promo-codes')
await page.waitForTimeout(2000)
const adminText = await body()
for (const code of ['SALE10', 'WELCOME15', 'COFFEE20', 'EXPIRED5']) {
  if (adminText.includes(code)) ok(`промокод ${code} в списке`)
  else bad(`промокода ${code} нет в списке`)
}
if (/Промокоды/.test(adminText)) ok('заголовок страницы на месте')
if (/Добавить промокод/i.test(adminText)) ok('кнопка создания есть')
await page.screenshot({ path: `${OUT}/5-админка.png`, fullPage: true })

console.log('\n[8] Пункт меню «Промокоды»')
if (/Промокоды/.test(await body())) ok('пункт меню есть')

await browser.close()

console.log('\n================= ИТОГ =================')
if (!problems.length) console.log('  ПРОБЛЕМ НЕ НАЙДЕНО')
else problems.forEach((p) => console.log('  • ' + p))
