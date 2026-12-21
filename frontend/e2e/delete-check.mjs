/**
 * Проверка удаления блюда в админке: открывается ли диалог и удаляется ли запись.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/delete-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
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

await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/login')
await page.locator('input[type="email"]').first().fill('admin@cafe.ru')
await page.locator('input[type="password"]').first().fill('admin12345')
await page.getByRole('button', { name: /войти/i }).click()
await page.waitForTimeout(2400)

console.log('\n[1] Создаю блюдо для удаления')
await go('/admin/dishes')
await page.getByRole('button', { name: /добавить блюдо/i }).first().click()
await page.waitForTimeout(1500)
const name = `Удаляемое ${Date.now() % 100000}`
await page.locator('input[type="text"]').first().fill(name)
await page.locator('textarea').first().fill('создано для проверки удаления')
await page.locator('input[type="number"]').first().fill('77')
await page.locator('select').last().selectOption({ index: 1 })
await page.locator('button[type="submit"][form="dish-form"]').first().click()
await page.waitForTimeout(2800)
if ((await body()).includes(name)) ok('блюдо создано')
else bad('блюдо не создалось')

console.log('\n[2] Кнопка удаления открывает диалог')
const delBtn = page.getByRole('button', { name: new RegExp(`Удалить «${name}»`, 'i') }).first()
const found = await delBtn.count()
console.log(`     кнопка найдена: ${found}`)
if (!found) {
  bad('кнопка удаления не найдена')
} else {
  await delBtn.scrollIntoViewIfNeeded()
  await delBtn.click()
  await page.waitForTimeout(1200)
  const t = await body()
  if (/Удалить блюдо\?/i.test(t)) ok('диалог подтверждения открылся')
  else bad('диалог не открылся', t.slice(0, 150))
  await page.screenshot({ path: 'screenshots/удаление-блюда.png', fullPage: true })

  console.log('\n[3] Подтверждаю удаление')
  // Кнопка в диалоге называется ровно «Удалить» — берём её по точному имени,
  // а не по регулярке: иначе можно поймать кнопку в строке таблицы.
  const confirm = page.getByRole('button', { name: 'Удалить', exact: true }).last()
  const cFound = await confirm.count()
  console.log(`     кнопка «Удалить» в диалоге: ${cFound}`)
  if (!cFound) {
    bad('кнопки подтверждения нет')
  } else {
    await confirm.click()
    await page.waitForTimeout(3000)
    const after = await body()
    if (!after.includes(name)) ok('блюдо удалено из списка')
    else bad('блюдо осталось в списке')
  }
}

await browser.close()
console.log('\n================= ИТОГ =================')
if (!problems.length) console.log('  ПРОБЛЕМ НЕ НАЙДЕНО')
else problems.forEach((p) => console.log('  • ' + p))
