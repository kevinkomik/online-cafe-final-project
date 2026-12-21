/**
 * Проверка подписей полей (требование Ф12: у полей форм есть <label>).
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/labels-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })

const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
}

const login = async (email, password) => {
  await go('/login')
  await page.locator('input[type="email"]').first().fill(email)
  await page.locator('input[type="password"]').first().fill(password)
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2200)
}

async function checkFields(pageName) {
  const rows = await page.locator('input:not([type="hidden"]), textarea, select').evaluateAll((nodes) =>
    nodes.map((el) => {
      const id = el.id
      let label = ''
      // 1. <label for="id">
      if (id) {
        const l = document.querySelector(`label[for="${id}"]`)
        if (l) label = (l.textContent ?? '').trim()
      }
      // 2. обёртка <label>
      if (!label) {
        const parent = el.closest('label')
        if (parent) label = (parent.textContent ?? '').trim()
      }
      // 3. aria-label / aria-labelledby
      if (!label) label = el.getAttribute('aria-label') ?? ''
      if (!label && el.getAttribute('aria-labelledby')) {
        const ref = document.getElementById(el.getAttribute('aria-labelledby'))
        if (ref) label = (ref.textContent ?? '').trim()
      }
      // 4. предшествующий label-сосед
      if (!label) {
        const prev = el.previousElementSibling
        if (prev && prev.tagName === 'LABEL') label = (prev.textContent ?? '').trim()
      }
      return {
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute('type') ?? '',
        placeholder: el.getAttribute('placeholder') ?? '',
        label: label.replace(/\s+/g, ' ').slice(0, 40),
      }
    }),
  )

  console.log(`\n=== ${pageName} ===`)
  let missing = 0
  rows.forEach((r) => {
    const desc = `${r.tag}${r.type ? '[' + r.type + ']' : ''} ${r.placeholder ? `"${r.placeholder}"` : ''}`
    if (r.label) {
      console.log(`  ✓ ${desc}  → подпись: «${r.label}»`)
    } else {
      console.log(`  ✗ ${desc}  → ПОДПИСИ НЕТ`)
      missing += 1
    }
  })
  if (missing) console.log(`  полей без подписи: ${missing}`)
  return missing
}

let totalMissing = 0
await go('/')
totalMissing += await checkFields('Каталог')
await go('/login')
totalMissing += await checkFields('Вход')
await go('/register')
totalMissing += await checkFields('Регистрация')
await go('/cart')
totalMissing += await checkFields('Корзина')

await page.evaluate(() => window.localStorage.clear())
await login('client@cafe.ru', 'client12345')
await go('/checkout')
totalMissing += await checkFields('Оформление')

await page.evaluate(() => window.localStorage.clear())
await login('admin@cafe.ru', 'admin12345')
await go('/admin/orders')
totalMissing += await checkFields('Админ: заказы')

await go('/admin/dishes')
const add = page.getByRole('button', { name: /добавить блюдо/i }).first()
if (await add.count()) {
  await add.click()
  await page.waitForTimeout(1400)
  totalMissing += await checkFields('Админ: форма блюда')
}

await go('/admin/categories')
const addCat = page.getByRole('button', { name: /добавить|создать/i }).first()
if (await addCat.count()) {
  await addCat.click()
  await page.waitForTimeout(1400)
  totalMissing += await checkFields('Админ: форма категории')
}

console.log(`\n================= ИТОГ =================`)
console.log(`  полей без подписи всего: ${totalMissing}`)

await browser.close()
