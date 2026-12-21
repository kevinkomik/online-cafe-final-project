/**
 * Разведка интерфейса: какие на самом деле элементы на страницах.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/inspect-ui.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })

const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1600)
}

async function dump(label, selector) {
  const els = await page.locator(selector).evaluateAll((nodes) =>
    nodes.slice(0, 14).map((e) => ({
      tag: e.tagName.toLowerCase(),
      type: e.getAttribute('type') ?? '',
      name: e.getAttribute('name') ?? '',
      id: e.id ?? '',
      placeholder: e.getAttribute('placeholder') ?? '',
      aria: e.getAttribute('aria-label') ?? '',
      text: (e.innerText ?? '').replace(/\s+/g, ' ').slice(0, 40),
      value: e.getAttribute('value') ?? '',
    })),
  )
  console.log(`  ${label}: ${els.length}`)
  els.forEach((e) => {
    const bits = [e.tag, e.type && `type=${e.type}`, e.placeholder && `placeholder="${e.placeholder}"`, e.aria && `aria="${e.aria}"`, e.text && `текст="${e.text}"`]
      .filter(Boolean)
      .join(' ')
    console.log(`     ${bits}`)
  })
}

const login = async (email, password) => {
  await go('/login')
  await page.locator('input[type="email"], input[name="email"]').first().fill(email)
  await page.locator('input[type="password"]').first().fill(password)
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2200)
}

console.log('===== КАТАЛОГ: поиск =====')
await go('/')
await dump('input', 'input')
await dump('кнопки', 'button')

console.log('\n===== КАТАЛОГ: фильтры и сортировка =====')
await dump('select', 'select')
await dump('label', 'label')

console.log('\n===== РЕГИСТРАЦИЯ =====')
await go('/register')
await dump('input', 'input')
await dump('кнопки', 'button')

console.log('\n===== КОРЗИНА: выход из аккаунта =====')
await page.evaluate(() => window.localStorage.clear())
await login('client@cafe.ru', 'client12345')
await go('/')
await dump('шапка: ссылки', 'header a')
await dump('шапка: кнопки', 'header button')

console.log('\n===== АДМИН: заказы (смена статуса) =====')
await page.evaluate(() => window.localStorage.clear())
await login('admin@cafe.ru', 'admin12345')
await go('/admin/orders')
await dump('select', 'select')
await dump('кнопки', 'button')

console.log('\n===== АДМИН: блюда (форма) =====')
await go('/admin/dishes')
await dump('кнопки', 'button')
const addBtn = page.getByRole('button', { name: /добавить|создать|новое/i }).first()
if (await addBtn.count()) {
  await addBtn.click()
  await page.waitForTimeout(1400)
  console.log('  --- после открытия формы ---')
  await dump('input', 'input')
  await dump('textarea', 'textarea')
  await dump('select', 'select')
  await dump('кнопки', 'button')
} else {
  console.log('  кнопка добавления не найдена')
}

await browser.close()
