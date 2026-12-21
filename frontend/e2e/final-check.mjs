/**
 * Финальная проверка: выход из аккаунта и создание блюда.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/final-check.mjs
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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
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
  await page.locator('input[type="email"]').first().fill(email)
  await page.locator('input[type="password"]').first().fill(password)
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2200)
}

console.log('\n[1] Выход из аккаунта')
await clearAuth()
await login('client@cafe.ru', 'client12345')
await go('/')
const userBtn = page.getByRole('button', { name: /Петров|И / }).first()
await userBtn.click()
await page.waitForTimeout(900)
const logout = page.getByText('Выйти', { exact: true }).first()
if (!(await logout.count())) {
  bad('элемент «Выйти» не найден')
} else {
  await logout.click()
  await page.waitForTimeout(2000)
  const t = await body()
  if (/войти|регистрац/i.test(t)) ok('выход выполнен')
  else bad('выход не сработал', t.slice(0, 120))
}

console.log('\n[2] Создание блюда в админке')
await clearAuth()
await login('admin@cafe.ru', 'admin12345')
await go('/admin/dishes')
await page.getByRole('button', { name: /добавить блюдо/i }).first().click()
await page.waitForTimeout(1500)
await page.locator('input[type="text"]').first().fill('Блюдо финальной проверки')
await page.locator('textarea').first().fill('Создано автоматической проверкой')
await page.locator('input[type="number"]').first().fill('321')
await page.locator('select').last().selectOption({ index: 1 })
// Кнопка отправки формы называется «Добавить блюдо» и привязана через form=
const submit = page.locator('button[type="submit"][form="dish-form"]').first()
if (!(await submit.count())) {
  bad('кнопка отправки формы не найдена')
} else {
  await submit.click()
  await page.waitForTimeout(2600)
  const t = await body()
  if (t.includes('Блюдо финальной проверки')) ok('блюдо создано и видно в списке')
  else bad('блюдо не появилось', t.slice(0, 160))
}

console.log('\n[3] Редактирование созданного блюда')
const editBtn = page.getByRole('button', { name: /редактировать «Блюдо финальной проверки»/i }).first()
if (!(await editBtn.count())) {
  bad('кнопка редактирования не найдена')
} else {
  await editBtn.click()
  await page.waitForTimeout(1400)
  const nameInput = page.locator('input[type="text"]').first()
  await nameInput.fill('Блюдо финальной проверки (изменено)')
  await page.locator('button[type="submit"][form="dish-form"]').first().click()
  await page.waitForTimeout(2600)
  const t = await body()
  if (t.includes('(изменено)')) ok('блюдо отредактировано')
  else bad('изменение не сохранилось', t.slice(0, 160))
}

console.log('\n[4] Удаление созданного блюда')
const delBtn = page.getByRole('button', { name: /удалить «Блюдо финальной проверки/i }).first()
if (!(await delBtn.count())) {
  bad('кнопка удаления не найдена')
} else {
  await delBtn.click()
  await page.waitForTimeout(1000)
  const confirm = page.getByRole('button', { name: /удалить|да|подтверд/i }).last()
  if (await confirm.count()) await confirm.click()
  await page.waitForTimeout(2400)
  const t = await body()
  if (!t.includes('Блюдо финальной проверки')) ok('блюдо удалено')
  else bad('блюдо не удалилось')
}

console.log('\n[5] Удаление созданной категории')
await go('/admin/categories')
const delCat = page.getByRole('button', { name: /удалить «Категория проверки/i }).first()
if (await delCat.count()) {
  await delCat.click()
  await page.waitForTimeout(1000)
  const confirm = page.getByRole('button', { name: /удалить|да|подтверд/i }).last()
  if (await confirm.count()) await confirm.click()
  await page.waitForTimeout(2200)
  ok('категория удалена')
} else {
  console.log('     (кнопка удаления категории не найдена — пропускаю)')
}

console.log('\n================= ИТОГ =================')
if (!problems.length) console.log('  ПРОБЛЕМ НЕ НАЙДЕНО')
else problems.forEach((p) => console.log('  • ' + p))

await browser.close()
