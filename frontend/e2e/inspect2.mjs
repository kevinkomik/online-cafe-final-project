/**
 * Разведка: выход из аккаунта, регистрация, форма блюда.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/inspect2.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })

const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1600)
}

/** Очистка хранилища: сначала нужно открыть страницу своего origin. */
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
const visibleButtons = async (label) => {
  const els = await page.locator('button:visible, a:visible').evaluateAll((nodes) =>
    nodes.map((e) => (e.innerText ?? '').replace(/\s+/g, ' ').trim()).filter((t) => t && t.length < 40),
  )
  console.log(`  ${label}: ${[...new Set(els)].join(' | ')}`)
}

console.log('===== ВЫХОД ИЗ АККАУНТА =====')
await clearAuth()
await login('client@cafe.ru', 'client12345')
await go('/')
const userBtn = page.getByRole('button', { name: /Петров|И / }).first()
console.log('  кнопка пользователя найдена:', await userBtn.count())
if (await userBtn.count()) {
  await userBtn.click()
  await page.waitForTimeout(1000)
  await visibleButtons('после клика')
  const out = page.getByRole('button', { name: /выйти/i })
  const outLink = page.getByRole('link', { name: /выйти/i })
  console.log('  «Выйти» кнопкой:', await out.count(), '| ссылкой:', await outLink.count())
  if (await out.count()) {
    await out.first().click()
    await page.waitForTimeout(2000)
    const t = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    console.log('  после выхода:', /войти|регистрац/i.test(t) ? 'ВЫШЕЛ' : 'не вышел')
  }
}

console.log('\n===== РЕГИСТРАЦИЯ =====')
await clearAuth()
await go('/register')
console.log('  URL:', page.url())
const regInputs = await page.locator('input').evaluateAll((n) =>
  n.map((e) => `${e.getAttribute('type')}:"${e.getAttribute('placeholder') ?? ''}"`),
)
console.log('  поля:', regInputs.join(' | '))
await visibleButtons('кнопки')
const t0 = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
console.log('  текст:', t0.slice(t0.indexOf('Регистрац') - 10, t0.indexOf('Регистрац') + 220))

console.log('\n===== ФОРМА БЛЮДА =====')
await clearAuth()
await login('admin@cafe.ru', 'admin12345')
await go('/admin/dishes')
await page.getByRole('button', { name: /добавить блюдо/i }).first().click()
await page.waitForTimeout(1600)
await visibleButtons('кнопки формы')
const formText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const fi = formText.indexOf('Название')
console.log('  фрагмент:', formText.slice(fi, fi + 300))

await browser.close()
