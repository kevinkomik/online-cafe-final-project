/**
 * Разбор двух замечаний: ошибка при неверном пароле и создание промокода.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/gap-diag.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ru-RU' })

page.on('response', async (r) => {
  const u = r.url()
  if (!u.includes('/api/auth/login') && !u.includes('/api/admin/promo-codes')) return
  let b = ''
  try {
    b = (await r.text()).slice(0, 220)
  } catch {
    b = '(нет тела)'
  }
  console.log(`  ${r.status()} ${r.request().method()} ${u.replace(BASE, '')}  ${b}`)
})
page.on('pageerror', (e) => console.log('  ИСКЛЮЧЕНИЕ:', e.message.slice(0, 200)))

const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1700)
}

console.log('\n===== 1. Неверный пароль =====')
await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/login')
await page.locator('input[type="email"]').first().fill('client@cafe.ru')
await page.locator('input[type="password"]').first().fill('nevernyjparol123')
await page.getByRole('button', { name: /войти/i }).click()
await page.waitForTimeout(2600)

// Ищем любые сообщения об ошибке в форме
const alerts = await page.locator('[role="alert"], .text-danger, [class*="danger"], p').evaluateAll((n) =>
  n
    .map((e) => (e.innerText ?? '').replace(/\s+/g, ' ').trim())
    .filter((t) => t && t.length < 120 && /неверн|ошибк|не найден|не совпад|не удалось|проверь/i.test(t)),
)
console.log('  сообщения об ошибке:', alerts.length ? alerts.join(' | ') : 'НЕТ')
console.log('  URL после входа:', page.url().replace(BASE, ''))
const inputsAfter = await page.locator('input').evaluateAll((n) => n.map((e) => e.getAttribute('type')))
console.log('  поля на странице:', inputsAfter.join(', '))

console.log('\n===== 2. Создание промокода =====')
await go('/')
await page.evaluate(() => window.localStorage.clear())
await go('/login')
await page.locator('input[type="email"]').first().fill('admin@cafe.ru')
await page.locator('input[type="password"]').first().fill('admin12345')
await page.getByRole('button', { name: /войти/i }).click()
await page.waitForTimeout(2400)

await go('/admin/promo-codes')
console.log('  URL:', page.url().replace(BASE, ''))
const t0 = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
console.log('  текст страницы:', t0.slice(t0.indexOf('Промокоды'), t0.indexOf('Промокоды') + 200))

const addBtn = page.getByRole('button', { name: /добавить промокод/i }).first()
console.log('  кнопка «Добавить промокод»:', await addBtn.count())
if (await addBtn.count()) {
  await addBtn.click()
  await page.waitForTimeout(1500)
  const fields = await page.locator('input, select, textarea').evaluateAll((n) =>
    n.map((e) => `${e.tagName.toLowerCase()}#${e.id || '-'}[${e.getAttribute('type') ?? ''}]`),
  )
  console.log('  поля формы:', fields.join(' | '))

  const codeField = page.locator('#promo-code-field')
  console.log('  поле кода найдено:', await codeField.count())
  if (await codeField.count()) {
    const code = `DIAG${Date.now() % 10000}`
    await codeField.fill(code)
    const submit = page.getByRole('button', { name: /^Создать$/i })
    console.log('  кнопка «Создать»:', await submit.count())
    if (await submit.count()) {
      console.log('  отправляю код:', code)
      await submit.click()
      await page.waitForTimeout(3000)
      const t1 = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
      console.log('  код в списке:', t1.includes(code) ? 'ДА' : 'НЕТ')
      // Сообщения об ошибке формы
      const errs = await page.locator('p').evaluateAll((n) =>
        n.map((e) => (e.innerText ?? '').trim()).filter((x) => x && x.length < 120 && /ошибк|не удалось|укаж|неверн/i.test(x)),
      )
      console.log('  ошибки формы:', errs.length ? errs.join(' | ') : 'НЕТ')
      await page.screenshot({ path: 'screenshots/промокод-создание.png', fullPage: true })
    }
  }
}

await browser.close()
